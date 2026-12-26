import { describe, expect, test } from "bun:test";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { SITE_URL } from "../../utils/seo";
import * as schema from "../database/schema";
import { getCrawlerRequests, recordCrawlerRequest } from "./crawler-requests";
import { pageCrawler } from "./crawlers";
import { aggregateBrowserTraffic } from "./google-analytics";

const metadata = { timeZone: "Asia/Tokyo" };

function eventRow(
	event: string,
	count: number,
	source: string,
	channel = "Direct",
	country = "China",
	resolution = "1600x1600",
	language = "Chinese",
) {
	return {
		dimensionValues: [
			event,
			channel,
			source,
			country,
			"Chrome",
			"Windows",
			resolution,
			language,
		].map((value) => ({ value })),
		metricValues: [{ value: String(count) }],
	};
}

describe("GA4のブラウザ集計", () => {
	test("流入元を優先し、一致した端末条件の直接流入だけをBot候補にする", () => {
		const rows = [
			eventRow("first_visit", 525, "(direct)"),
			eventRow(
				"first_visit",
				433,
				"(direct)",
				"Direct",
				"Singapore",
				"1280x1200",
				"English",
			),
			eventRow("first_visit", 4, "(direct)", "Direct", "China", "1920x1080"),
			eventRow(
				"first_visit",
				5,
				"(direct)",
				"Direct",
				"China",
				"1600x1600",
				"Japanese",
			),
			eventRow("first_visit", 6, "(direct)", "Direct", "Japan"),
			eventRow("first_visit", 7, "example.org", "Referral"),
			eventRow("first_visit", 8, "chatgpt.com.example.org", "Referral"),
			eventRow("session_start", 1, "chatgpt.com", "Referral"),
			eventRow("session_start", 2, "app.perplexity.ai", "Referral"),
			eventRow("session_start", 3, "other.example", "AI Assistant"),
			eventRow("video_start", 4, "gemini", "Unassigned"),
		];
		expect(
			aggregateBrowserTraffic({ metadata, rows, rowCount: rows.length }),
		).toEqual({
			human: { first_visit: 30, session_start: 0, video_start: 0 },
			aiReferral: { first_visit: 0, session_start: 6, video_start: 4 },
			otherBot: { first_visit: 958, session_start: 0, video_start: 0 },
		});
	});

	test("欠損やサンプリングされたデータを確定値として出さない", () => {
		expect(aggregateBrowserTraffic({ metadata }).human.first_visit).toBe(0);
		expect(() => aggregateBrowserTraffic({ metadata, rowCount: 1 })).toThrow();
		expect(() =>
			aggregateBrowserTraffic({
				metadata: { ...metadata, dataLossFromOtherRow: true },
			}),
		).toThrow();
		expect(() =>
			aggregateBrowserTraffic({
				metadata: { ...metadata, samplingMetadatas: [{}] },
			}),
		).toThrow();
		expect(() =>
			aggregateBrowserTraffic({
				metadata,
				rowCount: 1,
				rows: [eventRow("other", 1, "example.org")],
			}),
		).toThrow();
	});
});

describe("クローラーのページ要求", () => {
	const page = new URL("/talks/TALK-A", SITE_URL);
	test("汎用BotよりAIの明示的な識別子を優先し、名称を正規化する", () => {
		for (const agent of [
			"GPTBot",
			"OAI-SearchBot",
			"ChatGPT-User",
			"ClaudeBot",
			"Claude-User",
			"Claude-SearchBot",
			"PerplexityBot",
			"Perplexity-User",
		] as const) {
			const headers = new Headers({
				"user-agent": `Mozilla/5.0 (compatible; ${agent.toLowerCase()}/1.0)`,
			});
			expect(pageCrawler("GET", page, headers)).toBe(agent);
		}
		for (const agent of [
			"Googlebot",
			"bingbot",
			"facebookexternalhit/1.1",
			"CustomSpider",
			"HeadlessChrome/110",
			"NotGPTBot",
		]) {
			expect(
				pageCrawler("GET", page, new Headers({ "user-agent": agent })),
			).toBe("other");
		}
		expect(
			pageCrawler(
				"GET",
				page,
				new Headers({
					"user-agent": "Mozilla/5.0 Chrome/124.0.0.0 Safari/537.36",
					referer: "https://chatgpt.com/",
				}),
			),
		).toBeNull();
	});
	test("プレビュー、API、静的ファイル、RSC、先読みを数えない", () => {
		const headers = new Headers({ "user-agent": "GPTBot" });
		expect(pageCrawler("HEAD", page, headers)).toBeNull();
		for (const path of [
			"https://preview.example.org/",
			"/api/watch-history",
			"/api/transcripts/TALK-A",
			"/robots.txt",
			"/talks/data.json",
			"/_next/static/test.js",
			"/talks?_rsc=test",
			"/sitemap.xml",
		]) {
			expect(pageCrawler("GET", new URL(path, SITE_URL), headers)).toBeNull();
		}
		for (const [name, value] of [
			["purpose", "prefetch"],
			["sec-purpose", "prefetch;prerender"],
			["next-router-prefetch", "1"],
			["sec-fetch-dest", "empty"],
			["accept", "text/x-component"],
			["rsc", "1"],
		]) {
			const ignored = new Headers(headers);
			ignored.set(name, value);
			expect(pageCrawler("GET", page, ignored)).toBeNull();
		}
	});

	test("マイグレーション後に日付・種類ごとに加算し、日本時間で日付を区切る", async () => {
		const client = createClient({ url: "file::memory:" });
		try {
			const database = drizzle({ client, schema });
			await migrate(database, { migrationsFolder: "./drizzle" });
			const before = new Date("2026-12-01T14:59:59Z");
			const after = new Date("2026-12-01T15:00:00Z");
			await recordCrawlerRequest("GPTBot", before, database);
			await Promise.all([
				recordCrawlerRequest("GPTBot", after, database),
				recordCrawlerRequest("GPTBot", after, database),
				recordCrawlerRequest("other", after, database),
			]);
			expect(
				await getCrawlerRequests("2026-12-02", "2026-12-02", database),
			).toEqual([
				{ day: "2026-12-02", crawler: "GPTBot", requests: 2 },
				{ day: "2026-12-02", crawler: "other", requests: 1 },
			]);
			expect(
				await getCrawlerRequests("2026-11-01", "2026-11-30", database),
			).toEqual([]);
		} finally {
			client.close();
		}
	});
});
