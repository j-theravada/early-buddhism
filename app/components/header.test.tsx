import { expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { clerkNextjsMock } from "../testing/clerk-nextjs-mock";

mock.module("@clerk/nextjs", () => clerkNextjsMock);

const { default: Header } = await import("./header");
const { default: AuthNav } = await import("./auth-nav");

test("ヘッダーの認証導線とユーザーメニュー内の視聴履歴を描画する", () => {
	const html = renderToStaticMarkup(<Header />);

	expect(html).toContain('href="/login"');
	expect(html).toContain('href="/sign-up"');
	expect(html).toContain('data-user-button-link="true" href="/history"');
	expect(html.match(/href="\/history"/g)).toHaveLength(2);
	expect(html).not.toContain("x.com/EarlyBuddhism");
});

test("ユーザーメニューの字幕管理とアクセス解析を権限ごとに表示する", () => {
	for (const isSubtitleAdmin of [false, true]) {
		for (const canViewAnalytics of [false, true]) {
			const html = renderToStaticMarkup(
				<AuthNav
					variant="desktop"
					access={{ isSubtitleAdmin, canViewAnalytics }}
				/>,
			);
			expect(html.includes('href="/subtitle-admin"')).toBe(isSubtitleAdmin);
			expect(html.includes('href="/admin/analytics"')).toBe(canViewAnalytics);
			expect(html).toContain('href="/history"');
		}
	}
});
