import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

const issuer = "https://token.actions.githubusercontent.com";
const keys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks"));

export function trustedWorkflow(claims: JWTPayload) {
  return claims.repository_id === "1433094818" &&
    claims.repository === "itsjayeshk/ContestX" &&
    claims.workflow_ref === "itsjayeshk/ContestX/.github/workflows/contributor-link.yml@refs/heads/main" &&
    claims.ref === "refs/heads/main" &&
    (claims.event_name === "pull_request_target" || claims.event_name === "issue_comment");
}

export async function verifyWorkflow(header: string | null) {
  if (!header?.startsWith("Bearer ") || header.length > 16000) return false;
  try {
    const { payload } = await jwtVerify(header.slice(7), keys, {
      issuer, audience: "contestx-contributor-check", algorithms: ["RS256"],
      requiredClaims: ["exp", "iat"], maxTokenAge: "5m", clockTolerance: 5,
    });
    return trustedWorkflow(payload);
  } catch {
    return false;
  }
}
