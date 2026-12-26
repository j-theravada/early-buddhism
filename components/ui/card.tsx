import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: ComponentProps<"section">) {
	return (
		<section
			data-slot="card"
			className={cn(
				"flex min-w-0 flex-col rounded-xl border bg-card p-5 text-card-foreground shadow-sm sm:p-6",
				className,
			)}
			{...props}
		/>
	);
}
