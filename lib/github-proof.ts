import { createHash } from "node:crypto";
import { z } from "zod";

export const hashProof = (text: string) => createHash("sha256").update(text).digest("hex");
export function gistId(url: string) {
  return /^https:\/\/gist\.github\.com\/[a-z0-9-]+\/([0-9a-f]{32})\/?$/i.exec(url.trim())?.[1];
}

const owner = z.object({ id: z.number().int().positive(), type: z.literal("User") });
const gist = z.object({
  public: z.literal(true), owner,
  files: z.object({ "contestx.txt": z.object({ content: z.string().max(128), truncated: z.literal(false).optional() }) }),
});
export function verifiedOwner(data: unknown, digest: string) {
  const result = gist.safeParse(data);
  if (!result.success || hashProof(result.data.files["contestx.txt"].content.trim()) !== digest) return null;
  return String(result.data.owner.id);
}

export function pullAuthor(data: unknown, sha: string) {
  const pr = z.object({ state: z.literal("open"), user: owner, head: z.object({ sha: z.literal(sha) }) }).safeParse(data);
  return pr.success ? String(pr.data.user.id) : null;
}

export async function githubData(path: string) {
  const response = await fetch("https://api.github.com/" + path, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "ContestX-link" },
    signal: AbortSignal.timeout(8000), redirect: "error", cache: "no-store",
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("GitHub verification unavailable");
  return response.json() as Promise<unknown>;
}
