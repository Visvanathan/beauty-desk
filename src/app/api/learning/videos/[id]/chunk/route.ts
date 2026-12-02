import { currentStaff } from "@/lib/auth/session";
import { can } from "@/modules/team/access";
import { appendChunk } from "@/modules/video/service";
import { CHUNK_BYTES, VideoError } from "@/modules/video/provider";

/**
 * Local video upload, one chunk at a time (POST ?offset=N with the raw bytes). Small chunks pass
 * any proxy's body limit and let the admin's browser resume after a dropped connection.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/learning/videos/[id]/chunk">) {
  const staff = await currentStaff();
  if (!staff || !can(staff, "learning.edit")) return Response.json({ error: "Not allowed" }, { status: 403 });
  const id = Number((await ctx.params).id);
  const offset = Number(new URL(req.url).searchParams.get("offset"));
  if (!Number.isInteger(id) || !Number.isInteger(offset) || offset < 0) return Response.json({ error: "Bad request" }, { status: 400 });
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length || bytes.length > CHUNK_BYTES) return Response.json({ error: "Bad chunk size" }, { status: 400 });
  try {
    return Response.json(await appendChunk(id, offset, bytes));
  } catch (e) {
    if (e instanceof VideoError) return Response.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
