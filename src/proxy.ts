import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic check only: send visitors without an staff cookie to the login page.
 * The real check (valid session, active staff member, permission) happens in requireStaff().
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/admin/login" || request.cookies.has("bd_staff")) return NextResponse.next();

  const url = new URL("/admin/login", request.url);
  url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
