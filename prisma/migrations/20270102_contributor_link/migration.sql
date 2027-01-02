ALTER TABLE "User" ADD COLUMN "githubId" TEXT,
  ADD COLUMN "githubChallenge" TEXT,
  ADD COLUMN "githubExpiresAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "User_githubId_key" ON "User"("githubId");
