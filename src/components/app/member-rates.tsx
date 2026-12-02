import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/app/common";
import { addMemberRate, deleteMemberRate, fetchMemberRates, type MemberRate } from "@/lib/costs/api";

/** Owner-only monthly rate history. The database rejects everyone else. */
export function MemberRatesSection({
  organizationId,
  membershipId,
  defaultCurrency,
}: {
  organizationId: string;
  membershipId: string;
  defaultCurrency: string;
}) {
  const qc = useQueryClient();
  const [rate, setRate] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency);
  const [toDelete, setToDelete] = useState<MemberRate | null>(null);
  const key = ["member-rates", membershipId];
  const q = useQuery({ queryKey: key, queryFn: () => fetchMemberRates(membershipId) });
  const done = () => {
    void qc.invalidateQueries({ queryKey: key });
    void qc.invalidateQueries({ queryKey: ["project-costs"] });
  };
  const add = useMutation({
    mutationFn: () =>
      addMemberRate({
        organizationId,
        membershipId,
        monthlyRate: Number(rate),
        currency,
        effectiveFrom: `${from}-01`,
        effectiveTo: to ? `${to}-01` : null,
      }),
    onSuccess: () => {
      toast.success("Monthly rate added");
      setRate("");
      setFrom("");
      setTo("");
      done();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteMemberRate(id),
    onSuccess: () => {
      toast.success("Rate deleted");
      setToDelete(null);
      done();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const valid = Number(rate) > 0 && /^\d{4}-\d{2}$/.test(from) && (!to || to >= from) && /^[A-Za-z]{3}$/.test(currency);

  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <div>
        <div className="text-[13px] font-medium">Monthly rate</div>
        <p className="text-[11px] text-muted-foreground">Visible only to owners. Used to allocate monthly project costs.</p>
      </div>
      {q.isLoading ? (
        <p className="text-[12px] text-muted-foreground">Loading…</p>
      ) : (q.data ?? []).length === 0 ? (
        <p className="text-[12px] text-muted-foreground">No rate set — this person adds no labor cost.</p>
      ) : (
        <ul className="divide-y divide-border text-[12px]">
          {(q.data ?? []).map((r) => (
            <li key={r.id} className="flex items-center gap-2 py-1">
              <span className="num min-w-0 flex-1">
                {r.monthlyRate.toFixed(2)} {r.currency}/mo · {r.effectiveFrom.slice(0, 7)} → {r.effectiveTo ? r.effectiveTo.slice(0, 7) : "ongoing"}
              </span>
              <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Delete rate" onClick={() => setToDelete(r)}>
                <Trash2 className="h-3 w-3" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label htmlFor="rate-amount" className="text-[11px] text-muted-foreground">Monthly rate</Label>
          <Input id="rate-amount" type="number" min="0" step="0.01" className="h-8" value={rate} onChange={(e) => setRate(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="rate-currency" className="text-[11px] text-muted-foreground">Currency</Label>
          <Input id="rate-currency" maxLength={3} className="h-8 uppercase" value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="rate-from" className="text-[11px] text-muted-foreground">Effective from</Label>
          <Input id="rate-from" type="month" className="h-8" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="rate-to" className="text-[11px] text-muted-foreground">Until (optional)</Label>
          <Input id="rate-to" type="month" className="h-8" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">To change a rate, give the current one an end month, then add the new rate from the next month.</p>
      <Button size="sm" className="h-8" disabled={!valid || add.isPending} onClick={() => add.mutate()}>
        Add rate
      </Button>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => { if (!o) setToDelete(null); }}
        title="Delete this rate?"
        description="Months it covered will no longer include this person's labor cost."
        confirmLabel="Delete"
        destructive
        pending={del.isPending}
        onConfirm={() => { if (toDelete) del.mutate(toDelete.id); }}
      />
    </div>
  );
}
