import { CORS, authorizationServerMetadata, json, publicOrigin } from "@/modules/ai/oauth";

/** RFC 8414: the academy's OAuth endpoints for the AI assistant. */
export function GET(request: Request) {
  return json(authorizationServerMetadata(publicOrigin(request.headers)));
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
