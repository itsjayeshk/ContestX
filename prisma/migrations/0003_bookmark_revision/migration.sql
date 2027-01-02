CREATE TABLE "BookmarkRevision" (
  "userId" TEXT NOT NULL,
  "contestId" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 0,
  "operationId" TEXT,
  CONSTRAINT "BookmarkRevision_pkey" PRIMARY KEY ("userId", "contestId"),
  CONSTRAINT "BookmarkRevision_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BookmarkRevision_contestId_fkey" FOREIGN KEY ("contestId") REFERENCES "Contest"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "BookmarkRevision_contestId_idx" ON "BookmarkRevision"("contestId");
INSERT INTO "BookmarkRevision" ("userId", "contestId", "version")
SELECT "userId", "contestId", 1 FROM "ContestBookmark";
