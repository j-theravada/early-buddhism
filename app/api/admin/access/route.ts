import { NextResponse } from "next/server";
import { getCurrentAccess } from "../../../infrastructure/auth/server";

export async function GET() {
	const access = await getCurrentAccess();
	return NextResponse.json(
		{
			isSubtitleAdmin: access?.isSubtitleAdmin ?? false,
			canViewAnalytics: access?.canViewAnalytics ?? false,
		},
		{
			status: access ? 200 : 401,
			headers: { "Cache-Control": "private, no-store" },
		},
	);
}
