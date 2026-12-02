import { vi } from "vitest";

/**
 * Stand-in for the Prisma client in unit tests. Each test sets only the calls it needs:
 *   db.staff.findUnique.mockResolvedValue({...})
 * Any call a test didn't set up returns undefined.
 */
const model = () => ({
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(async (): Promise<unknown[]> => []),
  count: vi.fn(async () => 0),
  groupBy: vi.fn(async (): Promise<unknown[]> => []),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
});

export const db = {
  staff: model(),
  role: model(),
  branch: model(),
  session: model(),
  setting: model(),
  counter: model(),
  auditLog: model(),
};
