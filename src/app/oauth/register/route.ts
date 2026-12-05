import { rateLimit } from "@/lib/rate-limit";
import { CORS, clientIp, json, oauthError, registerClient } from "@/modules/ai/oauth";

/** RFC 7591 dynamic client registration: Claude / ChatGPT register themselves before sign-in. */
export async function POST(request: Request) {
  const limit = await rateLimit(`oauth:${clientIp(request)}`, 20, 60);
  if (!limit.ok) return oauthError("slow_down", "Too many requests. Try again in a minute.", 429);

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return oauthError("invalid_client_metadata", "Send the client metadata as JSON.");

  const registered = await registerClient(body);
  if ("error" in registered) return oauthError(registered.error, registered.description);

  const { client } = registered;
  return json(
    {
      client_id: client.id,
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
      client_name: client.name,
      redirect_uris: client.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    201,
  );
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
