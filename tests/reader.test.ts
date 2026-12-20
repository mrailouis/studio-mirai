import { describe, expect, it } from "vitest";
import { newPage, layout, panelAt, bbox } from "../packages/core/layout.ts";
describe("reader pins", () => {
  it("finds the panel under a point, in reading order", () => {
    const pg = newPage(
      "tier-3",
      "jp-b4-commercial",
      "",
      "00000000-0000-4000-8000-000000000000",
      "",
    );
    const L = layout(pg, "rtl", []);
    L.panels.forEach((p, i) => {
      const b = bbox(p.poly);
      const x = (b.x + b.w / 2) / L.geometry.sheet.w,
        y = (b.y + b.h / 2) / L.geometry.sheet.h;
      expect(panelAt(pg, "rtl", [], x, y)).toBe(i + 1);
    });
    // the margin outside the frame is no panel
    expect(panelAt(pg, "rtl", [], 0.01, 0.01)).toBeNull();
  });
});
