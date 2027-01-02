import { prisma } from "@/lib/db";
import { githubData, pullAuthor } from "@/lib/github-proof";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// Reveal only eligibility for a current public ContestX PR, never account details.
export async function GET(req: Request) {
  const query = new URL(req.url).searchParams;
  const number = query.get("pr") ?? "", sha = query.get("sha") ?? "";
  const answer = (linked: boolean, status = 200) =>
    Response.json({ linked }, { status, headers: { "Cache-Control": "no-store" } });
  if (!/^[1-9]\d{0,8}$/.test(number) || !/^[a-f0-9]{40}$/.test(sha)) return answer(false, 400);
  if (!rateLimit("check:" + clientIp(req), 15, 60000).ok) return answer(false, 429);
  try {
    const data = await githubData("repos/itsjayeshk/ContestX/pulls/" + number);
    const githubId = pullAuthor(data, sha);
    if (!githubId) return answer(false, 409);
    const account = await prisma.user.findUnique({ where: { githubId }, select: { id: true } });
    return answer(!!account);
  } catch {
    return answer(false, 503);
  }
}
