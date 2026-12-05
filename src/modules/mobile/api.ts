import "server-only";
import * as z from "zod";
import { currentStaff } from "@/lib/auth/session";
import { bearer, withAppToken } from "@/lib/auth/app-token";
import { can, type StaffWithRole } from "@/modules/team/access";
import type { Permission } from "@/modules/team/permissions";
import type { FormState } from "@/modules/team/schemas";

/**
 * Staff app API (/api/app/*), adapted from the E-Commerce project. The app is paired from
 * Admin → Profile → Staff app and sends `Authorization: Bearer <token>`: a staff session with
 * method APP, so it shows in My devices and every role, branch and "own records" rule applies.
 * Writes go through the same Server Actions as the dashboard (see `act`).
 */

export type AppContext = { me: StaffWithRole; request: Request; url: URL };

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors?: Record<string, string[] | undefined>,
  ) {
    super(message);
  }
}

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Next's control-flow errors (redirect, forbidden, notFound) carry a digest. */
const digestOf = (e: unknown) => (typeof e === "object" && e && "digest" in e && typeof e.digest === "string" ? e.digest : "");
const redirectTarget = (e: unknown) => {
  const d = digestOf(e).split(";");
  return d[0] === "NEXT_REDIRECT" ? d.slice(2, -2).join(";") : null;
};

function errorResponse(e: unknown): Response {
  if (e instanceof ApiError) return json({ message: e.message, ...(e.errors && { errors: e.errors }) }, e.status);
  const [code, status] = digestOf(e).split(";");
  if (code === "NEXT_HTTP_ERROR_FALLBACK") {
    const n = Number(status);
    return json({ message: n === 403 ? "Your role doesn't allow this." : n === 401 ? "Sign in again." : "Not found." }, n || 404);
  }
  if (redirectTarget(e)?.startsWith("/admin/login")) return json({ message: "Sign in again." }, 401);
  throw e;
}

/**
 * Wrap an /api/app handler: the bearer token stands in for the staff cookie while it runs,
 * then the permission check (any one of a list), and JSON errors (401, 403, 404, 422 with field errors).
 */
export function appRoute<P = Record<string, string>>(permission: Permission | Permission[] | null, handler: (ctx: AppContext, params: P) => Promise<unknown>) {
  return async (request: Request, route?: { params: Promise<P> }) => {
    const token = bearer(request);
    if (!token) return json({ message: "Sign in again." }, 401);
    return withAppToken(token, async () => {
      try {
        const me = await currentStaff();
        if (!me) return json({ message: "Sign in again." }, 401);
        const needed = permission === null ? [] : Array.isArray(permission) ? permission : [permission];
        if (needed.length && !needed.some((p) => can(me, p))) return json({ message: "Your role doesn't allow this." }, 403);
        const out = await handler({ me, request, url: new URL(request.url) }, (route ? await route.params : {}) as P);
        return out instanceof Response ? out : json(out);
      } catch (e) {
        return errorResponse(e);
      }
    });
  };
}

/** The JSON (or form) body as an object; 422 when it isn't valid JSON. */
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) {
      const raw = await request.json();
      return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    }
    if (type.includes("form")) return Object.fromEntries(await request.formData());
  } catch {
    throw new ApiError(422, "The request body is not valid JSON.");
  }
  return {};
}

/** Parse the body against a schema; 422 with field errors when it doesn't fit. */
export async function body<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await readBody(request));
  if (!parsed.success) {
    const errors = z.flattenError(parsed.error).fieldErrors as Record<string, string[] | undefined>;
    throw new ApiError(422, Object.values(errors).flat()[0] ?? "Check the details.", errors);
  }
  return parsed.data;
}

/** A JSON object as the FormData a Server Action expects (arrays become repeated fields; null is left out). */
export function formOf(values: Record<string, unknown>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) {
    if (v === null || v === undefined) continue;
    for (const item of Array.isArray(v) ? v : [v]) fd.append(k, typeof item === "object" ? JSON.stringify(item) : String(item));
  }
  return fd;
}

/**
 * Run a dashboard Server Action and turn its FormState into JSON: `{ ok, message }`, or 422 with
 * `message` and field `errors`. An action that redirects on success reports where it went.
 */
export async function act(run: () => Promise<FormState | void>): Promise<{ ok: true; message: string; redirect?: string }> {
  let r: FormState | void;
  try {
    r = await run();
  } catch (e) {
    const to = redirectTarget(e);
    if (to && !to.startsWith("/admin/login")) return { ok: true, message: "Saved.", redirect: to };
    throw e;
  }
  if (r?.error) throw new ApiError(422, r.error);
  if (r?.errors) throw new ApiError(422, Object.values(r.errors).flat()[0] ?? "Check the details.", r.errors);
  return { ok: true, message: r?.ok ?? "Saved." };
}

export const intParam = (v: string) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw new ApiError(404, "Not found.");
  return n;
};

/** Pagination from ?page= (1-based). */
export function paging(url: URL, perPage: number) {
  const page = Math.max(1, Math.min(10_000, Number(url.searchParams.get("page")) || 1));
  return { page, skip: (page - 1) * perPage, take: perPage };
}

export const meta = (page: number, perPage: number, total: number) => ({ page, last_page: Math.max(1, Math.ceil(total / perPage)), total });
