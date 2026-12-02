import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog, EmptyState, Panel } from "@/components/app/common";
import { useOrganization } from "@/lib/auth/organization-context";
import { fetchExpenseCategories } from "@/lib/expenses/api";
import { deleteTechCost, fetchTechCosts, saveTechCost, type TechCost } from "@/lib/costs/api";

/** Per-project tech costs (stored as project expenses counted as cost). Owner/Manager only. */
export function ProjectTechCosts({
  projectId,
  organizationId,
  workspaceId,
}: {
  projectId: string;
  organizationId: string;
  workspaceId: string;
}) {
  const qc = useQueryClient();
  const { activeWorkspace } = useOrganization();
  const currency = (activeWorkspace as { currency?: string | null } | null)?.currency ?? "USD";
  const thisMonth = new Date();
  const defaultMonth = `${thisMonth.getFullYear()}-${String(thisMonth.getMonth() + 1).padStart(2, "0")}`;
  const empty = { month: defaultMonth, amount: "", categoryId: "", vendor: "", notes: "" };
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<TechCost | null>(null);

  const costsQ = useQuery({ queryKey: ["tech-costs", projectId], queryFn: () => fetchTechCosts(projectId) });
  const catsQ = useQuery({
    queryKey: ["expense-categories", organizationId, workspaceId],
    queryFn: () => fetchExpenseCategories({ organizationId, workspaceId }),
  });
  const cats = catsQ.data ?? [];
  const catName = new Map(cats.map((c) => [c.id, c.name]));
  const categoryId = form.categoryId || cats.find((c) => /tech/i.test(c.name))?.id || cats[0]?.id || "";
  const amount = Number(form.amount);
  const valid = /^\d{4}-\d{2}$/.test(form.month) && amount > 0 && Boolean(categoryId);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["tech-costs", projectId] });
    void qc.invalidateQueries({ queryKey: ["project-costs"] });
  };
  const save = useMutation({
    mutationFn: () =>
      saveTechCost(
        { organizationId, workspaceId, projectId },
        { month: `${form.month}-01`, amount, categoryId, vendor: form.vendor, notes: form.notes },
        editing ?? undefined,
      ),
    onSuccess: () => {
      toast.success(editing ? "Tech cost updated" : "Tech cost added");
      setForm(empty);
      setEditing(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteTechCost(id),
    onSuccess: () => {
      toast.success("Tech cost deleted");
      setToDelete(null);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <Panel title={editing ? "Edit tech cost" : "Add tech cost"}>
        {catsQ.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : cats.length === 0 ? (
          <EmptyState
            title="No expense categories yet"
            description="Create a category (for example “Tech”) on the Expenses page, then add tech costs here."
          />
        ) : (
          <form
            className="grid gap-3 md:grid-cols-6"
            onSubmit={(e) => {
              e.preventDefault();
              if (valid) save.mutate();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="tc-month" className="text-[11px] text-muted-foreground">Month</Label>
              <Input id="tc-month" type="month" className="h-8" value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tc-amount" className="text-[11px] text-muted-foreground">Amount ({currency})</Label>
              <Input id="tc-amount" type="number" min="0" step="0.01" className="h-8" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">Category</Label>
              <Select value={categoryId} onValueChange={(v) => setForm({ ...form, categoryId: v })}>
                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {cats.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tc-vendor" className="text-[11px] text-muted-foreground">Vendor (optional)</Label>
              <Input id="tc-vendor" className="h-8" maxLength={120} value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tc-notes" className="text-[11px] text-muted-foreground">Notes</Label>
              <Input id="tc-notes" className="h-8" maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
            <div className="flex items-end gap-2">
              <Button type="submit" size="sm" className="h-8" disabled={!valid || save.isPending}>
                {editing ? "Save" : "Add"}
              </Button>
              {editing ? (
                <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => { setEditing(null); setForm(empty); }}>
                  Cancel
                </Button>
              ) : null}
            </div>
          </form>
        )}
      </Panel>

      <Panel title="Tech costs" bodyClassName="p-0">
        {costsQ.isLoading ? (
          <div className="space-y-2 p-3">{[0, 1].map((i) => <Skeleton key={i} className="h-7 w-full" />)}</div>
        ) : costsQ.isError ? (
          <EmptyState title="Couldn't load tech costs" description="Refresh the page to try again." />
        ) : (costsQ.data ?? []).length === 0 ? (
          <EmptyState title="No tech costs yet" description="Hosting, licences and other monthly tech spend for this project show up here and in the Project costs report." />
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                <th className="data-cell text-left font-medium">Month</th>
                <th className="data-cell text-left font-medium">Category</th>
                <th className="data-cell text-left font-medium">Vendor</th>
                <th className="data-cell text-left font-medium">Notes</th>
                <th className="data-cell text-right font-medium">Amount</th>
                <th className="data-cell w-[80px]" />
              </tr>
            </thead>
            <tbody>
              {(costsQ.data ?? []).map((c) => (
                <tr key={c.id} className="border-b border-border last:border-0">
                  <td className="data-cell">{c.month.slice(0, 7)}</td>
                  <td className="data-cell">{catName.get(c.categoryId) ?? "—"}</td>
                  <td className="data-cell">{c.vendor ?? "—"}</td>
                  <td className="data-cell max-w-[240px] truncate text-muted-foreground">{c.notes || "—"}</td>
                  <td className="data-cell num text-right">{c.amount.toFixed(2)} {currency}</td>
                  <td className="data-cell text-right">
                    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Edit tech cost" disabled={c.invoiced}
                      onClick={() => { setEditing(c.id); setForm({ month: c.month.slice(0, 7), amount: String(c.amount), categoryId: c.categoryId, vendor: c.vendor ?? "", notes: c.notes }); }}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Delete tech cost" disabled={c.invoiced} onClick={() => setToDelete(c)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => { if (!o) setToDelete(null); }}
        title="Delete this tech cost?"
        description="It will be removed from this project's monthly costs."
        confirmLabel="Delete"
        destructive
        pending={remove.isPending}
        onConfirm={() => { if (toDelete) remove.mutate(toDelete.id); }}
      />
    </div>
  );
}
