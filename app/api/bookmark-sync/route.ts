import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUser, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const user = await requireUser();
  // One statement keeps the bookmark and its revision in the same snapshot.
  const bookmarks = await prisma.$queryRawUnsafe<{ id: string; url: string; bookmarked: boolean; version: number }[]>(
    'SELECT c."id", c."url", (b."contestId" IS NOT NULL) AS bookmarked, COALESCE(r."version", 0) AS version ' +
    'FROM "Contest" c LEFT JOIN "ContestBookmark" b ON b."contestId" = c."id" AND b."userId" = $1 ' +
    'LEFT JOIN "BookmarkRevision" r ON r."contestId" = c."id" AND r."userId" = $1 ' +
    'WHERE c."endTime" >= $2 AND c."isSample" = false AND c."state"::text = $3',
    user.id, new Date(Date.now() - 30 * 86400000), "SCHEDULED",
  );
  return NextResponse.json({ accountId: user.id, bookmarks }, { headers: { "Cache-Control": "private, no-store" } });
});
