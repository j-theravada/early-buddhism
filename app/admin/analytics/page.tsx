import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import SimplePageLayout from "../../components/simple-page-layout";
import { getTrafficReport } from "../../infrastructure/analytics/google-analytics";
import { getCurrentAccess } from "../../infrastructure/auth/server";

export const metadata: Metadata = {
	title: "アクセス解析",
	robots: { follow: false, index: false },
};

export default async function AnalyticsPage() {
	const access = await getCurrentAccess();
	if (!access) redirect("/login?redirect_url=/admin/analytics");
	if (!access.canViewAnalytics) notFound();

	const report = await getTrafficReport().catch(() => null);
	if (!report) {
		return (
			<SimplePageLayout title="アクセス解析">
				<output className="block rounded-sm border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
					GA4のユーザー数を取得できませんでした。時間をおいて再読み込みしてください。
				</output>
			</SimplePageLayout>
		);
	}

	const users = [
		{ label: "総ユーザー数", count: report.totalUsers },
		{ label: "新規ユーザー数", count: report.newUsers },
	];
	const visits = [
		{ label: "一般", count: report.human.first_visit },
		{ label: "AI経由", count: report.aiReferral.first_visit },
		{ label: "Bot疑い", count: report.suspectedBot.first_visit },
	];
	return (
		<SimplePageLayout
			title="アクセス解析"
			lead="日本時間で3日前までの28日間を集計しています。"
		>
			<section
				aria-labelledby="traffic-title"
				className="rounded-sm border border-[#d6c6ad] bg-[#fffcf7] p-5 sm:p-6"
			>
				<div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
					<h2 id="traffic-title" className="font-semibold text-amber-950">
						サイトの利用状況
					</h2>
					<p className="text-xs text-stone-600">
						GA4 · {report.start} 〜 {report.end}（日本時間）
					</p>
				</div>
				<dl className="my-5 grid grid-cols-2 divide-x divide-[#e7dccb]">
					{users.map(({ label, count }) => (
						<div key={label} className="last:pl-5 sm:last:pl-8">
							<dt className="text-sm text-stone-600">{label}</dt>
							<dd className="mt-1 text-2xl font-semibold tabular-nums text-amber-950 sm:text-3xl">
								{count.toLocaleString("ja-JP")}
								<span className="ml-1 text-sm">人</span>
							</dd>
						</div>
					))}
				</dl>
				<div className="border-t border-[#e7dccb] pt-4 text-sm">
					<h3 className="font-medium text-stone-800">初回訪問の内訳（推定）</h3>
					<ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1 tabular-nums text-stone-700">
						{visits.map(({ label, count }) => (
							<li key={label}>
								{label} {count.toLocaleString("ja-JP")}件
							</li>
						))}
					</ul>
					<p className="mt-2 text-xs leading-5 text-stone-600">
						ユーザー数にはBotの疑いがある訪問も含まれます。内訳は初回訪問のイベント数です。
					</p>
				</div>
			</section>
		</SimplePageLayout>
	);
}
