import "server-only";
import { headers } from "next/headers";
import QRCode from "qrcode";

/** The site's address: APP_URL, or the host this request came in on. */
export async function siteUrl(): Promise<string> {
  const fromEnv = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (fromEnv) return fromEnv;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function posterUrl(slug: string): Promise<string> {
  return `${await siteUrl()}/e/${slug}`;
}

/** The poster's QR as an SVG string. High error correction, so it still scans when printed small or a bit smudged. */
export function qrSvg(text: string): Promise<string> {
  return QRCode.toString(text, { type: "svg", errorCorrectionLevel: "H", margin: 1, color: { dark: "#111111", light: "#ffffff" } });
}
