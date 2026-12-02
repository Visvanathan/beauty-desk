import "server-only";
import { db } from "@/lib/db";
import { requestIp } from "@/lib/auth/session";

/**
 * Write one audit log row (docs/ARCHITECTURE.md § Audit log). Never throws: a logging
 * problem must not break the action it records.
 */
export async function audit(entry: {
  action: string;
  staffId?: number | null;
  studentId?: number | null;
  clientId?: number | null;
  entity?: string;
  entityId?: number | null;
  changes?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        actorKind: entry.staffId ? "STAFF" : entry.studentId ? "STUDENT" : entry.clientId ? "CLIENT" : "SYSTEM",
        staffId: entry.staffId ?? null,
        studentId: entry.studentId ?? null,
        clientId: entry.clientId ?? null,
        action: entry.action,
        entity: entry.entity ?? null,
        entityId: entry.entityId ?? null,
        changes: (entry.changes ?? undefined) as never,
        ip: await requestIp().catch(() => null),
      },
    });
  } catch (e) {
    console.error("[audit] could not write", entry.action, e);
  }
}

/** Only the fields that changed, as { field: [before, after] }. */
export function diff<T extends Record<string, unknown>>(before: T, after: Partial<T>): Record<string, [unknown, unknown]> {
  const out: Record<string, [unknown, unknown]> = {};
  for (const [k, v] of Object.entries(after)) {
    if (k === "passwordHash") continue;
    if (JSON.stringify(before[k]) !== JSON.stringify(v)) out[k] = [before[k], v];
  }
  return out;
}
