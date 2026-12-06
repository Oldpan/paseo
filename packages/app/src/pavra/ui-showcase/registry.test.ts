import { describe, expect, it } from "vitest";
import { RECENT_UI_CHANGE_MODULES, SHOWCASE_GROUPS, SHOWCASE_MODULES } from "./registry";

describe("UI showcase registry", () => {
  it("contains unique functional module ids and titles without duplicates", () => {
    const ids = SHOWCASE_MODULES.map((m) => m.id);
    const titles = SHOWCASE_MODULES.map((m) => m.title);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("maps every module to a declared group and covers every group", () => {
    const groupIds = new Set(SHOWCASE_GROUPS.map((g) => g.id));
    const usedGroups = new Set<string>();
    for (const mod of SHOWCASE_MODULES) {
      expect(groupIds.has(mod.group)).toBe(true);
      usedGroups.add(mod.group);
    }
    expect(usedGroups.size).toBe(SHOWCASE_GROUPS.length);
  });

  it("tracks recent UI changes with non-empty summaries and file lists", () => {
    expect(RECENT_UI_CHANGE_MODULES.length).toBeGreaterThanOrEqual(3);
    for (const mod of RECENT_UI_CHANGE_MODULES) {
      expect(mod.recentChange?.summary.trim().length).toBeGreaterThan(0);
      expect(mod.recentChange?.files.length).toBeGreaterThan(0);
    }
  });
});
