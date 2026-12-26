import { describe, expect, test } from "bun:test";
import { trafficReportPeriod } from "../../application/analytics/traffic";
import {
	aggregateBrowserTraffic,
	readDailyUsers,
	readUserCounts,
} from "./google-analytics";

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
	test("日本時間の日付が変わると3日前までの28日間に切り替わる", () => {
		expect(trafficReportPeriod(28, Date.parse("2026-12-25T14:59:59Z"))).toEqual(
			{
				start: "2026-11-25",
				end: "2026-12-22",
			},
		);
		expect(trafficReportPeriod(28, Date.parse("2026-12-25T15:00:00Z"))).toEqual(
			{
				start: "2026-11-26",
				end: "2026-12-23",
			},
		);
	});

	test("集計期間は日本時間で3日前を含めて指定日数にする", () => {
		const now = Date.parse("2026-01-06T10:00:00Z");
		expect(trafficReportPeriod(7, now)).toEqual({
			start: "2025-12-28",
			end: "2026-01-03",
		});
		expect(trafficReportPeriod(90, now)).toEqual({
			start: "2025-10-06",
			end: "2026-01-03",
		});
	});

	test("日別は日付順に並べて、明示的な0人と欠測日を区別する", () => {
		const start = "2026-11-29";
		const end = "2026-12-01";
		const first = {
			dimensionValues: [{ value: "20261129" }],
			metricValues: [{ value: "8" }, { value: "3" }],
		};
		const last = {
			dimensionValues: [{ value: "20261201" }],
			metricValues: [{ value: "0" }, { value: "0" }],
		};
		const report = { metadata, rowCount: 2, rows: [last, first] };
		expect(readDailyUsers(report, start, end)).toEqual([
			{ date: start, totalUsers: 8, newUsers: 3 },
			{ date: "2026-11-30", totalUsers: null, newUsers: null },
			{ date: end, totalUsers: 0, newUsers: 0 },
		]);
		expect(() =>
			readDailyUsers({ ...report, rows: [first, first] }, start, end),
		).toThrow();
		expect(() => readDailyUsers(report, start, start)).toThrow();
		expect(() =>
			readDailyUsers({ ...report, rowCount: 3 }, start, end),
		).toThrow();
		expect(() =>
			readDailyUsers(
				{ ...report, rows: [first, { ...last, metricValues: [] }] },
				start,
				end,
			),
		).toThrow();
	});

	test("人数は期間全体の1行を使い、欠損や複数行を0人や合計人数に置き換えない", () => {
		const row = { metricValues: [{ value: "18" }, { value: "0" }] };
		const report = { metadata, rows: [row], rowCount: 1 };
		expect(readUserCounts(report)).toEqual({ totalUsers: 18, newUsers: 0 });
		expect(() => readUserCounts({ metadata })).toThrow();
		expect(() =>
			readUserCounts({ metadata, rows: [row, row], rowCount: 2 }),
		).toThrow();
		expect(() =>
			readUserCounts({
				...report,
				metadata: { ...metadata, subjectToThresholding: true },
			}),
		).toThrow();
		for (const value of ["", " ", "-1", "1.5", "NaN"]) {
			expect(() =>
				readUserCounts({
					...report,
					rows: [{ metricValues: [{ value: "18" }, { value }] }],
				}),
			).toThrow();
		}
	});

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
			eventRow("first_visit", 9, "chatgpt"),
			eventRow("session_start", 1, "chatgpt.com", "Referral"),
			eventRow("session_start", 2, "app.perplexity.ai", "Referral"),
			eventRow("session_start", 3, "other.example", "AI Assistant"),
			eventRow("video_start", 4, "gemini", "Unassigned"),
		];
		expect(
			aggregateBrowserTraffic({ metadata, rows, rowCount: rows.length }),
		).toEqual({
			human: { first_visit: 30, session_start: 0, video_start: 0 },
			aiReferral: { first_visit: 9, session_start: 6, video_start: 4 },
			suspectedBot: { first_visit: 958, session_start: 0, video_start: 0 },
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
