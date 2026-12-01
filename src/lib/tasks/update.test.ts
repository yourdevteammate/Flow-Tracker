import { describe, expect, it } from "bun:test";
import { mergeTaskInput, type TaskInput } from "./api";

const task: TaskInput = {
  title: "Original", description: "Keep this description", sectionId: "section-1",
  startDate: "2026-12-01", dueDate: "2026-12-04", estimatedMinutes: 120,
  status: "in_progress", priority: "high",
};

describe("partial task updates", () => {
  it("a title-only rename preserves all five metadata fields", () => {
    expect(mergeTaskInput(task, { title: "Renamed" })).toEqual({ ...task, title: "Renamed" });
  });
  for (const field of ["description", "sectionId", "startDate", "dueDate", "estimatedMinutes"] as const) {
    it(`explicit null clears ${field} without changing other fields`, () => {
      expect(mergeTaskInput(task, { [field]: null })).toEqual({ ...task, [field]: null });
    });
  }
  it("an empty description remains an explicit clearing request", () => {
    expect(mergeTaskInput(task, { description: "" }).description).toBe("");
  });
});