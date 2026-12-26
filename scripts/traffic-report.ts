import {
	getTrafficReport,
	hasGoogleAnalyticsDataApiConfig,
} from "../app/infrastructure/analytics/google-analytics";

function validDate(value: string) {
	const date = new Date(value);
	return (
		/^\d{4}-\d{2}-\d{2}$/.test(value) &&
		Number.isFinite(date.getTime()) &&
		date.toISOString().startsWith(value)
	);
}

const includeBots = process.argv[2] === "--include-bots";
const args = process.argv.slice(includeBots ? 3 : 2);
const [start, end] = args;
if (
	args.length &&
	(args.length !== 2 || !validDate(start) || !validDate(end) || start > end)
) {
	throw new Error(
		"bun run traffic:report [--include-bots] [YYYY-MM-DD YYYY-MM-DD]",
	);
}
if (!hasGoogleAnalyticsDataApiConfig()) {
	throw new Error(
		"GA4のプロパティIDと読み取り用の認証情報を設定してください。",
	);
}

try {
	const report = await getTrafficReport(
		args.length ? { start, end } : undefined,
		includeBots,
	);
	console.log(
		`初期仏教塾  ${report.start} 〜 ${report.end}（日本時間・両端を含む・${includeBots ? "Bot疑いを含む" : "Bot疑いを除外"}）`,
	);
	console.log(
		`総ユーザー数 ${report.totalUsers}人　新規ユーザー数 ${report.newUsers}人`,
	);
	console.table([
		{ 分類: "一般の訪問（推定）", ...report.human },
		{ 分類: "AI経由の訪問", ...report.aiReferral },
		...(report.suspectedBot
			? [{ 分類: "Bot疑い", ...report.suspectedBot }]
			: []),
	]);
	console.log(
		"各列はGA4のイベント数です。AIクローラーの巡回数や引用の有無は判定できません。",
	);
} catch {
	console.error(
		"GA4の集計に失敗しました。接続設定と対象期間を確認してください。",
	);
	process.exitCode = 1;
}
