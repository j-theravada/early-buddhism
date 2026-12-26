import { describe, expect, test } from "bun:test";
import { trafficReportPeriod } from "../../application/analytics/traffic";
import {
	type DimensionFilter,
	readDailyUsers,
	readEventCounts,
	readUserCounts,
	trafficReportRequests,
} from "./google-analytics";

const metadata = { timeZone: "Asia/Tokyo" };

// Evaluate the actual request filters against fixtures, including the user queries.
function matches(
	rule: DimensionFilter,
	dimensions: ReadonlyMap<string, string>,
): boolean {
	if ("andGroup" in rule)
		return rule.andGroup.expressions.every((item) => matches(item, dimensions));
	if ("orGroup" in rule)
		return rule.orGroup.expressions.some((item) => matches(item, dimensions));
	if ("notExpression" in rule) return !matches(rule.notExpression, dimensions);
	const { filter } = rule;
	const field = dimensions.get(filter.fieldName) ?? "";
	if ("inListFilter" in filter)
		return filter.inListFilter.values.includes(field);
	const { value, matchType, caseSensitive } = filter.stringFilter;
	if (matchType === "PARTIAL_REGEXP")
		return new RegExp(value, caseSensitive ? "" : "i").test(field);
	return field === value;
}

function eventRow(event: string, count: number) {
	return {
		dimensionValues: [{ value: event }],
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

	test("期間の人数・日別の人数・内訳で同じBot条件を適用し、AI経由を優先する", () => {
		const direct = {
			hostName: "early-buddhism.j-theravada.com",
			eventName: "first_visit",
			sessionDefaultChannelGroup: "Direct",
			sessionSource: "(direct)",
			browser: "Chrome",
			operatingSystem: "Windows",
			country: "China",
			language: "Chinese",
			screenResolution: "1600x1600",
		};
		for (const includeBots of [false, true]) {
			const requests = trafficReportRequests(
				"2026-11-26",
				"2026-12-23",
				includeBots,
			);
			expect(requests).toHaveLength(includeBots ? 5 : 4);
			expect(requests[0]).not.toHaveProperty("dimensions");
			expect(requests[1]).toHaveProperty("dimensions", [{ name: "date" }]);
			const check = (
				changes: Partial<typeof direct>,
				expected: "human" | "ai" | "bot" | null,
			) => {
				const dimensions = new Map(Object.entries({ ...direct, ...changes }));
				const included =
					expected !== null && (expected !== "bot" || includeBots);
				const [period, day, human, ai, bot] = requests.map(
					({ dimensionFilter }) => matches(dimensionFilter, dimensions),
				);
				expect([period, day]).toEqual([included, included]);
				expect([human, ai, bot ?? false]).toEqual([
					expected === "human",
					expected === "ai",
					expected === "bot" && includeBots,
				]);
			};
			check({}, "bot");
			check(
				{
					country: "Singapore",
					language: "English",
					screenResolution: "1280x1200",
				},
				"bot",
			);
			check({ screenResolution: "1920x1080" }, "human");
			check({ language: "Japanese" }, "human");
			check({ country: "Japan" }, "human");
			check({ browser: "Safari" }, "human");
			check({ operatingSystem: "Macintosh" }, "human");
			check({ sessionDefaultChannelGroup: "Referral" }, "human");
			check(
				{
					sessionDefaultChannelGroup: "Referral",
					sessionSource: "chatgpt.com.example.org",
				},
				"human",
			);
			check({ sessionSource: "chatgpt" }, "ai");
			check({ sessionSource: "ChatGPT.com" }, "ai");
			check(
				{ sessionSource: "app.perplexity.ai", eventName: "session_start" },
				"ai",
			);
			check({ sessionDefaultChannelGroup: "AI Assistant" }, "ai");
			check({ sessionSource: "gemini", eventName: "video_start" }, "ai");
			check({ hostName: "example.org" }, null);
		}
	});

	test("区分ごとにGA4のイベント件数を読み取る", () => {
		const rows = [eventRow("video_start", 4), eventRow("first_visit", 9)];
		expect(readEventCounts({ metadata, rows, rowCount: 2 })).toEqual({
			first_visit: 9,
			session_start: 0,
			video_start: 4,
		});
	});

	test("欠損やサンプリングされたデータを確定値として出さない", () => {
		expect(readEventCounts({ metadata }).first_visit).toBe(0);
		expect(() => readEventCounts({ metadata, rowCount: 1 })).toThrow();
		expect(() =>
			readEventCounts({
				metadata: { ...metadata, dataLossFromOtherRow: true },
			}),
		).toThrow();
		expect(() =>
			readEventCounts({
				metadata: { ...metadata, samplingMetadatas: [{}] },
			}),
		).toThrow();
		expect(() =>
			readEventCounts({
				metadata,
				rowCount: 1,
				rows: [eventRow("other", 1)],
			}),
		).toThrow();
	});
});
