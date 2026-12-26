import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import * as analytics from "../infrastructure/analytics/google-analytics";
import { clerkNextjsMock } from "../testing/clerk-nextjs-mock";
import UserSummary from "./user-summary";

mock.module("@clerk/nextjs", () => clerkNextjsMock);
const auth = mock(async (): Promise<{ userId: string | null }> => ({
	userId: null,
}));
const currentUser = mock(async () => ({ privateMetadata: {} }));
mock.module("@clerk/nextjs/server", () => ({
	auth,
	currentUser,
	clerkClient: mock(),
}));

const { default: SubtitleAdminPage } = await import("./page");

afterEach(() => {
	mock.restore();
});

test("未ログインと一般ユーザーには管理画面を返さない", async () => {
	await expect(SubtitleAdminPage()).rejects.toThrow("NEXT_REDIRECT");
	expect(currentUser).not.toHaveBeenCalled();
	auth.mockResolvedValueOnce({ userId: "regular-user" });
	await expect(SubtitleAdminPage()).rejects.toThrow(
		"NEXT_HTTP_ERROR_FALLBACK;404",
	);
	expect(currentUser).toHaveBeenCalledTimes(1);
});

test("GA4のユーザー数と初回訪問の内訳を別の単位で表示する", async () => {
	spyOn(analytics, "getTrafficReport").mockResolvedValue({
		start: "2026-11-26",
		end: "2026-12-23",
		totalUsers: 1200,
		newUsers: 25,
		human: { first_visit: 21, session_start: 1500, video_start: 12 },
		aiReferral: { first_visit: 3, session_start: 6, video_start: 1 },
		suspectedBot: { first_visit: 2, session_start: 2, video_start: 0 },
	});
	const html = renderToStaticMarkup(await UserSummary()).replace(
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
	spyOn(analytics, "getTrafficReport").mockRejectedValue(
		new Error("upstream detail"),
	);
	const html = renderToStaticMarkup(await UserSummary());
	expect(html).toContain("取得できませんでした");
	expect(html).not.toContain("0人");
	expect(html).not.toContain("upstream detail");
});
