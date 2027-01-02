-- CreateTable
CREATE TABLE "ReminderPauseWindow" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "resumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderPauseWindow_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReminderPauseWindow_userId_endsAt_idx" ON "ReminderPauseWindow"("userId", "endsAt");

-- AddForeignKey
ALTER TABLE "ReminderPauseWindow" ADD CONSTRAINT "ReminderPauseWindow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
