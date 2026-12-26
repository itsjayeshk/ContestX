import { z } from "zod";
import { destroySession } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/password";
import { rateLimit } from "@/lib/rate-limit";
import { HttpError } from "@/lib/http";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { parseBody, requireUser, route } from "@/lib/http";
import { accountSchema } from "@/lib/validation";

export const PUT = route(async (req) => {
  const user = await requireUser();
  const body = await parseBody(req, accountSchema);
  await prisma.user.update({ where: { id: user.id }, data: body });
  return NextResponse.json({ ok: true });
});

export const DELETE = route(async (req) => {
  const user = await requireUser();
  const { password } = await parseBody(req, z.object({
    password: z.string().min(1).max(200), confirm: z.literal("DELETE"),
  }));
  if (!rateLimit(`delete:${user.id}`, 5, 15 * 60_000).ok)
    throw new HttpError(429, "Too many attempts. Try again in 15 minutes.");
  const account = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  if (!(await verifyPassword(password, account.passwordHash)))
    throw new HttpError(403, "Incorrect password");
  // All user-owned records reference User with ON DELETE CASCADE.
  await prisma.user.delete({ where: { id: user.id } });
  await destroySession();
  return NextResponse.json({ ok: true });
});
