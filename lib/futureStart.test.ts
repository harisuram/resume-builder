import { futureStartWarning } from "./validation";

describe("futureStartWarning", () => {
  const TODAY = new Date(2026, 11, 23); // 23 Dec 2026

  it("warns for a start month after the current one", () => {
    expect(futureStartWarning("2027-01", TODAY)).toMatch(/in the future/);
    expect(futureStartWarning("2030", TODAY)).toMatch(/in the future/);
  });

  it("doesn't warn for this month, the past, or nothing", () => {
    for (const value of ["2026-12", "2026-01", "2026", "2019-05", "", "Spring"]) {
      expect(futureStartWarning(value, TODAY)).toBeUndefined();
    }
  });
});
