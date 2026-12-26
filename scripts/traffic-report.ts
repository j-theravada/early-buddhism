import { japanDate } from "../app/application/analytics/traffic";
import { getCrawlerRequests } from "../app/infrastructure/analytics/crawler-requests";
import {
	getBrowserTraffic,
	hasGoogleAnalyticsDataApiConfig,
} from "../app/infrastructure/analytics/google-analytics";
import {
	closeLibsqlClientForScript,
	getLibsqlDatabaseConfig,
} from "../app/infrastructure/database/libsql";

function validDate(value: string) {
	const date = new Date(value);
	return (
		/^\d{4}-\d{2}-\d{2}$/.test(value) &&
		Number.isFinite(date.getTime()) &&
		date.toISOString().startsWith(value)
	);
}

async function readCrawlers(start: string, end: string) {
	const { target } = getLibsqlDatabaseConfig();
	if (
		target === "local" &&
		!process.env.GAKURIN_DATABASE_URL &&
		!process.env.GAKURIN_DATABASE_TARGET
	) {
		console.warn("サーバー集計DB未指定。Botのページ要求数は不明です。");
		return;
	}

	try {
		const rows = await getCrawlerRequests(start, end);
		if (!rows.length) {
			console.warn(`サーバー（${target}）に対象期間の記録がありません。`);
			return;
		}
		const days = new Set(rows.map((row) => row.day));
		console.log(
			`サーバー（${target}）の記録日  ${rows[0].day} 〜 ${rows[rows.length - 1].day}（${days.size}日）`,
		);
		const agents = new Map<string, number>();
		let other = 0;
		let ai = 0;
		for (const { crawler, requests } of rows) {
			if (crawler === "other") other += requests;
			else {
				ai += requests;
				agents.set(crawler, (agents.get(crawler) ?? 0) + requests);
			}
		}
		return { ai, other, agents };
	} finally {
		closeLibsqlClientForScript();
	}
}

const args = process.argv.slice(2);
const now = Date.now();
const [start, end] = args.length
	? args
	: [30, 3].map((days) => japanDate(new Date(now - days * 86_400_000)));
if (args.length > 2 || !validDate(start) || !validDate(end) || start > end) {
	throw new Error("bun run traffic:report [YYYY-MM-DD YYYY-MM-DD]");
}
console.log(`初期仏教塾  ${start} 〜 ${end}（日本時間・両端を含む）`);

const connected = hasGoogleAnalyticsDataApiConfig();
if (!connected) console.warn("GA4 未接続。ブラウザの集計を省略しました。");
const [ga, bots] = await Promise.all([
	connected
		? getBrowserTraffic(start, end).catch(() => {
				console.error(
					"GA4の集計に失敗しました。接続設定と対象期間を確認してください。",
				);
				process.exitCode = 1;
			})
		: undefined,
	readCrawlers(start, end).catch(() => {
		console.error(
			"サーバーの集計に失敗しました。DB接続とマイグレーションを確認してください。",
		);
		process.exitCode = 1;
	}),
]);
const unavailable = {
	first_visit: "不明",
	session_start: "不明",
	video_start: "不明",
};
console.table([
	{
		分類: "一般の訪問（推定）",
		...(ga?.human ?? unavailable),
		bot_requests: "—",
	},
	{
		分類: "AI経由の訪問",
		...(ga?.aiReferral ?? unavailable),
		bot_requests: "—",
	},
	{
		分類: "AIクローラー",
		first_visit: "—",
		session_start: "—",
		video_start: "—",
		bot_requests: bots?.ai ?? "不明",
	},
	{
		分類: "その他のBot（推定）",
		...(ga?.otherBot ?? unavailable),
		bot_requests: bots?.other ?? "不明",
	},
]);
console.log(
	"左3列はGA4イベント数。bot_requests はUser-Agentによるページ要求数で、GA4と合算できません。",
);
if (bots?.ai) {
	console.log("AIクローラーの内訳（自己申告）");
	for (const [agent, count] of bots.agents) console.log("  ", agent, count);
}
