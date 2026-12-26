const japanDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" });
export const DEFAULT_TRAFFIC_DAYS = 28;

export function trafficReportPeriod(
	days = DEFAULT_TRAFFIC_DAYS,
	now = Date.now(),
) {
	const end = now - 3 * 86_400_000;
	return {
		start: japanDay.format(end - (days - 1) * 86_400_000),
		end: japanDay.format(end),
	};
}

export type DailyUsers = {
	date: string;
	totalUsers: number | null;
	newUsers: number | null;
};
