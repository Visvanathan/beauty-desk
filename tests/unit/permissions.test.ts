import { describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, DEFAULT_ROLES, isPermission, permissionsForSection } from "@/modules/team/permissions";
import { deviceLabel } from "@/lib/auth/session";

describe("permissions", () => {
  it("every built-in role only uses real permissions", () => {
    for (const [name, role] of Object.entries(DEFAULT_ROLES)) {
      for (const p of role.permissions) expect(isPermission(p), `${name}: ${p}`).toBe(true);
    }
  });

  it("every role that can edit or delete a section can also view it", () => {
    for (const [name, role] of Object.entries(DEFAULT_ROLES)) {
      for (const p of role.permissions) {
        const view = `${p.split(".")[0]}.view`;
        if (!p.endsWith(".view") && isPermission(view)) expect(role.permissions, `${name}: ${p}`).toContain(view);
      }
    }
  });

  it("lists each section's abilities", () => {
    expect(permissionsForSection("fees")).toEqual(["fees.view", "fees.edit", "fees.delete"]);
    expect(ALL_PERMISSIONS).toContain("parlour.edit");
    expect(isPermission("orders.view")).toBe(false);
  });
});

describe("device labels", () => {
  it("names common browsers and systems", () => {
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36")).toBe("Chrome on Windows");
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")).toBe("Safari on iPhone");
    expect(deviceLabel(null)).toBe("Browser");
  });
});
