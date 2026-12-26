import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import * as analytics from "../infrastructure/analytics/google-analytics";
import { clerkNextjsMock } from "../testing/clerk-nextjs-mock";

type Viewer = {
	id: string;
	privateMetadata: { role?: string; roles?: string[] };
};
const currentUser = mock(async (): Promise<Viewer | null> => null);
mock.module("@clerk/nextjs", () => clerkNextjsMock);
mock.module("@clerk/nextjs/server", () => ({
	currentUser,
	clerkClient: mock(),
}));

const { default: SubtitleAdminPage } = await import("../subtitle-admin/page");
const { default: AnalyticsPage } = await import("./analytics/page");
const { GET } = await import("../api/admin/access/route");
const { PATCH } =
	await import("../api/subtitle-admin/change-requests/[id]/route");

afterEach(() => {
	mock.restore();
	currentUser.mockResolvedValue(null);
});

test("未ログインはログインへ誘導し、権限がなければGA4を呼び出さない", async () => {
	const getReport = spyOn(analytics, "getTrafficReport").mockRejectedValue(
		new Error("unexpected call"),
	);
	await expect(SubtitleAdminPage()).rejects.toThrow("NEXT_REDIRECT");
	await expect(AnalyticsPage()).rejects.toThrow("NEXT_REDIRECT");
	expect((await GET()).status).toBe(401);
	currentUser.mockResolvedValue({ id: "regular", privateMetadata: {} });
	await expect(SubtitleAdminPage()).rejects.toThrow(
		"NEXT_HTTP_ERROR_FALLBACK;404",
	);
	await expect(AnalyticsPage()).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
	currentUser.mockResolvedValue({
		id: "subtitles",
		privateMetadata: { role: "subtitle_admin" },
	});
	await expect(AnalyticsPage()).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
	expect(getReport).not.toHaveBeenCalled();
});

test("解析専用のユーザーは字幕管理画面と審査APIを利用できない", async () => {
	currentUser.mockResolvedValue({
		id: "viewer",
		privateMetadata: { roles: ["analytics_viewer"] },
	});
	await expect(SubtitleAdminPage()).rejects.toThrow(
		"NEXT_HTTP_ERROR_FALLBACK;404",
	);
	const response = await PATCH(
		new Request("https://example.com", { method: "PATCH" }),
		{
			params: Promise.resolve({ id: "request-1" }),
		},
	);
	expect(response.status).toBe(403);
});

test("両方の権限を持つ場合もメニューには判定結果だけを返す", async () => {
	currentUser.mockResolvedValue({
		id: "both",
		privateMetadata: { roles: ["subtitle_admin", "analytics_viewer"] },
	});
	const response = await GET();
	expect(response.headers.get("cache-control")).toBe("private, no-store");
	expect(await response.json()).toEqual({
		isSubtitleAdmin: true,
		canViewAnalytics: true,
	});
});

test("GA4のユーザー数と初回訪問の内訳を別の単位で表示する", async () => {
	currentUser.mockResolvedValue({
		id: "viewer",
		privateMetadata: { roles: ["analytics_viewer"] },
	});
	spyOn(analytics, "getTrafficReport").mockResolvedValue({
		start: "2026-11-26",
		end: "2026-12-23",
		totalUsers: 1200,
		newUsers: 25,
		human: { first_visit: 21, session_start: 1500, video_start: 12 },
		aiReferral: { first_visit: 3, session_start: 6, video_start: 1 },
		suspectedBot: { first_visit: 2, session_start: 2, video_start: 0 },
	});
	const html = renderToStaticMarkup(await AnalyticsPage()).replace(
		/<[^>]+>/g,
		"",
	);
	expect(html).toContain("2026-11-26 〜 2026-12-23");
	expect(html).toContain("総ユーザー数1,200人");
	expect(html).toContain("新規ユーザー数25人");
	expect(html).toContain("一般 21件");
	expect(html).toContain("AI経由 3件");
	expect(html).toContain("Bot疑い 2件");
});

test("GA4失敗時は人数やAPIのエラー詳細を表示しない", async () => {
	currentUser.mockResolvedValue({
		id: "both",
		privateMetadata: { roles: ["subtitle_admin", "analytics_viewer"] },
	});
	spyOn(analytics, "getTrafficReport").mockRejectedValue(
		new Error("upstream detail"),
	);
	const html = renderToStaticMarkup(await AnalyticsPage());
	expect(html).toContain("取得できませんでした");
	expect(html).not.toContain("0人");
	expect(html).not.toContain("upstream detail");
});
