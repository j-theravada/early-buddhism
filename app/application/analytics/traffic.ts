export function classifyBrowserTraffic(
	channel: string,
	source: string,
	country: string,
	browser: string,
	os: string,
	resolution: string,
	language: string,
): "human" | "aiReferral" | "otherBot" {
	if (
		channel === "AI Assistant" ||
		/(?:^|\.)(?:chatgpt\.com|chat\.openai\.com|claude\.ai|perplexity\.ai|gemini\.google\.com|copilot\.microsoft\.com|grok\.com|chat\.deepseek\.com)$/i.test(
			source,
		) ||
		/^(?:chatgpt|claude|perplexity|gemini|copilot|grok|deepseek)$/i.test(source)
	) {
		return "aiReferral";
	}

	// These two clusters were observed on this property in December 2026.
	if (
		channel === "Direct" &&
		browser === "Chrome" &&
		os === "Windows" &&
		((country === "China" &&
			language === "Chinese" &&
			resolution === "1600x1600") ||
			(country === "Singapore" &&
				language === "English" &&
				resolution === "1280x1200"))
	) {
		return "otherBot";
	}

	return "human";
}

const japanDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" });

export function japanDate(date: Date): string {
	return japanDay.format(date);
}
