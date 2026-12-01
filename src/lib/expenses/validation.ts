import { fromISODate, toISODate } from "@/lib/time/api";

export function validateExpenseForm(input: { name: string; amount: string; date: string; categoryId: string; memberId: string; percents: number[] }, available: { categoryIds: string[]; memberIds: string[] }) {
  const errors: Partial<Record<"name" | "amount" | "date" | "categoryId" | "memberId" | "splits", string>> = {};
  if (!input.name.trim()) errors.name = "Expense name is required";
  const amount = Number(input.amount);
  if (!input.amount.trim() || !Number.isFinite(amount) || amount <= 0) errors.amount = "Enter an amount greater than zero";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || toISODate(fromISODate(input.date)) !== input.date) errors.date = "Choose a valid date";
  if (!available.categoryIds.includes(input.categoryId)) errors.categoryId = "Choose a category";
  if (!available.memberIds.includes(input.memberId)) errors.memberId = "Choose who paid the expense";
  const total = input.percents.reduce((sum, value) => sum + value, 0);
  if (!input.percents.length || input.percents.some((value) => !Number.isFinite(value) || value < 0 || value > 100)) errors.splits = "Each split must be between 0% and 100%";
  else if (Math.abs(total - 100) > 0.01) errors.splits = `Splits total ${Number(total.toFixed(2))}% — must equal 100%`;
  return errors;
}
