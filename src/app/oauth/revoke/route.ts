import { CORS, readParams, revokeToken } from "@/modules/ai/oauth";

/** RFC 7009: an AI app signs itself out. */
export async function POST(request: Request) {
  await revokeToken((await readParams(request)).token);
  return new Response(null, { status: 200, headers: CORS });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
