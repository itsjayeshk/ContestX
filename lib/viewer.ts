import "server-only";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";

/** Authenticate before querying any page data, including server component requests. */
export async function getViewer(destination: string) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=" + encodeURIComponent(destination));
  return { user, timezone: user.timezone };
}
