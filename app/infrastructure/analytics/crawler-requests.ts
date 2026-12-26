import { between, sql } from "drizzle-orm";
import { japanDate } from "../../application/analytics/traffic";
import { getDatabase } from "../database/drizzle";
import { crawlerRequests } from "../database/schema";
import type { Crawler } from "./crawlers";

export async function recordCrawlerRequest(
	crawler: Crawler,
	date: Date,
	database = getDatabase(),
) {
	await database
		.insert(crawlerRequests)
		.values({ day: japanDate(date), crawler, requests: 1 })
		.onConflictDoUpdate({
			target: [crawlerRequests.day, crawlerRequests.crawler],
			set: { requests: sql`${crawlerRequests.requests} + 1` },
		});
}

export async function getCrawlerRequests(
	startDate: string,
	endDate: string,
	database = getDatabase(),
) {
	return database
		.select()
		.from(crawlerRequests)
		.where(between(crawlerRequests.day, startDate, endDate))
		.orderBy(crawlerRequests.day, crawlerRequests.crawler);
}
