import { prisma } from "@/lib/db";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const dynamic = "force-dynamic";

// Only the trusted base workflow can submit IDs. No public GitHub API proxy.
export async function POST(req: Request) {
  const answer = (linked: boolean, status = 200) =>
    Response.json({ linked }, { status, headers: { "Cache-Control": "no-store" } });
  const secret = process.env.CONTRIBUTOR_CHECK_SECRET;
  if (!secret || secret.length < 32) return answer(false, 503);
  const expected = Buffer.from("Bearer " + secret);
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return answer(false, 401);
  const parsed = z.array(z.string().regex(/^[1-9]\d{0,18}$/)).min(1).max(1000).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return answer(false, 400);
  const ids = [...new Set(parsed.data)];
  try {
    const count = await prisma.user.count({ where: { githubId: { in: ids } } });
    return answer(count === ids.length);
  } catch {
    return answer(false, 503);
  }
}
