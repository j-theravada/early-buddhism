"use client";

import { ChevronDown, Table2 } from "lucide-react";
import {
	Area,
	CartesianGrid,
	ComposedChart,
	Line,
	Pie,
	PieChart,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import { Card } from "@/components/ui/card";
import { ChartContainer, ChartTooltipContent } from "@/components/ui/chart";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { DailyUsers } from "../../application/analytics/traffic";

const userSeries = [
	{ key: "totalUsers", label: "総ユーザー数", color: "#087e78" },
	{ key: "newUsers", label: "新規ユーザー数", color: "#5b5fc7" },
] as const;

const events = [
	{ key: "first_visit", label: "初回訪問" },
	{ key: "session_start", label: "セッション" },
	{ key: "video_start", label: "動画再生" },
] as const;

const categories = [
	{ key: "human", name: "一般", fill: "#34876b" },
	{ key: "aiReferral", name: "AI経由", fill: "#4575ca" },
	{ key: "suspectedBot", name: "Bot疑い", fill: "#dc8a29" },
] as const;

type Events = Record<(typeof events)[number]["key"], number>;
type EventTotals = {
	human: Events;
	aiReferral: Events;
	suspectedBot: Events | null;
};

function shortDate(date: string) {
	return `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
}

export function UserTrend({
	daily,
	...counts
}: {
	daily: DailyUsers[];
	totalUsers: number;
	newUsers: number;
}) {
	const [total, newUsers] = userSeries;
	return (
		<Card aria-labelledby="user-title">
			<h2 className="text-lg font-semibold" id="user-title">
				ユーザー数の推移
			</h2>
			<dl className="mt-5 grid grid-cols-2 divide-x divide-stone-200">
				{userSeries.map(({ key, label, color }) => (
					<div
						key={key}
						className="last:pl-2 min-[380px]:last:pl-4 sm:last:pl-8"
					>
						<dt className="flex items-center gap-1.5 text-xs whitespace-nowrap text-stone-600 min-[380px]:text-sm">
							<span
								aria-hidden
								className="w-4 border-t-[3px] sm:w-5"
								style={{
									borderColor: color,
									borderStyle: key === "newUsers" ? "dashed" : "solid",
								}}
							/>
							{label}
						</dt>
						<dd className="mt-1 text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
							{counts[key].toLocaleString("ja-JP")}
							<span className="ml-1 text-sm font-normal text-stone-600">
								人
							</span>
						</dd>
					</div>
				))}
			</dl>
			<ChartContainer className="mt-6 h-56 w-full sm:h-[265px]">
				<ComposedChart
					accessibilityLayer
					data={daily}
					title="日別の総ユーザー数と新規ユーザー数（人）"
					margin={{ left: 0, right: 12, top: 6, bottom: 0 }}
				>
					<defs>
						<linearGradient id="total-fill" x1="0" y1="0" x2="0" y2="1">
							<stop offset="0%" stopColor={total.color} stopOpacity={0.2} />
							<stop offset="100%" stopColor={total.color} stopOpacity={0.015} />
						</linearGradient>
					</defs>
					<CartesianGrid vertical={false} strokeDasharray="3 4" />
					<XAxis
						dataKey="date"
						tickFormatter={shortDate}
						tickLine={false}
						axisLine={false}
						tickMargin={10}
						minTickGap={20}
						interval="preserveStartEnd"
						height={34}
					/>
					<YAxis
						allowDecimals={false}
						tickLine={false}
						axisLine={false}
						tickMargin={8}
						width={38}
					/>
					<Tooltip
						content={ChartTooltipContent}
						cursor={{ stroke: "#a8a29e", strokeDasharray: "4 4" }}
						isAnimationActive={false}
					/>
					<Area
						name={total.label}
						dataKey={total.key}
						unit="人"
						fill="url(#total-fill)"
						fillOpacity={1}
						stroke={total.color}
						strokeWidth={2.5}
						isAnimationActive={false}
					/>
					<Line
						name={newUsers.label}
						dataKey={newUsers.key}
						unit="人"
						dot={false}
						stroke={newUsers.color}
						strokeDasharray="6 4"
						strokeWidth={2.5}
						isAnimationActive={false}
					/>
				</ComposedChart>
			</ChartContainer>
			<p className="mt-4 text-xs leading-5 text-stone-600">
				期間中に複数回訪れた人も1人として集計します。
				{daily.some((row) => row.totalUsers === null) &&
					"欠測日は表に「—」と表示します。"}
			</p>
		</Card>
	);
}

export function EventBreakdown(traffic: EventTotals) {
	return (
		<Card aria-labelledby="visit-title">
			<h2 id="visit-title" className="text-lg font-semibold">
				イベントの内訳
				<span className="ml-1 text-sm font-normal text-stone-600">
					（推定）
				</span>
			</h2>
			<Tabs defaultValue={events[0].key} className="mt-4 gap-4">
				<TabsList aria-label="内訳の対象" className="sm:w-full">
					{events.map(({ key, label }) => (
						<TabsTrigger
							className="px-1 text-xs min-[380px]:text-sm sm:flex-1"
							value={key}
							key={key}
						>
							{label}
						</TabsTrigger>
					))}
				</TabsList>
				{events.map(({ key, label }) => {
					const slices = categories.flatMap(({ key: category, name, fill }) => {
						const counts = traffic[category];
						return counts ? [{ name, fill, count: counts[key] }] : [];
					});
					const sum = slices.reduce((n, row) => n + row.count, 0);
					return (
						<TabsContent value={key} key={key}>
							<div className="relative mx-auto size-[176px]">
								{sum > 0 ? (
									<PieChart
										width={176}
										height={176}
										accessibilityLayer={false}
										aria-hidden
									>
										<Pie
											data={slices}
											dataKey="count"
											nameKey="name"
											innerRadius={64}
											outerRadius={83}
											startAngle={90}
											endAngle={-270}
											strokeWidth={1}
											isAnimationActive={false}
										/>
									</PieChart>
								) : (
									<div className="absolute inset-1 rounded-full border-[19px] border-stone-100" />
								)}
								<div className="absolute inset-0 flex flex-col items-center justify-center">
									<span className="text-xs text-stone-600">{label}</span>
									<span className="text-2xl font-semibold tabular-nums">
										{sum.toLocaleString("ja-JP")}
										<span className="ml-0.5 text-xs font-normal">件</span>
									</span>
								</div>
							</div>
							<ul className="mt-3 divide-y divide-stone-100 text-sm tabular-nums">
								{slices.map(({ name, fill, count }) => (
									<li key={name} className="flex items-center gap-2 py-2.5">
										<span
											className="size-2.5 rounded-full"
											style={{ backgroundColor: fill }}
										/>
										{name}{" "}
										<span className="ml-auto font-semibold">
											{count.toLocaleString("ja-JP")}件
										</span>
										<span className="w-16 text-right text-stone-600">
											{sum ? `${((count * 100) / sum).toFixed(1)}%` : "—"}
										</span>
									</li>
								))}
							</ul>
						</TabsContent>
					);
				})}
			</Tabs>
		</Card>
	);
}

export function DailyUserTable({ daily }: { daily: DailyUsers[] }) {
	return (
		<details className="group rounded-xl border bg-white shadow-sm">
			<summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 text-sm font-medium sm:px-6 [&::-webkit-details-marker]:hidden">
				<Table2 className="size-4 text-stone-500" aria-hidden />
				日別のユーザー数
				<ChevronDown
					aria-hidden
					className="ml-auto size-4 group-open:rotate-180"
				/>
			</summary>
			<div className="max-h-80 overflow-auto border-t">
				<table className="w-full text-right text-xs whitespace-nowrap tabular-nums sm:text-sm">
					<thead className="sticky top-0 bg-stone-100">
						<tr>
							<th scope="col" className="px-3 py-2 text-left sm:px-6">
								日付
							</th>
							{userSeries.map(({ label }) => (
								<th key={label} scope="col" className="px-2 py-2 sm:px-6">
									{label}
								</th>
							))}
						</tr>
					</thead>
					<tbody className="divide-y divide-stone-100">
						{daily.map((day) => (
							<tr key={day.date} className="hover:bg-stone-50">
								<th
									scope="row"
									className="px-3 py-2 text-left font-normal sm:px-6"
								>
									{day.date}
								</th>
								{userSeries.map(({ key }) => (
									<td key={key} className="px-2 py-2 sm:px-6">
										{day[key] === null
											? "—"
											: `${day[key].toLocaleString("ja-JP")}人`}
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</details>
	);
}
