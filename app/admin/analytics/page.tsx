import { ArrowLeft, CalendarDays } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
	DEFAULT_TRAFFIC_DAYS,
	trafficReportPeriod,
} from "../../application/analytics/traffic";
import Footer from "../../components/footer";
import { getTrafficReport } from "../../infrastructure/analytics/google-analytics";
import { getCurrentAccess } from "../../infrastructure/auth/server";
import { DailyUserTable, EventBreakdown, UserTrend } from "./traffic-charts";

export const metadata: Metadata = {
	title: "アクセス解析",
	robots: { follow: false, index: false },
};

const periods = [7, DEFAULT_TRAFFIC_DAYS, 90];

type Props = {
	searchParams?: Promise<{ days?: string | string[] }>;
};

export default async function AnalyticsPage({ searchParams }: Props = {}) {
	const access = await getCurrentAccess();
	if (!access) redirect("/login?redirect_url=/admin/analytics");
	if (!access.canViewAnalytics) notFound();

	const requested = (await searchParams)?.days;
	const days =
		periods.find((value) => String(value) === requested) ??
		DEFAULT_TRAFFIC_DAYS;
	const period = trafficReportPeriod(days);
	const report = await getTrafficReport(period).catch(() => null);

	return (
		<div className="flex min-h-screen flex-col bg-[#faf9f6] text-stone-900">
			<main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-12 sm:px-8 sm:pt-9">
				<Link
					className="inline-flex items-center gap-1.5 text-sm text-[#805f30] hover:underline"
					href="/"
				>
					<ArrowLeft aria-hidden className="size-4" />
					トップへ戻る
				</Link>
				<header className="mt-5 mb-6 flex flex-wrap items-center justify-between gap-4">
					<div>
						<h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
							アクセス解析
						</h1>
						<p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-stone-600">
							<CalendarDays aria-hidden className="size-4" />
							{period.start} 〜 {period.end}
							<span className="text-xs">日本時間・3日前まで</span>
						</p>
					</div>
					<nav
						aria-label="集計期間"
						className="flex w-full gap-1 rounded-xl border border-stone-200 bg-stone-100 p-1 sm:w-auto"
					>
						{periods.map((value) => (
							<Button
								asChild
								key={value}
								variant="ghost"
								className="flex-1 rounded-lg text-stone-600 aria-[current=page]:bg-white aria-[current=page]:text-stone-950 aria-[current=page]:shadow-sm sm:min-w-20"
							>
								<Link
									href={`/admin/analytics?days=${value}`}
									aria-current={value === days ? "page" : undefined}
									prefetch={false}
									scroll={false}
								>
									{value}日間
								</Link>
							</Button>
						))}
					</nav>
				</header>
				{report ? (
					<div className="space-y-5">
						<div className="grid gap-5 lg:grid-cols-[minmax(0,1.8fr)_minmax(360px,1fr)]">
							<UserTrend
								daily={report.daily}
								totalUsers={report.totalUsers}
								newUsers={report.newUsers}
							/>
							<EventBreakdown
								human={report.human}
								aiReferral={report.aiReferral}
								suspectedBot={report.suspectedBot}
							/>
						</div>
						<DailyUserTable daily={report.daily} />
						<div className="space-y-1 text-xs leading-5 text-stone-600">
							<p>
								GA4のイベント数には、同じ人による複数回の訪問や再生も含まれます。
							</p>
							<p>
								AI経由はAIサービスからの流入です。引用の有無は分かりません。Bot疑いは端末や地域などの特徴から推定しています。
							</p>
						</div>
					</div>
				) : (
					<output className="block rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
						GA4のユーザー数を取得できませんでした。時間をおいて再読み込みしてください。
					</output>
				)}
			</main>
			<Footer />
		</div>
	);
}
