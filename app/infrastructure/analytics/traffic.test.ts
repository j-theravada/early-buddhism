import { describe, expect, test } from "bun:test";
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
