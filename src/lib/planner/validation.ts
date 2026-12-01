import { fromISODate, toISODate } from "@/lib/time/api";

export function validatePlannerAssignment(start: string, end: string, hours: string | number) {
  const validDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = fromISODate(value);
    return Number.isFinite(date.getTime()) && toISODate(date) === value;
  };
  const startError = validDate(start) ? null : "Choose a valid start date.";
  const endError = !validDate(end) ? "Choose a valid end date."
    : !startError && end < start ? "End date must be on or after start date." : null;
  const value = Number(hours);
  const hoursError = !Number.isFinite(value) || value <= 0 || value > 24
    ? "Hours per day must be a number greater than 0 and at most 24." : null;
  return { startError, endError, hoursError, valid: !startError && !endError && !hoursError };
}