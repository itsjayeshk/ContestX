import { generateKeyPair, SignJWT } from "jose";
import { expect, it, vi } from "vitest";

// Replace only GitHub's network key lookup. Verify real signatures and claims.
const key = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("jose", async (original) => ({
  ...(await original<typeof import("jose")>()),
  createRemoteJWKSet: () => key.lookup,
}));
import { verifyWorkflow } from "@/lib/workflow-identity";

it("requires a fresh GitHub signature for the exact ContestX audience", async () => {
  const pair = await generateKeyPair("RS256");
  key.lookup.mockResolvedValue(pair.publicKey);
  const token = async (audience = "contestx-contributor-check", expires = "2m") =>
    "Bearer " + await new SignJWT({
      repository_id: "1433094818", repository: "itsjayeshk/ContestX",
      workflow_ref: "itsjayeshk/ContestX/.github/workflows/contributor-link.yml@refs/heads/main",
      ref: "refs/heads/main", event_name: "pull_request_target",
    }).setProtectedHeader({ alg: "RS256" }).setIssuedAt().setExpirationTime(expires)
      .setIssuer("https://token.actions.githubusercontent.com").setAudience(audience).sign(pair.privateKey);
  expect(await verifyWorkflow(null)).toBe(false);
  expect(await verifyWorkflow(await token())).toBe(true);
  expect(await verifyWorkflow(await token("other"))).toBe(false);
  expect(await verifyWorkflow(await token(undefined, "1m ago"))).toBe(false);
  key.lookup.mockResolvedValue((await generateKeyPair("RS256")).publicKey);
  expect(await verifyWorkflow(await token())).toBe(false);
});
