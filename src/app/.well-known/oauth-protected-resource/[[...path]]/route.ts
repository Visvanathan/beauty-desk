import { CORS, json, protectedResourceMetadata, publicOrigin } from "@/modules/ai/oauth";

/** RFC 9728: tells Claude / ChatGPT where to sign in for /mcp/academy. Also served at …/mcp/academy. */
export function GET(request: Request) {
  return json(protectedResourceMetadata(publicOrigin(request.headers)));
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
