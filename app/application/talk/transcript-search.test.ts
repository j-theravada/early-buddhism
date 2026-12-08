import { describe, expect, test } from "bun:test";
import type { Talk } from "../../domain/talk/types";
import {
	buildTranscriptSnippetsByTalkId,
	buildTranscriptAwareSearchData,
	findTranscriptAwareTalkIds,
	hasTranscriptAwareSearchQuery,
	searchTranscriptAwareTalks,
} from "./transcript-search";

function createTalk(overrides: Partial<Talk> = {}): Talk {
	return {
		id: "TALK-V-001",
		kind: "talk",
		collectionId: "monthly_talk",
		collectionLabel: "月例講演会",
		seriesId: "",
		seriesLabel: "",
		dvdId: "V-001",
		folder: "",
		event: "月例講演会",
		venue: "東京",
		recordedOn: "1995年9月9日",
		recordedOnDate: new Date("1995-09-09T00:00:00.000Z"),
		duration: "1:42:14",
		title: "東京の講演",
		description: "",
		speaker: "アルボムッレ・スマナサーラ",
		language: "日本語",
		format: "ISO",
		attachmentsLink: null,
		slideLinks: [],
		youtubeLink: null,
		srtLink: null,
		...overrides,
	};
}

describe("transcript-aware talk search", () => {
	test("講演メタデータと正規化した文字起こし ID を合わせて検索する", () => {
		const searchData = buildTranscriptAwareSearchData(
			[
				createTalk(),
				createTalk({
					id: "TALK-V-002",
					dvdId: "V-002",
					title: "大阪の講演",
					recordedOnDate: new Date("1994-09-09T00:00:00.000Z"),
				}),
			],
			[
				{
					talkId: "talk—v—001",
					text: "預流果の説明",
					cues: [
						{
							index: 7,
							start: 12,
							end: 18,
							startLabel: "00:00:12",
							endLabel: "00:00:18",
							text: "ここで預流果について説明します。",
						},
					],
				},
			],
		);

		const response = searchTranscriptAwareTalks(
			searchData,
			"東京 V-001 預流果",
		);

		expect(response.talkIds).toEqual(["TALK-V-001"]);
		expect(response.results).toEqual([
			{
				talkId: "TALK-V-001",
				transcriptSnippets: [
					{
						text: "ここで預流果について説明します。",
						cueIndex: 7,
						start: 12,
						startLabel: "00:00:12",
					},
				],
			},
		]);
	});

	test("文字起こしに一致しないメタデータ検索結果も ID として返す", () => {
		const searchData = buildTranscriptAwareSearchData(
			[
				createTalk(),
				createTalk({
					id: "TALK-V-002",
					dvdId: "V-002",
					title: "大阪の講演",
					recordedOnDate: new Date("1994-09-09T00:00:00.000Z"),
				}),
			],
			[],
		);

		const response = searchTranscriptAwareTalks(searchData, "大阪");

		expect(response).toEqual({
			talkIds: ["TALK-V-002"],
			results: [],
		});
	});

	test("選択した検索対象だけでメタデータと文字起こしを絞り込む", () => {
		const searchData = buildTranscriptAwareSearchData(
			[
				createTalk({
					title: "タイトル一致",
					speaker: "話者一致",
				}),
			],
			[
				{
					talkId: "TALK-V-001",
					text: "文字起こし一致",
					cues: [
						{
							index: 1,
							start: 0,
							end: 5,
							startLabel: "00:00:00",
							endLabel: "00:00:05",
							text: "文字起こし一致",
						},
					],
				},
			],
		);

		expect(
			findTranscriptAwareTalkIds(searchData, "話者一致", ["title"]),
		).toEqual([]);
		expect(
			findTranscriptAwareTalkIds(searchData, "文字起こし一致", ["title"]),
		).toEqual([]);
		expect(
			findTranscriptAwareTalkIds(searchData, "文字起こし一致", ["transcript"]),
		).toEqual(["TALK-V-001"]);
		expect(
			buildTranscriptSnippetsByTalkId(
				searchData,
				"文字起こし一致",
				["TALK-V-001"],
				["transcript"],
			),
		).toHaveProperty("size", 1);
	});

	test("空のクエリはデータ読み込み前に空結果として判定できる", () => {
		const searchData = buildTranscriptAwareSearchData([createTalk()], []);

		expect(hasTranscriptAwareSearchQuery("   ")).toBe(false);
		expect(hasTranscriptAwareSearchQuery("無常")).toBe(true);
		expect(searchTranscriptAwareTalks(searchData, "   ")).toEqual({
			talkIds: [],
			results: [],
		});
	});

	test("DVD番号の検索でも一致IDを古い順にし日付不明は最後にする", () => {
		const searchData = buildTranscriptAwareSearchData(
			[
				createTalk({
					id: "TALK-NEW",
					dvdId: "V-100",
					title: "慈悲の話",
					recordedOnDate: new Date("2024-01-01T00:00:00.000Z"),
				}),
				createTalk({
					id: "TALK-OLD",
					dvdId: "V-100",
					title: "慈悲の実践",
					recordedOnDate: new Date("2020-01-01T00:00:00.000Z"),
				}),
				createTalk({
					id: "TALK-UNKNOWN",
					dvdId: "V-100",
					title: "慈悲の実践",
					recordedOnDate: null,
				}),
			],
			[],
		);

		for (const query of ["慈悲", "V-100 慈悲"]) {
			expect(findTranscriptAwareTalkIds(searchData, query)).toEqual([
				"TALK-OLD",
				"TALK-NEW",
				"TALK-UNKNOWN",
			]);
		}
	});

	test("指定された表示IDだけの文字起こしスニペットを作る", () => {
		const talks = [
			createTalk({ id: "TALK-1", title: "第一講" }),
			createTalk({ id: "TALK-2", title: "第二講" }),
		];
		const cues = (text: string) => [
			{
				index: 3,
				start: 12,
				end: 18,
				startLabel: "00:00:12",
				endLabel: "00:00:18",
				text,
			},
		];
		const searchData = buildTranscriptAwareSearchData(talks, [
			{ talkId: "TALK-1", text: "慈悲", cues: cues("第一講の慈悲") },
			{ talkId: "TALK-2", text: "慈悲", cues: cues("第二講の慈悲") },
		]);

		const snippets = buildTranscriptSnippetsByTalkId(searchData, "慈悲", [
			"TALK-2",
		]);

		expect([...snippets.keys()]).toEqual(["TALK-2"]);
		expect(snippets.get("TALK-2")?.[0]?.text).toBe("第二講の慈悲");
	});

	test("メタデータだけの一致には文字起こしスニペットを作らない", () => {
		const searchData = buildTranscriptAwareSearchData(
			[createTalk({ id: "TALK-META", title: "慈悲の講演" })],
			[],
		);

		expect(findTranscriptAwareTalkIds(searchData, "慈悲")).toEqual([
			"TALK-META",
		]);
		expect(
			buildTranscriptSnippetsByTalkId(searchData, "慈悲", ["TALK-META"]),
		).toEqual(new Map());
	});
});
