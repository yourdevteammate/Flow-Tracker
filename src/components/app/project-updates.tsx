import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog, EmptyState, Panel, StatusBadge } from "@/components/app/common";
import { useIdentity } from "@/components/app/workspace";
import { TAG_LABEL, UPDATE_TAGS, type UpdateTag } from "@/lib/project-updates/payload";
import {
  countUnmatched, createApiKey, deleteProjectUpdate, editProjectUpdate, fetchApiKeys, fetchInboundFailures,
  fetchProjectUpdates, fetchRecentUpdates, postProjectUpdate, revokeApiKey, setMimasId, UPDATE_KEYS,
  useProjectUpdatesRealtime, type ProjectUpdate,
} from "@/lib/project-updates/api";

const TAG_TONE: Record<UpdateTag, "success" | "warning" | "danger"> = { on_track: "success", at_risk: "warning", blocked: "danger" };

export function UpdateTagBadge({ tag }: { tag: UpdateTag | null }) {
  if (!tag) return null;
  return <StatusBadge tone={TAG_TONE[tag]}>{TAG_LABEL[tag]}</StatusBadge>;
}

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

function TagSelect({ value, onChange }: { value: UpdateTag | null; onChange: (t: UpdateTag | null) => void }) {
  return (
    <Select value={value ?? "none"} onValueChange={(v) => onChange(v === "none" ? null : (v as UpdateTag))}>
      <SelectTrigger className="h-8 w-40" aria-label="Health tag"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="none">No tag</SelectItem>
        {UPDATE_TAGS.map((t) => <SelectItem key={t} value={t}>{TAG_LABEL[t]}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function useInvalidateUpdates() {
  const qc = useQueryClient();
  return () => { for (const k of UPDATE_KEYS) void qc.invalidateQueries({ queryKey: [k] }); };
}

export function ProjectUpdatesTimeline({ projectId, canPost }: { projectId: string; canPost: boolean }) {
  const identity = useIdentity();
  const isLead = identity.role === "owner" || identity.role === "manager";
  useProjectUpdatesRealtime({ projectId });
  const invalidate = useInvalidateUpdates();
  const q = useQuery({ queryKey: ["project-updates", projectId], queryFn: () => fetchProjectUpdates(projectId) });
  const [body, setBody] = useState("");
  const [tag, setTag] = useState<UpdateTag | null>(null);
  const [editing, setEditing] = useState<ProjectUpdate | null>(null);
  const [editBody, setEditBody] = useState("");
  const [editTag, setEditTag] = useState<UpdateTag | null>(null);
  const [toDelete, setToDelete] = useState<ProjectUpdate | null>(null);

  const post = useMutation({
    mutationFn: () => postProjectUpdate(projectId, body.trim(), tag),
    onSuccess: () => { setBody(""); setTag(null); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const edit = useMutation({
    mutationFn: () => editProjectUpdate(editing!.id, editBody.trim(), editTag),
    onSuccess: () => { setEditing(null); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteProjectUpdate(id),
    onSuccess: () => { setToDelete(null); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-3">
      {canPost && (
        <Panel title="Post an update">
          <div className="space-y-2">
            <Textarea aria-label="Update" placeholder="What's the latest on this project?" maxLength={10000} rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
            <div className="flex items-center gap-2">
              <TagSelect value={tag} onChange={setTag} />
              <Button size="sm" disabled={!body.trim() || post.isPending} onClick={() => post.mutate()}>Post update</Button>
            </div>
          </div>
        </Panel>
      )}
      <Panel title="Updates">
        {q.isLoading ? <Skeleton className="h-24 w-full" /> : q.error ? (
          <EmptyState title="Could not load updates" description={(q.error as Error).message} />
        ) : (q.data ?? []).length === 0 ? (
          <EmptyState title="No updates yet" description={canPost ? "Post the first update above. Updates from connected systems also appear here." : "Updates from the team and connected systems will appear here."} />
        ) : (
          <ol className="divide-y divide-border">
            {(q.data ?? []).map((u) => {
              const mine = u.source === "manual" && u.authorMembershipId === identity.membershipId;
              return (
                <li key={u.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                    <span className="font-medium text-foreground">{u.authorName}</span>
                    <span title={new Date(u.occurredAt).toLocaleString()}>{timeAgo(u.occurredAt)}</span>
                    {u.edited && <span>(edited)</span>}
                    {u.source === "external" && <StatusBadge tone="primary">External{u.sourceSystem ? ` · ${u.sourceSystem}` : ""}</StatusBadge>}
                    <UpdateTagBadge tag={u.tag} />
                    <span className="ml-auto flex gap-1">
                      {mine && <Button size="sm" variant="ghost" className="h-6 px-2" onClick={() => { setEditing(u); setEditBody(u.body); setEditTag(u.tag); }}>Edit</Button>}
                      {(mine || isLead) && <Button size="sm" variant="ghost" className="h-6 px-2" onClick={() => setToDelete(u)}>Delete</Button>}
                    </span>
                  </div>
                  {editing?.id === u.id ? (
                    <div className="mt-2 space-y-2">
                      <Textarea aria-label="Edit update" rows={3} maxLength={10000} value={editBody} onChange={(e) => setEditBody(e.target.value)} />
                      <div className="flex gap-2">
                        <TagSelect value={editTag} onChange={setEditTag} />
                        <Button size="sm" disabled={!editBody.trim() || edit.isPending} onClick={() => edit.mutate()}>Save</Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1 whitespace-pre-wrap text-sm">{u.body}</p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </Panel>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => { if (!o) setToDelete(null); }}
        title="Delete this update?"
        description="It will be removed from the project timeline for everyone."
        confirmLabel="Delete"
        destructive
        pending={del.isPending}
        onConfirm={() => { if (toDelete) del.mutate(toDelete.id); }}
      />
    </div>
  );
}

export function RecentUpdatesFeed() {
  const identity = useIdentity();
  const workspaceId = identity.workspaceId;
  const isLead = identity.role === "owner" || identity.role === "manager";
  useProjectUpdatesRealtime({ workspaceId });
  const q = useQuery({ queryKey: ["recent-updates", workspaceId], queryFn: () => fetchRecentUpdates(workspaceId!), enabled: Boolean(workspaceId) });
  const unmatched = useQuery({ queryKey: ["unmatched-count", workspaceId], queryFn: () => countUnmatched(workspaceId!), enabled: Boolean(workspaceId && isLead), refetchInterval: 60000 });
  return (
    <Panel
      title="Recent updates"
      actions={isLead && (unmatched.data ?? 0) > 0 ? (
        <Link to="/updates/unmatched" className="text-[12px] text-primary hover:underline">{unmatched.data} unmatched</Link>
      ) : null}
    >
      {q.isLoading ? <Skeleton className="h-20 w-full" /> : q.error ? (
        <EmptyState title="Could not load updates" description={(q.error as Error).message} />
      ) : (q.data ?? []).length === 0 ? (
        <EmptyState title="No project updates yet" description="Updates posted on projects, or sent from connected systems, show up here as they happen." />
      ) : (
        <ul className="divide-y divide-border">
          {(q.data ?? []).map((u) => (
            <li key={u.id} className="py-2">
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                <Link to="/projects/$id" params={{ id: u.projectId }} className="font-medium text-foreground hover:underline">{u.projectName}</Link>
                <span>{u.authorName}</span>
                <span>{timeAgo(u.occurredAt)}</span>
                {u.source === "external" && <StatusBadge tone="primary">External</StatusBadge>}
                <UpdateTagBadge tag={u.tag} />
              </div>
              <p className="mt-0.5 line-clamp-2 text-sm">{u.body}</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function MimasIdField({ entity, id, value, disabled }: { entity: "project" | "client"; id: string; value: string | null; disabled?: boolean }) {
  const [draft, setDraft] = useState(value ?? "");
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: () => setMimasId(entity, id, draft),
    onSuccess: () => { toast.success("Mimas ID saved"); void qc.invalidateQueries({ queryKey: [entity === "project" ? "project" : "clients"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const changed = draft.trim() !== (value ?? "");
  return (
    <div className="grid gap-1.5">
      <Label className="text-[12px]" htmlFor={`mimas-${id}`}>Mimas ID</Label>
      <div className="flex gap-2">
        <Input id={`mimas-${id}`} className="h-8" maxLength={100} placeholder="Optional — matches this record in Mimas" value={draft} disabled={disabled} onChange={(e) => setDraft(e.target.value)} />
        <Button size="sm" variant="secondary" className="h-8" disabled={disabled || !changed || save.isPending} onClick={() => save.mutate()}>Save</Button>
      </div>
    </div>
  );
}

export function InboundUpdatesSettings({ workspaceId }: { workspaceId: string }) {
  const qc = useQueryClient();
  const keys = useQuery({ queryKey: ["api-keys", workspaceId], queryFn: () => fetchApiKeys(workspaceId) });
  const failures = useQuery({ queryKey: ["inbound-failures", workspaceId], queryFn: () => fetchInboundFailures(workspaceId) });
  const [label, setLabel] = useState("");
  const [newKey, setNewKey] = useState<string | null>(null);
  const [toRevoke, setToRevoke] = useState<string | null>(null);
  const endpoint = typeof window === "undefined" ? "/api/public/project-updates" : `${window.location.origin}/api/public/project-updates`;
  const create = useMutation({
    mutationFn: () => createApiKey(workspaceId, label.trim()),
    onSuccess: (k) => { setNewKey(k); setLabel(""); void qc.invalidateQueries({ queryKey: ["api-keys", workspaceId] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => revokeApiKey(id),
    onSuccess: () => { setToRevoke(null); void qc.invalidateQueries({ queryKey: ["api-keys", workspaceId] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const copy = (t: string) => { void navigator.clipboard.writeText(t).then(() => toast.success("Copied")); };
  return (
    <Panel title="Inbound project updates">
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">Other systems (such as a team dashboard) can send project updates to this workspace. Send a POST request with the key as a Bearer token.</p>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-[12px]">{endpoint}</code>
          <Button size="sm" variant="ghost" aria-label="Copy endpoint URL" onClick={() => copy(endpoint)}><Copy className="h-3.5 w-3.5" /></Button>
        </div>
        {newKey && (
          <div className="space-y-1 rounded border border-primary/40 p-3">
            <p className="font-medium">Copy this key now — it won't be shown again.</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-[12px]">{newKey}</code>
              <Button size="sm" variant="ghost" aria-label="Copy API key" onClick={() => copy(newKey)}><Copy className="h-3.5 w-3.5" /></Button>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setNewKey(null)}>Done</Button>
          </div>
        )}
        <div className="flex gap-2">
          <Input className="h-8" aria-label="Key label" placeholder="Label, e.g. Jill's dashboard" maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} />
          <Button size="sm" className="h-8" disabled={create.isPending} onClick={() => create.mutate()}><KeyRound className="mr-1 h-3.5 w-3.5" /> Create key</Button>
        </div>
        {keys.isLoading ? <Skeleton className="h-12 w-full" /> : (keys.data ?? []).length === 0 ? (
          <p className="text-[12px] text-muted-foreground">No keys yet. To rotate later, create a new key, switch the sender to it, then revoke the old one.</p>
        ) : (
          <ul className="divide-y divide-border">
            {(keys.data ?? []).map((k) => (
              <li key={k.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1 truncate">{k.label || "Key"} · ends in {k.last4}</span>
                <span className="text-[12px] text-muted-foreground">{k.lastUsedAt ? `used ${timeAgo(k.lastUsedAt)}` : "never used"}</span>
                {k.revokedAt ? <StatusBadge tone="neutral">Revoked</StatusBadge> : <Button size="sm" variant="ghost" onClick={() => setToRevoke(k.id)}>Revoke</Button>}
              </li>
            ))}
          </ul>
        )}
        <div>
          <p className="mb-1 font-medium">Recent failures</p>
          {(failures.data ?? []).length === 0 ? <p className="text-[12px] text-muted-foreground">No failed requests.</p> : (
            <ul className="text-[12px] text-muted-foreground">
              {(failures.data ?? []).map((f) => (
                <li key={f.id}>{new Date(f.createdAt).toLocaleString()} · {f.statusCode} {f.errorCode ?? ""}{f.externalId ? ` · ${f.externalId}` : ""}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={toRevoke !== null}
        onOpenChange={(o) => { if (!o) setToRevoke(null); }}
        title="Revoke this key?"
        description="Systems using it will be refused immediately."
        confirmLabel="Revoke"
        destructive
        pending={revoke.isPending}
        onConfirm={() => { if (toRevoke) revoke.mutate(toRevoke); }}
      />
    </Panel>
  );
}
