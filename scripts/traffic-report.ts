import { trafficReportPeriod } from "../app/application/analytics/traffic";
import {
	getBrowserTraffic,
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

const args = process.argv.slice(2);
const defaults = trafficReportPeriod(Date.now());
const [start, end] = args.length ? args : [defaults.start, defaults.end];
if (args.length > 2 || !validDate(start) || !validDate(end) || start > end) {
	throw new Error("bun run traffic:report [YYYY-MM-DD YYYY-MM-DD]");
}
if (!hasGoogleAnalyticsDataApiConfig()) {
	throw new Error(
		"GA4のプロパティIDと読み取り用の認証情報を設定してください。",
	);
}

try {
	const { human, aiReferral, suspectedBot } = await getBrowserTraffic(
		start,
		end,
	);
	console.log(`初期仏教塾  ${start} 〜 ${end}（日本時間・両端を含む）`);
	console.table([
		{ 分類: "一般の訪問（推定）", ...human },
		{ 分類: "AI経由の訪問", ...aiReferral },
		{ 分類: "Bot疑い", ...suspectedBot },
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
