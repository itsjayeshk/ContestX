import { afterEach, describe, expect, it, vi } from "vitest";
import { gistId, hashProof, pullAuthor, verifiedOwner } from "@/lib/github-proof";

const owner = { type: "User", id: 1234 };
const sha = "a".repeat(40);
const gist = { public: true, owner, files: { "contestx.txt": { content: "proof\n" } } };
const mock = vi.hoisted(() => ({
  findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), updateMany: vi.fn(), create: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: { user: mock } }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => ({ id: "member" }) }));
vi.mock("@/lib/auth/password", () => ({ hashPassword: async () => "hashed" }));
import { POST } from "@/app/api/account/github/route";
import { GET } from "@/app/api/contributors/check/route";
import { createUser } from "@/lib/users";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("contributor identity", () => {
  it("never promotes a self-registered email", async () => {
    vi.stubEnv("ADMIN_EMAILS", "admin@example.test");
    await createUser({ email: "admin@example.test", password: "local" });
    expect(mock.create.mock.calls[0][0].data.role).toBe("USER");
  });
  it("only extracts IDs from GitHub Gist URLs", () => {
    const id = "a".repeat(32);
    expect(gistId("https://gist.github.com/test/" + id)).toBe(id);
    for (const url of ["https://example.org/test/", "https://gist.github.com@example.org/test/", "https://gist.github.com/../"]) {
      expect(gistId(url + id)).toBeUndefined();
    }
  });
  it("uses the GitHub owner and requires an exact, complete public proof", () => {
    expect(verifiedOwner(gist, hashProof("proof"))).toBe("1234");
    expect(verifiedOwner(gist, hashProof("different"))).toBeNull();
    expect(verifiedOwner({ ...gist, public: false }, hashProof("proof"))).toBeNull();
    expect(verifiedOwner({ ...gist, files: { "contestx.txt": { content: "proof", truncated: true } } }, hashProof("proof"))).toBeNull();
  });
  it("binds the answer to the current PR head and author", () => {
    const pr = { user: owner, state: "open", head: { sha, user: { id: 999 } } };
    expect(pullAuthor(pr, sha)).toBe("1234");
    expect(pullAuthor(pr, "b".repeat(40))).toBeNull();
    expect(pullAuthor({ ...pr, state: "closed" }, sha)).toBeNull();
  });
  const verify = () => POST(new Request("https://example.test/api/account/github", {
    method: "POST", body: JSON.stringify({ action: "verify", url: "https://gist.github.com/example/" + "a".repeat(32) }),
  }));
  it("rejects expired or consumed proofs before calling GitHub", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    mock.findUniqueOrThrow.mockResolvedValueOnce({ githubChallenge: "old", githubExpiresAt: new Date(0) }).mockResolvedValueOnce({});
    expect((await verify()).status).toBe(400);
    expect((await verify()).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("atomically consumes only the signed-in user's live challenge", async () => {
    const githubChallenge = hashProof("proof");
    mock.findUniqueOrThrow.mockResolvedValue({ githubChallenge, githubExpiresAt: new Date(Date.now()+60000) });
    vi.stubGlobal("fetch", async () => Response.json(gist));
    mock.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    expect((await verify()).status).toBe(200);
    expect(mock.updateMany).toHaveBeenCalledWith({
      where: { id: "member", githubId: null, githubChallenge, githubExpiresAt: { gt: expect.any(Date) } },
      data: { githubId: "1234", githubChallenge: null, githubExpiresAt: null },
    });
    expect((await verify()).status).toBe(409);
  });
  it("never trusts a submitted user ID or returns private account details", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ state: "open", user: owner, head: { sha } }));
    mock.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "private" });
    const req = new Request("https://example.test/api/contributors/check?pr=5&githubId=999&sha=" + sha);
    expect(await (await GET(req)).json()).toEqual({ linked: false });
    expect(mock.findUnique).toHaveBeenCalledWith({ where: { githubId: "1234" }, select: { id: true } });
    expect(await (await GET(req)).json()).toEqual({ linked: true });
  });
});
