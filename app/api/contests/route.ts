import { NextResponse } from "next/server";
import { requireUser, route } from "@/lib/http";
import { loadContests, loadFreshness } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const user = await requireUser();
  const [contests, freshness] = await Promise.all([loadContests(user), loadFreshness()]);
  return NextResponse.json({ viewer: user.name || "Member", contests, freshness, generatedAt: new Date().toISOString() }, { headers: { "Cache-Control": "private, no-store" } });
});
