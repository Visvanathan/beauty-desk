"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { destroyAllSessions } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/tokens";
import { requireStaff } from "@/modules/team/access";
import { audit } from "@/modules/audit/log";

export type ClientPasswordState = { error?: string; saved?: boolean };

/** Staff set or reset a client's sign-in password from the client's page. */
export async function setClientPassword(_s: ClientPasswordState, fd: FormData): Promise<ClientPasswordState> {
  const me = await requireStaff("parlour.edit");
  if (me.role.ownRecordsOnly) return { error: "You can't change client passwords." };
  const password = String(fd.get("password") ?? "");
  if (password.length < 6 || password.length > 128) return { error: "Use a password between 6 and 128 characters." };
  const id = Number(fd.get("clientId"));
  const client = Number.isSafeInteger(id) && id > 0 ? await db.client.findUnique({ where: { id }, select: { id: true } }) : null;
  if (!client) return { error: "Client not found." };
  await db.client.update({ where: { id: client.id }, data: { passwordHash: await hashPassword(password) } });
  // a new password signs the client out everywhere
  await destroyAllSessions("CLIENT", client.id);
  await audit({ staffId: me.id, action: "client.password.reset", entity: "client", entityId: client.id });
  revalidatePath(`/admin/bookings/clients/${client.id}`);
  return { saved: true };
}
