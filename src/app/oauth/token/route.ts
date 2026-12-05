import { rateLimit } from "@/lib/rate-limit";
import { CORS, clientIp, exchangeCode, json, oauthError, readParams, refreshTokens } from "@/modules/ai/oauth";

/** Swap an approved code (with its PKCE verifier) or a refresh token for new tokens. */
export async function POST(request: Request) {
  const limit = await rateLimit(`oauth:${clientIp(request)}`, 20, 60);
  if (!limit.ok) return oauthError("slow_down", "Too many requests. Try again in a minute.", 429);

  const params = await readParams(request);
  const outcome =
    params.grant_type === "authorization_code"
      ? await exchangeCode(params)
      : params.grant_type === "refresh_token"
        ? await refreshTokens(params)
        : { error: "unsupported_grant_type", description: "Use authorization_code or refresh_token." };

  if ("error" in outcome) return oauthError(outcome.error, outcome.description);
  return json(outcome.tokens);
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
