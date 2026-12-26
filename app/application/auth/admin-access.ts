type RoleMetadata = {
	role?: unknown;
	roles?: unknown;
};

export type AdminAccess = {
	isSubtitleAdmin: boolean;
	canViewAnalytics: boolean;
};

export function adminAccessFor({ role, roles }: RoleMetadata): AdminAccess {
	// An explicit list replaces the legacy single role, including on revocation.
	const assigned =
		roles === undefined ? [role] : Array.isArray(roles) ? roles : [];
	return {
		isSubtitleAdmin: assigned.includes("subtitle_admin"),
		canViewAnalytics: assigned.includes("analytics_viewer"),
	};
}
