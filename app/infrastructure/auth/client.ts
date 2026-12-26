"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import type { AdminAccess } from "../../application/auth/admin-access";

export function useIsSignedIn(): boolean {
	return useAuth().isSignedIn === true;
}

async function fetchAdminAccess(
	signal: AbortSignal,
): Promise<AdminAccess | null> {
	const response = await fetch("/api/admin/access", {
		cache: "no-store",
		signal,
	});
	if (!response.ok) return null;

	// SAFETY: Only literal true values from the same-origin endpoint enable menu links.
	const body = (await response.json()) as Partial<AdminAccess> | null;
	return {
		isSubtitleAdmin: body?.isSubtitleAdmin === true,
		canViewAnalytics: body?.canViewAnalytics === true,
	};
}

export function useAdminAccess(): AdminAccess | null {
	const { userId } = useAuth();
	const [menu, setMenu] = useState<{
		userId: string;
		access: AdminAccess | null;
	} | null>(null);

	useEffect(() => {
		if (!userId) return;
		const controller = new AbortController();
		void fetchAdminAccess(controller.signal)
			.catch(() => null)
			.then((access) => {
				if (!controller.signal.aborted) setMenu({ userId, access });
				return undefined;
			});
		return () => controller.abort();
	}, [userId]);

	return menu && menu.userId === userId ? menu.access : null;
}
