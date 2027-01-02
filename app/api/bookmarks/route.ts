import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { HttpError, parseBody, requireUser, route } from "@/lib/http";
import { reconcileReminders } from "@/lib/reminders/reconcile";
import { channelAvailability } from "@/lib/notify";
import { updateBookmark } from "@/lib/bookmark-revision";

const schema = z.object({
  contestId: z.string().min(1).max(40),
  bookmarked: z.boolean(),
  expectedAccountId: z.string().min(1).max(40).optional(),
  expectedVersion: z.number().int().min(0).max(2147483646).optional(),
  operationId: z.string().regex(/^[a-f0-9]{32}$/).optional(),
}).refine((v) => (v.expectedAccountId === undefined) === (v.expectedVersion === undefined) && (v.operationId === undefined || v.expectedAccountId !== undefined), {
  message: "Account and version must be supplied together",
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const { contestId, bookmarked, expectedAccountId, expectedVersion, operationId } = await parseBody(req, schema);
  if (expectedAccountId !== undefined && expectedAccountId !== user.id) throw new HttpError(403, "Account changed");
  const result = await prisma.$transaction((tx) => updateBookmark(tx, user.id, contestId, bookmarked, expectedVersion, operationId));
  if (result.status === 404) throw new HttpError(404, "Contest not found");
  if (result.status === 409) return NextResponse.json(result, { status: 409 });
  await reconcileReminders(prisma, channelAvailability(), { userIds: [user.id] });
  return NextResponse.json({ ok: true, bookmarked: result.bookmarked, version: result.version });
});
