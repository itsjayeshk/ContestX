import { afterEach, describe, expect, it, vi } from "vitest";
import { gistId, hashProof, verifiedOwner } from "@/lib/github-proof";

const owner = { type: "User", id: 1234 };
const gist = { public: true, owner, files: { "contestx.txt": { content: "proof\n" } } };
const mock = vi.hoisted(() => ({
  count: vi.fn(), findUniqueOrThrow: vi.fn(), updateMany: vi.fn(), create: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: { user: mock } }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => ({ id: "member" }) }));
vi.mock("@/lib/auth/password", () => ({ hashPassword: async () => "hashed" }));
import { POST } from "@/app/api/account/github/route";
import { POST as check } from "@/app/api/contributors/check/route";
import { trustedWorkflow, verifyWorkflow } from "@/lib/workflow-identity";
vi.mock("@/lib/workflow-identity", async (original) => ({
  ...(await original<typeof import("@/lib/workflow-identity")>()), verifyWorkflow: vi.fn(),
}));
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
  it("restricts signed claims to this repository and the trusted main workflow", () => {
    const claims = {
      repository_id: "1433094818", repository: "itsjayeshk/ContestX",
      workflow_ref: "itsjayeshk/ContestX/.github/workflows/contributor-link.yml@refs/heads/main",
      ref: "refs/heads/main", event_name: "pull_request_target",
    };
    expect(trustedWorkflow(claims)).toBe(true);
    expect(trustedWorkflow({ ...claims, event_name: "issue_comment" })).toBe(true);
    for (const key of Object.keys(claims)) expect(trustedWorkflow({ ...claims, [key]: "other" })).toBe(false);
  });
  const request = (ids: string[], key = "test") => new Request("https://example.test/api/contributors/check", {
    method: "POST", headers: { authorization: "Bearer " + key }, body: JSON.stringify(ids),
  });
  it("rejects untrusted checks before looking up any user", async () => {
    vi.mocked(verifyWorkflow).mockResolvedValueOnce(false).mockResolvedValue(true);
    expect((await check(request(["1"]))).status).toBe(401);
    expect((await check(request([]))).status).toBe(400);
    expect((await check(request(["bad"]))).status).toBe(400);
    expect(mock.count).not.toHaveBeenCalled();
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
  it("requires every distinct author on a shared SHA to have a link", async () => {
    vi.mocked(verifyWorkflow).mockResolvedValue(true);
    mock.count.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const ids = ["1234", "1234", "999"];
    expect(await (await check(request(ids))).json()).toEqual({ linked: false });
    expect(mock.count).toHaveBeenCalledWith({ where: { githubId: { in: ["1234", "999"] } } });
    expect(await (await check(request(ids))).json()).toEqual({ linked: true });
  });
});
