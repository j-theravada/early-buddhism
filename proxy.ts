import { clerkMiddleware } from "@clerk/nextjs/server";
import type { NextFetchEvent, NextRequest } from "next/server";
import { pageCrawler } from "./app/infrastructure/analytics/crawlers";

const clerk = clerkMiddleware();

export default function proxy(request: NextRequest, event: NextFetchEvent) {
	if (process.env.VERCEL_ENV === "production") {
		const crawler = pageCrawler(
			request.method,
			request.nextUrl,
			request.headers,
		);
		if (crawler) {
			const date = new Date();
			event.waitUntil(
				import("./app/infrastructure/analytics/crawler-requests")
					.then(({ recordCrawlerRequest }) =>
						recordCrawlerRequest(crawler, date),
					)
					.catch(() => {
						console.warn("Could not record crawler request.");
					}),
			);
		}
	}
	return clerk(request, event);
}

export const config = {
	matcher: [
		"/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
		"/(api|trpc)(.*)",
		"/__clerk/(.*)",
	],
};
