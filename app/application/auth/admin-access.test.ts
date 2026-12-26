import { expect, test } from "bun:test";
import { adminAccessFor } from "./admin-access";

test("従来の単一ロールと複数ロールで字幕と解析の権限を独立して判定する", () => {
	const subtitle = { isSubtitleAdmin: true, canViewAnalytics: false };
	const analytics = { isSubtitleAdmin: false, canViewAnalytics: true };
	expect(adminAccessFor({ role: "subtitle_admin" })).toEqual(subtitle);
	expect(adminAccessFor({ roles: ["subtitle_admin"] })).toEqual(subtitle);
	expect(adminAccessFor({ role: "analytics_viewer" })).toEqual(analytics);
	expect(adminAccessFor({ roles: ["analytics_viewer"] })).toEqual(analytics);
	expect(
		adminAccessFor({ roles: ["subtitle_admin", "analytics_viewer"] }),
	).toEqual({
		isSubtitleAdmin: true,
		canViewAnalytics: true,
	});
});

test("rolesを優先し、空の配列や不正なデータから権限を付与しない", () => {
	for (const metadata of [
		{},
		{ role: "admin" },
		{ roles: [null, "analytics_viewer_extra", true] },
		{ roles: "analytics_viewer" },
		{ role: "analytics_viewer", roles: null },
		{ role: "subtitle_admin", roles: [] },
	]) {
		expect(adminAccessFor(metadata)).toEqual({
			isSubtitleAdmin: false,
			canViewAnalytics: false,
		});
	}
});
