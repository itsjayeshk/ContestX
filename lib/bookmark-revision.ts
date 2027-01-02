import type { Prisma } from "@/generated/prisma/client";

/** Keep a revision even after removal so offline edits can detect web changes. */
export async function updateBookmark(
  tx: Prisma.TransactionClient, userId: string, contestId: string, bookmarked: boolean, expectedVersion?: number, operationId?: string,
) {
  const contest = await tx.contest.findUnique({ where: { id: contestId }, select: { id: true } });
  if (!contest) return { status: 404 as const };

  await tx.$executeRawUnsafe(
    'INSERT INTO "BookmarkRevision" ("userId","contestId","version") VALUES ($1,$2,0) ON CONFLICT DO NOTHING',
    userId, contestId,
  );
  const [revision] = await tx.$queryRawUnsafe<{ version: number; operationId: string | null }[]>(
    'SELECT "version", "operationId" FROM "BookmarkRevision" WHERE "userId" = $1 AND "contestId" = $2 FOR UPDATE', userId, contestId,
  );
  if (operationId && revision.operationId === operationId) {
    const existing = await tx.contestBookmark.findUnique({ where: { userId_contestId: { userId, contestId } } });
    return { status: 200 as const, version: revision.version, bookmarked: !!existing };
  }
  if (expectedVersion !== undefined && revision.version !== expectedVersion) {
    const existing = await tx.contestBookmark.findUnique({ where: { userId_contestId: { userId, contestId } } });
    return { status: 409 as const, version: revision.version, bookmarked: !!existing };
  }
  const version = revision.version + 1;
  await tx.$executeRawUnsafe(
    'UPDATE "BookmarkRevision" SET "version" = $3, "operationId" = $4 WHERE "userId" = $1 AND "contestId" = $2', userId, contestId, version, operationId ?? null,
  );
  if (bookmarked) {
    await tx.contestBookmark.upsert({ where: { userId_contestId: { userId, contestId } }, create: { userId, contestId }, update: {} });
  } else {
    await tx.contestBookmark.deleteMany({ where: { userId, contestId } });
  }
  return { status: 200 as const, version, bookmarked };
}
