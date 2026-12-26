import { readFile } from "node:fs/promises";
import {
	type DailyUsers,
	trafficReportPeriod,
} from "../../application/analytics/traffic";
import { normalizeTalkId } from "../../domain/talk/id";
import { SITE_URL } from "../../utils/seo";
import {
	getGoogleServiceAccountAccessToken,
	normalizeGooglePrivateKey,
	parseGoogleServiceAccountCredentials,
	type GoogleServiceAccountCredentials,
} from "../google/service-account";

const DATA_API_BASE_URL = "https://analyticsdata.googleapis.com/v1beta";
const DEFAULT_LOOKBACK_DAYS = 90;
const GA4_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

type AuthorizedUserCredentials = {
	type?: "authorized_user";
	client_id: string;
	client_secret?: string;
	refresh_token: string;
};

type GoogleAnalyticsCredentials =
	| GoogleServiceAccountCredentials
	| AuthorizedUserCredentials;

type GoogleAnalyticsCredentialsInput = {
	type?: unknown;
	client_email?: unknown;
	private_key?: unknown;
	client_id?: unknown;
	client_secret?: unknown;
	refresh_token?: unknown;
};

type TokenResponse = {
	access_token?: string;
	error?: string;
	error_description?: string;
};

type RunReportResponse = {
	rowCount?: number;
	metadata?: {
		dataLossFromOtherRow?: boolean;
		samplingMetadatas?: { samplesReadCount?: string }[];
		subjectToThresholding?: boolean;
		timeZone?: string;
	};
	rows?: {
		dimensionValues?: { value?: string }[];
		metricValues?: { value?: string }[];
	}[];
};

export type PopularTalkPageView = {
	pagePath: string;
	talkId: string;
	views: number;
};

type PopularTalkPageViewsOptions = {
	limit?: number;
};

export function hasGoogleAnalyticsDataApiConfig(): boolean {
	return Boolean(
		getPropertyId() &&
		(process.env.GA4_SERVICE_ACCOUNT_JSON ||
			process.env.GA4_OAUTH_REFRESH_TOKEN ||
			process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON ||
			process.env.GOOGLE_APPLICATION_CREDENTIALS ||
			(process.env.GA4_CLIENT_EMAIL && process.env.GA4_PRIVATE_KEY)),
	);
}

async function requestAnalytics(
	method: "runReport" | "batchRunReports",
	body: string,
) {
	const propertyResource = getPropertyResource();
	const credentials = await getServiceAccountCredentials();
	const accessToken = await getAccessToken(credentials);
	const response = await fetch(
		`${DATA_API_BASE_URL}/${propertyResource}:${method}`,
		{
			method: "POST",
			headers: {
				Authorization: `Bearer ${accessToken}`,
				"Content-Type": "application/json",
			},
			body,
			cache: "no-store",
		},
	);

	if (!response.ok) {
		const detail = await response.text();
		throw new Error(
			`GA4 Data API request failed: ${response.status} ${detail.slice(0, 300)}`,
		);
	}

	return response;
}

const browserEvents = { first_visit: 0, session_start: 0, video_start: 0 };

function isBrowserEvent(event: string): event is keyof typeof browserEvents {
	return Object.hasOwn(browserEvents, event);
}

export type DimensionFilter =
	| {
			filter: {
				fieldName: string;
				stringFilter: {
					value: string;
					matchType: "EXACT" | "PARTIAL_REGEXP";
					caseSensitive: boolean;
				};
			};
	  }
	| { filter: { fieldName: string; inListFilter: { values: string[] } } }
	| { andGroup: { expressions: DimensionFilter[] } }
	| { orGroup: { expressions: DimensionFilter[] } }
	| { notExpression: DimensionFilter };

function all(...expressions: DimensionFilter[]): DimensionFilter {
	return { andGroup: { expressions } };
}

function anyOf(...expressions: DimensionFilter[]): DimensionFilter {
	return { orGroup: { expressions } };
}

function exact(fieldName: string, value: string): DimensionFilter {
	return {
		filter: {
			fieldName,
			stringFilter: { value, matchType: "EXACT", caseSensitive: true },
		},
	};
}

const aiReferral = anyOf(exact("sessionDefaultChannelGroup", "AI Assistant"), {
	filter: {
		fieldName: "sessionSource",
		stringFilter: {
			matchType: "PARTIAL_REGEXP",
			value: String.raw`(?:^|\.)(?:chatgpt\.com|chat\.openai\.com|claude\.ai|perplexity\.ai|gemini\.google\.com|copilot\.microsoft\.com|grok\.com|chat\.deepseek\.com)$|^(?:chatgpt|claude|perplexity|gemini|copilot|grok|deepseek)$`,
			caseSensitive: false,
		},
	},
});

// These two Direct traffic clusters were observed on this property in December 2026.
const botProfile = all(
	exact("sessionDefaultChannelGroup", "Direct"),
	exact("browser", "Chrome"),
	exact("operatingSystem", "Windows"),
	anyOf(
		all(
			exact("country", "China"),
			exact("language", "Chinese"),
			exact("screenResolution", "1600x1600"),
		),
		all(
			exact("country", "Singapore"),
			exact("language", "English"),
			exact("screenResolution", "1280x1200"),
		),
	),
);

// AI referrals take precedence, including tagged links classified as Direct.
const suspectedBot = all(botProfile, { notExpression: aiReferral });
const human = { notExpression: anyOf(aiReferral, botProfile) };

export function trafficReportRequests(
	start: string,
	end: string,
	includeBots: boolean,
) {
	const dateRanges = [{ startDate: start, endDate: end }];
	const host = exact("hostName", new URL(SITE_URL).hostname);
	const events = {
		filter: {
			fieldName: "eventName",
			inListFilter: { values: Object.keys(browserEvents) },
		},
	};
	const usersRequest = {
		dateRanges,
		dimensionFilter: includeBots
			? host
			: all(host, { notExpression: suspectedBot }),
		metrics: [{ name: "totalUsers" }, { name: "newUsers" }],
		keepEmptyRows: true,
	};
	const categories = includeBots
		? [human, aiReferral, suspectedBot]
		: [human, aiReferral];
	return [
		// Apply the exclusion before GA4 deduplicates users, both across the period and per day.
		usersRequest,
		{ ...usersRequest, dimensions: [{ name: "date" }] },
		...categories.map((category) => ({
			dateRanges,
			dimensionFilter: all(host, events, category),
			dimensions: [{ name: "eventName" }],
			metrics: [{ name: "eventCount" }],
		})),
	];
}

export async function getTrafficReport(
	{ start, end } = trafficReportPeriod(),
	includeBots = false,
) {
	const requests = trafficReportRequests(start, end, includeBots);
	const response = await requestAnalytics(
		"batchRunReports",
		JSON.stringify({ requests }),
	);
	// SAFETY: GA4 returns reports in request order. Validate the rows before displaying counts.
	const { reports } = (await response.json()) as {
		reports?: RunReportResponse[];
	};
	if (reports?.length !== requests.length)
		throw new Error("Incomplete GA4 traffic report.");
	const [users, dailyUsers, general, ai, bot] = reports;
	return {
		start,
		end,
		...readUserCounts(users),
		daily: readDailyUsers(dailyUsers, start, end),
		human: readEventCounts(general),
		aiReferral: readEventCounts(ai),
		suspectedBot: includeBots ? readEventCounts(bot) : null,
	};
}

function checkedRows({ metadata, rows = [], rowCount }: RunReportResponse) {
	if (
		metadata?.timeZone !== "Asia/Tokyo" ||
		metadata.dataLossFromOtherRow ||
		metadata.samplingMetadatas?.length ||
		metadata.subjectToThresholding ||
		rows.length !== (rowCount ?? 0)
	) {
		throw new Error(
			"GA4の期間・集計精度を確認できません。対象期間を短くして再実行してください。",
		);
	}

	return rows;
}

function countValue(value: string | undefined) {
	const count = Number(value);
	if (!value?.trim() || !Number.isSafeInteger(count) || count < 0) {
		throw new Error("Invalid GA4 count.");
	}
	return count;
}

type ReportRow = NonNullable<RunReportResponse["rows"]>[number];

function userCounts({ metricValues: metrics }: ReportRow) {
	if (metrics?.length !== 2) {
		throw new Error("Missing GA4 user counts.");
	}
	return {
		totalUsers: countValue(metrics[0].value),
		newUsers: countValue(metrics[1].value),
	};
}

export function readUserCounts(report: RunReportResponse) {
	const rows = checkedRows(report);
	if (rows.length !== 1) throw new Error("Missing GA4 user counts.");
	return userCounts(rows[0]);
}

export function readDailyUsers(
	report: RunReportResponse,
	start: string,
	end: string,
) {
	// GA4 can omit days without observations, even with keepEmptyRows.
	const days = new Map<string, DailyUsers>();
	const lastDay = Date.parse(end);
	for (let time = Date.parse(start); time <= lastDay; time += 86_400_000) {
		const date = new Date(time).toISOString().slice(0, 10);
		days.set(date.replaceAll("-", ""), {
			date,
			totalUsers: null,
			newUsers: null,
		});
	}
	for (const row of checkedRows(report)) {
		const day = days.get(row.dimensionValues?.[0]?.value ?? "");
		if (!day || day.totalUsers !== null || row.dimensionValues?.length !== 1) {
			throw new Error("Unexpected GA4 user date.");
		}
		Object.assign(day, userCounts(row));
	}
	return Array.from(days.values());
}

export function readEventCounts(report: RunReportResponse) {
	const counts = { ...browserEvents };
	for (const row of checkedRows(report)) {
		const event = row.dimensionValues?.[0]?.value ?? "";
		if (
			!isBrowserEvent(event) ||
			row.dimensionValues?.length !== 1 ||
			row.metricValues?.length !== 1
		) {
			throw new Error("Unexpected GA4 traffic report row.");
		}
		counts[event] += countValue(row.metricValues[0].value);
	}
	return counts;
}

export async function getPopularTalkPageViews({
	limit = 12,
}: PopularTalkPageViewsOptions = {}): Promise<PopularTalkPageView[]> {
	const lookbackDays = getPopularVideoLookbackDays();

	const response = await requestAnalytics(
		"runReport",
		JSON.stringify({
			dateRanges: [
				{
					startDate: `${lookbackDays}daysAgo`,
					endDate: "today",
				},
			],
			dimensionFilter: {
				filter: {
					fieldName: "pagePath",
					stringFilter: {
						matchType: "BEGINS_WITH",
						value: "/talks/",
					},
				},
			},
			dimensions: [{ name: "pagePath" }],
			limit: Math.max(limit * 4, 20),
			metrics: [{ name: "screenPageViews" }],
			orderBys: [
				{
					desc: true,
					metric: { metricName: "screenPageViews" },
				},
			],
		}),
	);
	// SAFETY: A successful GA4 runReport response owns this documented optional-field schema.
	const data = (await response.json()) as RunReportResponse;
	return aggregateTalkPageViews(data).slice(0, limit);
}

function aggregateTalkPageViews(
	data: RunReportResponse,
): PopularTalkPageView[] {
	const totals = new Map<string, PopularTalkPageView>();

	for (const row of data.rows ?? []) {
		const pagePath = row.dimensionValues?.[0]?.value ?? "";
		const talkId = extractTalkIdFromPath(pagePath);
		const views = Number.parseInt(row.metricValues?.[0]?.value ?? "0", 10);

		if (!talkId || !Number.isFinite(views) || views <= 0) continue;

		const normalizedTalkId = normalizeTalkId(talkId);
		const existing = totals.get(normalizedTalkId);
		totals.set(normalizedTalkId, {
			pagePath: existing?.pagePath ?? pagePath,
			talkId: normalizedTalkId,
			views: (existing?.views ?? 0) + views,
		});
	}

	return [...totals.values()].sort((a, b) => b.views - a.views);
}

function extractTalkIdFromPath(pagePath: string): string | null {
	const match = pagePath.match(/^\/talks\/([^/?#]+)/);
	if (!match) return null;

	try {
		return decodeURIComponent(match[1]);
	} catch {
		return match[1];
	}
}

async function getAccessToken(
	credentials: GoogleAnalyticsCredentials,
): Promise<string> {
	if ("client_id" in credentials) {
		return getOAuthAccessToken(credentials);
	}

	return getGoogleServiceAccountAccessToken(credentials, GA4_SCOPE);
}

async function getOAuthAccessToken(
	credentials: AuthorizedUserCredentials,
): Promise<string> {
	const tokenParameters = new URLSearchParams({
		client_id: credentials.client_id,
		grant_type: "refresh_token",
		refresh_token: credentials.refresh_token,
	});
	if (credentials.client_secret) {
		tokenParameters.set("client_secret", credentials.client_secret);
	}

	const response = await fetch(TOKEN_URL, {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: tokenParameters,
		cache: "no-store",
	});

	// SAFETY: The OAuth token endpoint owns this documented response schema; access_token is checked before use.
	const data = (await response.json()) as TokenResponse;
	if (!response.ok || !data.access_token) {
		throw new Error(
			`GA4 OAuth token request failed: ${data.error_description ?? data.error ?? response.statusText}`,
		);
	}

	return data.access_token;
}

async function getServiceAccountCredentials(): Promise<GoogleAnalyticsCredentials> {
	const inlineJson =
		process.env.GA4_SERVICE_ACCOUNT_JSON ||
		process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON;

	if (inlineJson) {
		return parseGoogleAnalyticsCredentialsJson(inlineJson);
	}

	const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
	if (credentialsPath) {
		return parseGoogleAnalyticsCredentialsJson(
			await readFile(credentialsPath, "utf8"),
		);
	}

	const oauthCredentials = getOAuthCredentialsFromEnv();
	if (oauthCredentials) return oauthCredentials;

	const clientEmail = process.env.GA4_CLIENT_EMAIL?.trim();
	const privateKey = normalizeGooglePrivateKey(
		process.env.GA4_PRIVATE_KEY ?? "",
	);
	if (clientEmail && privateKey) {
		return { clientEmail, privateKey };
	}

	throw new Error(
		"Missing GA4 credentials. Set GA4_SERVICE_ACCOUNT_JSON, GOOGLE_APPLICATION_CREDENTIALS, GA4_CLIENT_EMAIL with GA4_PRIVATE_KEY, or GA4_OAUTH_CLIENT_ID with GA4_OAUTH_CLIENT_SECRET and GA4_OAUTH_REFRESH_TOKEN.",
	);
}

function getOAuthCredentialsFromEnv(): AuthorizedUserCredentials | null {
	const clientId = process.env.GA4_OAUTH_CLIENT_ID?.trim();
	const clientSecret = process.env.GA4_OAUTH_CLIENT_SECRET?.trim();
	const refreshToken = process.env.GA4_OAUTH_REFRESH_TOKEN?.trim();

	if (!clientId && !clientSecret && !refreshToken) return null;

	if (!clientId || !refreshToken) {
		throw new Error(
			"GA4 OAuth credentials require GA4_OAUTH_CLIENT_ID and GA4_OAUTH_REFRESH_TOKEN. Set GA4_OAUTH_CLIENT_SECRET when the OAuth client requires one.",
		);
	}

	const credentials: AuthorizedUserCredentials = {
		client_id: clientId,
		refresh_token: refreshToken,
		type: "authorized_user",
	};
	if (clientSecret) {
		credentials.client_secret = clientSecret;
	}
	return credentials;
}

// Parsed credential fields have no type until this JSON-boundary predicate accepts the object.
/* oxlint-disable anti-slop/no-unknown-parameters */
function isCredentialsInput(
	value: unknown,
): value is GoogleAnalyticsCredentialsInput {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
/* oxlint-enable anti-slop/no-unknown-parameters */

// Credential scalar fields are validated through this type guard before string operations.
// oxlint-disable-next-line anti-slop/no-unknown-parameters
function isString(value: unknown): value is string {
	return typeof value === "string";
}

function parseGoogleAnalyticsCredentialsJson(
	json: string,
): GoogleAnalyticsCredentials {
	const parsed: unknown = JSON.parse(json);
	if (!isCredentialsInput(parsed)) {
		throw new Error("GA4 credentials JSON must contain an object.");
	}

	if (isAuthorizedUserCredentials(parsed)) {
		const credentials: AuthorizedUserCredentials = {
			client_id: parsed.client_id.trim(),
			refresh_token: parsed.refresh_token.trim(),
			type: "authorized_user",
		};
		if (isString(parsed.client_secret) && parsed.client_secret.trim()) {
			credentials.client_secret = parsed.client_secret.trim();
		}
		return credentials;
	}

	return parseGoogleServiceAccountCredentials(json, "GA4");
}

function isAuthorizedUserCredentials(
	credentials: GoogleAnalyticsCredentialsInput,
): credentials is AuthorizedUserCredentials {
	return Boolean(
		isString(credentials.client_id) &&
		credentials.client_id.trim() &&
		isString(credentials.refresh_token) &&
		credentials.refresh_token.trim(),
	);
}

function getPropertyResource(): string {
	const propertyId = getPropertyId();
	if (!propertyId) {
		throw new Error("Missing GA4_PROPERTY_ID.");
	}

	return propertyId.startsWith("properties/")
		? propertyId
		: `properties/${propertyId}`;
}

function getPropertyId(): string {
	return process.env.GA4_PROPERTY_ID?.trim() ?? "";
}

export function getPopularVideoLookbackDays(): number {
	const value = Number.parseInt(
		process.env.GA4_POPULAR_VIDEO_LOOKBACK_DAYS ?? "",
		10,
	);

	if (Number.isFinite(value) && value > 0) {
		return value;
	}

	return DEFAULT_LOOKBACK_DAYS;
}
