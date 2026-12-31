import { buildMrn, generateMrn, toDateOnly } from "./patient-mrn";

describe("patient medical record number", () => {
  it("keeps the old Convex format with five digits", () => {
    expect(buildMrn(2026, 137)).toBe("GMT-2026-00137");
  });

  it("uses the year of the registration date", () => {
    expect(generateMrn(new Date("2031-03-04T10:00:00Z"), () => 54321)).toBe("GMT-2031-54321");
  });

  it("always produces a five digit block inside the 10000-99999 range", () => {
    const mrn = generateMrn(new Date("2026-12-26T00:00:00Z"));
    expect(mrn).toMatch(/^GMT-2026-\d{5}$/);
    const block = Number(mrn.slice(-5));
    expect(block).toBeGreaterThanOrEqual(10000);
    expect(block).toBeLessThanOrEqual(99999);
  });

  it("writes a date column as a date-only string", () => {
    expect(toDateOnly(new Date("1990-05-17T00:00:00Z"))).toBe("1990-05-17");
  });
});
