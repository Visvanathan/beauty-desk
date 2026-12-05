"use server";

import { redirect } from "next/navigation";
import { can, requireStaff } from "@/modules/team/access";
import { audit } from "@/modules/audit/log";
import { AI_PERMISSION, clientRedirects, findClient, issueCode } from "./oauth";

/** The client and redirect URI from the approval form, re-checked on the server. */
async function checked(formData: FormData) {
  const client = await findClient(String(formData.get("client_id") ?? ""));
  const redirectUri = String(formData.get("redirect_uri") ?? "");
  if (!client || !clientRedirects(client).includes(redirectUri)) throw new Error("Invalid connection request.");
  return { client, redirectUri, state: String(formData.get("state") ?? "") };
}

function back(redirectUri: string, params: Record<string, string>): never {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  redirect(url.toString());
}

export async function approveConnection(formData: FormData) {
  const me = await requireStaff();
  const { client, redirectUri, state } = await checked(formData);
  if (!can(me, AI_PERMISSION)) back(redirectUri, { error: "access_denied", state });

  const codeChallenge = String(formData.get("code_challenge") ?? "");
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(codeChallenge)) {
    back(redirectUri, { error: "invalid_request", error_description: "PKCE code_challenge is required.", state });
  }
  const code = await issueCode({ clientId: client.id, staffId: me.id, redirectUri, codeChallenge });
  await audit({ staffId: me.id, action: "ai.connected", entity: "staff", entityId: me.id, changes: { app: client.name } });
  back(redirectUri, { code, state });
}

export async function denyConnection(formData: FormData) {
  await requireStaff();
  const { redirectUri, state } = await checked(formData);
  back(redirectUri, { error: "access_denied", state });
}
