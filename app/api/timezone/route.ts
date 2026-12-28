import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { parseBody, requireUser, route } from "@/lib/http";
import { isValidTimezone } from "@/lib/time";

const schema = z.object({ timezone: z.string().refine(isValidTimezone, "Unknown timezone") });

export const POST = route(async (req) => {
  const user = await requireUser();
  const { timezone } = await parseBody(req, schema);
  await prisma.user.update({ where: { id: user.id }, data: { timezone } });
  return NextResponse.json({ ok: true, timezone });
});
