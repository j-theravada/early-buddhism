import { userAgentFromString } from "next/server";
import { SITE_URL } from "../../utils/seo";

// Only these fixed labels reach storage. A claimed identity is not verified.
const aiCrawlers = [
	"GPTBot",
	"OAI-SearchBot",
	"ChatGPT-User",
	"ClaudeBot",
	"Claude-User",
	"Claude-SearchBot",
	"anthropic-ai",
	"PerplexityBot",
	"Perplexity-User",
	"Google-CloudVertexBot",
	"MistralAI-User",
	"Meta-ExternalAgent",
	"DuckAssistBot",
	"YouBot",
	"cohere-ai",
] as const;
export type Crawler = (typeof aiCrawlers)[number] | "other";
const aiToken = new RegExp(`\\b(?:${aiCrawlers.join("|")})\\b`, "i");
const siteHost = new URL(SITE_URL).hostname;

function identifyCrawler(agent: string): Crawler | null {
	const token = aiToken.exec(agent)?.[0].toLowerCase();
	const crawler =
		token && aiCrawlers.find((name) => name.toLowerCase() === token);
	if (crawler) return crawler;
	if (
		/(?:bot\b|spider\b|crawler\b|headlesschrome\b|python-requests\/|curl\/|wget\/)/i.test(
			agent,
		) ||
		userAgentFromString(agent).isBot
	) {
		return "other";
	}
	return null;
}

export function pageCrawler(
	method: string,
	url: Pick<URL, "hostname" | "pathname" | "searchParams">,
	headers: Headers,
) {
	if (
		method !== "GET" ||
		url.hostname !== siteHost ||
		!/^\/(?:about(?:\/[^/.]+)?|talks(?:\/[^/.]+|\/(?:archive|page)\/\d+)?|login|sign-up|history|account)?\/?$/.test(
			url.pathname,
		) ||
		url.searchParams.has("_rsc") ||
		headers.has("rsc") ||
		(headers.has("sec-fetch-dest") &&
			headers.get("sec-fetch-dest") !== "document") ||
		headers.has("next-router-prefetch") ||
		headers.get("accept")?.includes("text/x-component") ||
		/prefetch|prerender/i.test(
			`${headers.get("purpose")} ${headers.get("sec-purpose")}`,
		)
	) {
		return null;
	}
	const agent = headers.get("user-agent");
	return agent ? identifyCrawler(agent) : null;
}
