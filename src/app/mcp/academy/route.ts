import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { rateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/modules/settings/service";
import { CORS, json, publicOrigin, staffForBearer } from "@/modules/ai/oauth";
import { academyServer } from "@/modules/ai/academy-server";

/**
 * AI assistant (Model Context Protocol): https://<site>/mcp/academy
 * Paste the link into Claude or ChatGPT → sign in at /admin/login → Approve.
 * Only active staff whose role has "AI assistant" (Team → Roles) can approve and use it.
 * Stateless: every request builds a fresh server for the staff member behind the bearer token.
 */
async function handle(request: Request): Promise<Response> {
  const auth = await staffForBearer(request.headers.get("authorization"));

  if (auth.status === "missing" || auth.status === "invalid") {
    const metadata = `${publicOrigin(request.headers)}/.well-known/oauth-protected-resource/mcp/academy`;
    const error = auth.status === "invalid" ? ', error="invalid_token", error_description="Sign in again"' : "";
    return json({ error: "unauthorized", error_description: "Sign in to use the academy's AI assistant." }, 401, {
      "WWW-Authenticate": `Bearer resource_metadata="${metadata}"${error}`,
    });
  }
  if (auth.status === "forbidden") return json({ error: "forbidden", error_description: "Not allowed." }, 403);

  const limit = await rateLimit(`mcp:${auth.staff.id}`, 60, 60);
  if (!limit.ok) return json({ error: "too_many_requests" }, 429, { "Retry-After": String(limit.retryAfter) });

  const server = academyServer(auth.staff, await getSettings());
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const response = await transport.handleRequest(request);
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(response.body, { status: response.status, headers });
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
