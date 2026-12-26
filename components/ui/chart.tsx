"use client";

import type { ComponentProps } from "react";
import {
	ResponsiveContainer,
	type TooltipContentProps,
	type TooltipValueType,
} from "recharts";
import { cn } from "@/lib/utils";

// Adapted from shadcn/ui's chart primitives. Recharts series own their names and colors.
export function ChartContainer({
	className,
	children,
	...props
}: ComponentProps<"div">) {
	return (
		<div
			data-slot="chart"
			className={cn(
				"min-w-0 text-xs [&_.recharts-cartesian-axis-tick_text]:fill-stone-600 [&_.recharts-cartesian-grid_line]:stroke-stone-200 [&_.recharts-surface:focus-visible]:outline-teal-700",
				className,
			)}
			{...props}
		>
			<ResponsiveContainer initialDimension={{ width: 320, height: 200 }}>
				{children}
			</ResponsiveContainer>
		</div>
	);
}

export function ChartTooltipContent({
	active,
	label,
	payload,
}: TooltipContentProps<TooltipValueType, string | number>) {
	if (!active || !payload.length) return null;
	return (
		<output className="grid min-w-36 gap-1.5 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
			{label && <p className="font-medium">{label}</p>}
			{payload.map(({ color, name, value, unit }) => (
				<div key={name} className="flex items-center gap-2">
					<span
						className="size-2 rounded-full"
						style={{ backgroundColor: color }}
					/>
					<span className="text-stone-600">{name}</span>
					<span className="ml-auto pl-2 font-semibold tabular-nums">
						{value?.toLocaleString("ja-JP")}
						{unit}
					</span>
				</div>
			))}
		</output>
	);
}
