import { describe, expect, it } from "vitest";
import { validateExpenseForm } from "./validation";
const valid = { name: "Team lunch", amount: "250", date: "2026-12-01", categoryId: "food", memberId: "payer-1", percents: [50, 50] };
const available = { categoryIds: ["food"], memberIds: ["payer-1"] };
describe("expense save validation", () => {
  it("accepts complete expenses split to 100%", () => { expect(validateExpenseForm(valid, available)).toEqual({}); });
  it("rejects 75% splits and accepts 100%", () => {
    expect(validateExpenseForm({ ...valid, percents: [25, 50] }, available).splits).toBe("Splits total 75% — must equal 100%");
    expect(validateExpenseForm({ ...valid, percents: [25, 75] }, available).splits).toBeUndefined();
  });
  it("rejects whitespace-only names", () => { expect(validateExpenseForm({ ...valid, name: "   " }, available).name).toBeDefined(); });
  it("requires a finite positive amount", () => {
    for (const amount of ["", " ", "0", "-1", "abc", "Infinity"]) expect(validateExpenseForm({ ...valid, amount }, available).amount).toBeDefined();
  });
  it("requires a real calendar date", () => {
    for (const date of ["", "2026-02-30", "2026-13-01", "not-a-date"]) expect(validateExpenseForm({ ...valid, date }, available).date).toBeDefined();
  });
  it("requires a payer from this workspace", () => {
    for (const memberId of ["", "none", "other-workspace-member"]) expect(validateExpenseForm({ ...valid, memberId }, available).memberId).toBeDefined();
  });
  it("requires a category from this workspace", () => { expect(validateExpenseForm({ ...valid, categoryId: "missing" }, available).categoryId).toBeDefined(); });
  it("rejects negative, over-100 and non-finite percentages", () => {
    for (const percents of [[-25, 125], [NaN, 100], [Infinity], []]) expect(validateExpenseForm({ ...valid, percents }, available).splits).toBeDefined();
  });
});
