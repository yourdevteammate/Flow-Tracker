import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Mail, RefreshCw, Send, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, Panel, StatusBadge } from "@/components/app/common";
import { canReviewClientRequirements } from "@/lib/client-requirements/api";
import { fetchStatusEmails, fetchStatusEmailSettings, type StatusEmailRow } from "@/lib/status-emails/api";
import {
  CADENCE_LABEL, normalizeRecipients, normalizeWeekdays, STATUS_EMAIL_CADENCES, WEEKDAY_LABEL, type StatusEmailCadence,
} from "@/lib/status-emails/logic";
import {
  discardStatusEmail, generateStatusEmail, saveStatusEmailDraft, saveStatusEmailSettings, sendStatusEmailNow,
} from "@/lib/status-emails/status-emails.functions";

const fmt = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");
const TRIGGER_LABEL: Record<string, string> = { manual: "On demand", daily_ai: "Daily AI check", schedule: "Scheduled" };

export function ClientUpdatesTab({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const review = useQuery({ queryKey: ["client-req-review", projectId], queryFn: () => canReviewClientRequirements(projectId) });
  const list = useQuery({ queryKey: ["status-emails", projectId], queryFn: () => fetchStatusEmails(projectId), enabled: review.data === true });
  const generate = useServerFn(generateStatusEmail);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["status-emails", projectId] });
    void qc.invalidateQueries({ queryKey: ["status-draft-count", projectId] });
    void qc.invalidateQueries({ queryKey: ["my-status-drafts"] });
  };
  const gen = useMutation({
    mutationFn: () => generate({ data: { projectId } }),
    onSuccess: () => { toast.success("Draft ready for review"); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (review.isLoading) return null;
  if (!review.data) {
    return <Panel><EmptyState title="Only the project owner or workspace owner can see client updates" /></Panel>;
  }
  const rows = list.data ?? [];
  const drafts = rows.filter((r) => r.status === "draft");
  const history = rows.filter((r) => r.status !== "draft");

  return (
    <div className="space-y-4">
      <Panel
        title="Client status emails"
        actions={
          <Button size="sm" onClick={() => gen.mutate()} disabled={gen.isPending}>
            {gen.isPending ? <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
            {gen.isPending ? "Writing…" : "Generate email"}
          </Button>
        }
      >
        <p className="text-xs text-muted-foreground">
          Every day the AI checks for finished work worth sharing and drafts an email when there is. Drafts summarize finished tasks and posted updates since the last email you sent, in plain language for the client.
          Nothing is sent until you press Send.
        </p>
        <CadenceSettings projectId={projectId} />
      </Panel>

      {drafts.length === 0 ? (
        <Panel><EmptyState icon={<Mail className="h-5 w-5" />} title="No drafts waiting" description="Press Generate email to write one now." /></Panel>
      ) : (
        drafts.map((d) => <DraftEditor key={d.id} draft={d} onChanged={refresh} />)
      )}

      {history.length ? (
        <Panel title="History" bodyClassName="p-0">
          <ul className="divide-y divide-border">
            {history.map((h) => (
              <li key={h.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 px-4 py-2.5 text-[13px]">
                <div className="min-w-0">
                  <div className="truncate font-medium">{h.subject || "(no subject)"}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {h.status === "sent" ? `Sent ${fmt(h.sentAt)} to ${h.recipients.join(", ")}` : `Discarded · created ${fmt(h.createdAt)}`}
                  </div>
                </div>
                <StatusBadge tone={h.status === "sent" ? "success" : "neutral"}>{h.status === "sent" ? "Sent" : "Discarded"}</StatusBadge>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}

function CadenceSettings({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["status-email-settings", projectId], queryFn: () => fetchStatusEmailSettings(projectId) });
  const [cadence, setCadence] = useState<StatusEmailCadence>("daily_ai");
  const [days, setDays] = useState<number[]>([1]);
  useEffect(() => { if (q.data) { setCadence(q.data.cadence); setDays(q.data.weekdays); } }, [q.data]);
  const save = useServerFn(saveStatusEmailSettings);
  const m = useMutation({
    mutationFn: () => save({ data: { projectId, cadence, weekdays: days } }),
    onSuccess: () => { toast.success("Schedule saved"); void qc.invalidateQueries({ queryKey: ["status-email-settings", projectId] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const needsDays = cadence === "weekly" || cadence === "twice_weekly";
  const check = normalizeWeekdays(cadence, days);
  const changed = q.data && (q.data.cadence !== cadence || (needsDays && q.data.weekdays.join() !== check.days.join()));
  const toggle = (d: number) => {
    if (cadence === "weekly") setDays([d]);
    else setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));
  };
  return (
    <div className="mt-3 flex flex-wrap items-end gap-3">
      <div className="space-y-1">
        <Label className="text-xs">Draft automatically</Label>
        <Select value={cadence} onValueChange={(v) => setCadence(v as StatusEmailCadence)}>
          <SelectTrigger className="h-8 w-56"><SelectValue /></SelectTrigger>
          <SelectContent>
            {STATUS_EMAIL_CADENCES.map((c) => <SelectItem key={c} value={c}>{CADENCE_LABEL[c]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {needsDays ? (
        <div className="space-y-1">
          <Label className="text-xs">{cadence === "weekly" ? "Day" : "Two days"}</Label>
          <div className="flex gap-1">
            {WEEKDAY_LABEL.map((l, i) => (
              <Button key={l} type="button" size="sm" variant={days.includes(i) ? "default" : "outline"} className="h-8 px-2 text-xs" onClick={() => toggle(i)}>{l}</Button>
            ))}
          </div>
        </div>
      ) : null}
      <Button size="sm" variant="outline" disabled={!changed || Boolean(check.error) || m.isPending} onClick={() => m.mutate()}>Save schedule</Button>
      {needsDays && check.error ? <span className="text-xs text-muted-foreground">{check.error}</span> : null}
    </div>
  );
}

function DraftEditor({ draft, onChanged }: { draft: StatusEmailRow; onChanged: () => void }) {
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [to, setTo] = useState(draft.recipients.join(", "));
  const [needsGmail, setNeedsGmail] = useState<null | "connect" | "reconnect">(null);
  useEffect(() => { setSubject(draft.subject); setBody(draft.body); setTo(draft.recipients.join(", ")); }, [draft.id, draft.subject, draft.body, draft.recipients]);
  const saveFn = useServerFn(saveStatusEmailDraft);
  const sendFn = useServerFn(sendStatusEmailNow);
  const discardFn = useServerFn(discardStatusEmail);
  const recipients = normalizeRecipients(to.split(/[,;\s]+/));
  const dirty = subject !== draft.subject || body !== draft.body || recipients.emails.join() !== draft.recipients.join();
  const valid = !recipients.error && subject.trim() && body.trim();
  const persist = () => saveFn({ data: { id: draft.id, subject, body, recipients: recipients.emails } });

  const save = useMutation({ mutationFn: persist, onSuccess: () => { toast.success("Draft saved"); onChanged(); }, onError: (e: Error) => toast.error(e.message) });
  const send = useMutation({
    mutationFn: async () => { if (dirty) await persist(); return sendFn({ data: { id: draft.id } }); },
    onSuccess: (r) => {
      if (r.status === "sent") { toast.success("Email sent"); onChanged(); return; }
      setNeedsGmail(r.status === "not_connected" ? "connect" : "reconnect");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const discard = useMutation({ mutationFn: () => discardFn({ data: { id: draft.id } }), onSuccess: () => { toast.success("Draft discarded"); onChanged(); }, onError: (e: Error) => toast.error(e.message) });
  const busy = save.isPending || send.isPending || discard.isPending;

  return (
    <Panel
      title={<span className="flex items-center gap-2">Draft <StatusBadge tone="primary">{TRIGGER_LABEL[draft.trigger] ?? draft.trigger}</StatusBadge></span>}
      actions={<span className="text-xs text-muted-foreground">Covers {fmt(draft.periodStart)} – {fmt(draft.periodEnd)} · {draft.taskCount} finished task{draft.taskCount === 1 ? "" : "s"}, {draft.updateCount} update{draft.updateCount === 1 ? "" : "s"}</span>}
    >
      <div className="space-y-3">
        {draft.reason ? <p className="rounded-md bg-muted/40 px-3 py-2 text-xs"><span className="font-medium">Why now:</span> {draft.reason}</p> : null}
        <div className="space-y-1">
          <Label htmlFor={`to-${draft.id}`} className="text-xs">To</Label>
          <Input id={`to-${draft.id}`} value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@company.com" />
          {to.trim() && recipients.error ? <p className="text-xs text-destructive">{recipients.error}</p> : null}
          {!to.trim() ? <p className="text-xs text-muted-foreground">Add the client's email, or set client emails in the Client Requirements tab.</p> : null}
        </div>
        <div className="space-y-1">
          <Label htmlFor={`subj-${draft.id}`} className="text-xs">Subject</Label>
          <Input id={`subj-${draft.id}`} value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`body-${draft.id}`} className="text-xs">Message</Label>
          <Textarea id={`body-${draft.id}`} value={body} onChange={(e) => setBody(e.target.value)} rows={12} />
        </div>
        {needsGmail ? (
          <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
            {needsGmail === "connect" ? "Connect your Gmail to send this email." : "Your Gmail access needs to be renewed."}{" "}
            <Link to="/settings" className="font-medium underline">Open Settings → Connected email</Link>
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => discard.mutate()}><Trash2 className="mr-1.5 h-3.5 w-3.5" />Discard</Button>
          <Button size="sm" variant="outline" disabled={busy || !dirty || !valid} onClick={() => save.mutate()}>Save draft</Button>
          <Button size="sm" disabled={busy || !valid} onClick={() => send.mutate()}><Send className="mr-1.5 h-3.5 w-3.5" />{send.isPending ? "Sending…" : "Send"}</Button>
        </div>
      </div>
    </Panel>
  );
}
