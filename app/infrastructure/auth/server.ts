import { currentUser } from "@clerk/nextjs/server";
import { adminAccessFor } from "../../application/auth/admin-access";

export async function getCurrentAccess() {
	const user = await currentUser();
	if (!user) return null;
	return { userId: user.id, ...adminAccessFor(user.privateMetadata) };
}
