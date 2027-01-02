import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { githubData, gistId, hashProof, verifiedOwner } from "@/lib/github-proof";
import { HttpError, parseBody, requireUser, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("verify"), url: z.string().max(250) }),
]);

export const POST = route(async (req) => {
  const { id } = await requireUser();
  const body = await parseBody(req, requestSchema);
  if (!rateLimit("link:" + id, 10, 600000).ok) throw new HttpError(429, "Try again in ten minutes.");
  if (body.action === "start") {
    const proof = "contestx-" + randomBytes(24).toString("hex");
    const saved = await prisma.user.updateMany({
      where: { id, githubId: null },
      data: { githubChallenge: hashProof(proof), githubExpiresAt: new Date(Date.now() + 600000) },
    });
    if (!saved.count) throw new HttpError(409, "Account already linked.");
    return Response.json({ proof }, { headers: { "Cache-Control": "no-store" } });
  }
  const gist = gistId(body.url);
  if (!gist) throw new HttpError(400, "Paste the full GitHub Gist URL.");
  const account = await prisma.user.findUniqueOrThrow({
    where: { id }, select: { githubChallenge: true, githubExpiresAt: true },
  });
  if (!account.githubChallenge || !account.githubExpiresAt || account.githubExpiresAt <= new Date())
    throw new HttpError(400, "Create a new verification code.");
  const data = await githubData("gists/" + gist).catch(() => {
    throw new HttpError(503, "GitHub is unavailable. Try again later.");
  });
  const githubId = verifiedOwner(data, account.githubChallenge);
  if (!githubId) throw new HttpError(400, "Check the public Gist filename and code.");
  try {
    const linked = await prisma.user.updateMany({
      where: { id, githubId: null, githubChallenge: account.githubChallenge, githubExpiresAt: { gt: new Date() } },
      data: { githubId, githubChallenge: null, githubExpiresAt: null },
    });
    if (!linked.count) throw new HttpError(409, "Verification expired or already used.");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002")
      throw new HttpError(409, "This GitHub account is already linked.");
    throw error;
  }
  return Response.json({ linked: true });
});
