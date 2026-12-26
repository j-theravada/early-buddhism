"use client";

import { Show, UserButton } from "@clerk/nextjs";
import { Captions, ChartNoAxesColumn, History } from "lucide-react";
import Link from "next/link";
import type { AdminAccess } from "../application/auth/admin-access";

type Props = {
	variant: "desktop" | "mobile";
	access: AdminAccess | null;
};

export default function AuthNav({ variant, access }: Props) {
	const className =
		variant === "desktop"
			? "font-display text-[15px] font-semibold text-[#303030] transition-colors hover:text-[#9d7e4c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9d7e4c]/50"
			: "font-display text-base font-semibold text-white transition-colors hover:text-[#fffbeb]";

	return (
		<>
			<Show when="signed-out">
				<Link className={className} href="/login">
					ログイン
				</Link>
				<Link className={className} href="/sign-up">
					新規登録
				</Link>
			</Show>
			<Show when="signed-in">
				<UserButton userProfileMode="navigation" userProfileUrl="/account">
					<UserButton.MenuItems>
						{access?.isSubtitleAdmin ? (
							<UserButton.Link
								href="/subtitle-admin"
								label="字幕管理"
								labelIcon={<Captions aria-hidden className="size-4" />}
							/>
						) : null}
						{access?.canViewAnalytics ? (
							<UserButton.Link
								href="/admin/analytics"
								label="アクセス解析"
								labelIcon={<ChartNoAxesColumn aria-hidden className="size-4" />}
							/>
						) : null}
						<UserButton.Link
							href="/history"
							label="視聴履歴"
							labelIcon={<History aria-hidden className="size-4" />}
						/>
					</UserButton.MenuItems>
				</UserButton>
			</Show>
		</>
	);
}
