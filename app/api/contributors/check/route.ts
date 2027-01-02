import { prisma } from "@/lib/db";
import { verifyWorkflow } from "@/lib/workflow-identity";
import { z } from "zod";

export const dynamic = "force-dynamic";

// Only the trusted base workflow can submit IDs. No public GitHub API proxy.
export async function POST(req: Request) {
  const answer = (linked: boolean, status = 200) =>
    Response.json({ linked }, { status, headers: { "Cache-Control": "no-store" } });
  if (!(await verifyWorkflow(req.headers.get("authorization")))) return answer(false, 401);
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
