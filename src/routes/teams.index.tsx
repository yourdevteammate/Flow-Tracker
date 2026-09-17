import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, PageHeader, Panel, StatusBadge, UserAvatar } from "@/components/app/common";
import { AccessDenied } from "@/components/app/permission";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions } from "@/lib/permissions";
import { createTeam, fetchEligibleMembers, fetchTeams, type TeamStatus } from "@/lib/teams/api";

export const Route = createFileRoute("/teams/")({
  head: () => ({
    meta: [
      { title: "Teams — departments, leads and projects" },
      {
        name: "description",
        content:
          "Organize people into teams such as Engineering, Design and Sales, assign team leads, and see the projects each team owns.",
      },
      { property: "og:title", content: "Teams — departments, leads and projects" },
      {
        property: "og:description",
        content: "Group members into teams, assign leads and track team projects.",
      },
    ],
  }),
  component: TeamsPage,
});

function TeamsPage() {
  const perms = usePermissions();
  const { activeOrganization, activeWorkspace, workspaces } = useOrganization();
  const orgId = activeOrganization?.id ?? null;

  const [search, setSearch] = useState("");
  // Teams live inside a workspace, so the list follows the active workspace.
  const [workspaceId, setWorkspaceId] = useState<string>(activeWorkspace?.id ?? "all");
  useEffect(() => {
    if (activeWorkspace?.id) setWorkspaceId(activeWorkspace.id);
  }, [activeWorkspace?.id]);
  const [status, setStatus] = useState<TeamStatus | "all">("active");
  const [sort, setSort] = useState<"name" | "members" | "projects">("name");

  const query = useQuery({
    // Tenant-scoped key: switching organization never shows the previous one's teams.
    queryKey: ["teams", orgId, workspaceId, status, search, sort],
    queryFn: () =>
      fetchTeams({
        organizationId: orgId!,
        search,
        workspaceId,
        status,
        sort,
      }),
    enabled: Boolean(orgId),
  });

  if (!perms.canViewTeams) {
    return <AccessDenied message="Teams are available to organization members." />;
  }

  const rows = query.data ?? [];

  return (
    <div>
      <PageHeader
        title="Teams"
        subtitle="Departments, team leads and the projects each team owns."
      />
      <div className="p-4">
        <Panel
          title={`Teams${rows.length ? ` · ${rows.length}` : ""}`}
          bodyClassName="p-0"
          actions={perms.canCreateTeam ? <NewTeamDialog /> : null}
        >
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute top-2 left-2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search teams"
                className="h-8 pl-7 text-[13px]"
              />
            </div>
            <Select value={workspaceId} onValueChange={setWorkspaceId}>
              <SelectTrigger className="h-8 w-[170px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All workspaces</SelectItem>
                {workspaces.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={(v) => setStatus(v as TeamStatus | "all")}>
              <SelectTrigger className="h-8 w-[140px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="archived">Archived</SelectItem>
                <SelectItem value="all">All statuses</SelectItem>
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={(v) => setSort(v as typeof sort)}>
              <SelectTrigger className="h-8 w-[150px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="name">Sort: Name</SelectItem>
                <SelectItem value="members">Sort: Members</SelectItem>
                <SelectItem value="projects">Sort: Projects</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {query.isLoading ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              title={perms.canCreateTeam ? "No teams yet" : "No teams have been assigned yet"}
              {...(perms.canCreateTeam
                ? { description: "Create a team to organize members and projects." }
                : {})}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-[13px]">
                <thead>
                  <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                    <th className="data-cell text-left font-medium">Team</th>
                    <th className="data-cell text-left font-medium">Description</th>
                    <th className="data-cell text-left font-medium">Workspace</th>
                    <th className="data-cell text-left font-medium">Team lead(s)</th>
                    <th className="data-cell text-right font-medium">Members</th>
                    <th className="data-cell text-right font-medium">Projects</th>
                    <th className="data-cell text-left font-medium">Status</th>
                    <th className="data-cell" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((t) => (
                    <tr key={t.id} className="border-b border-border last:border-0">
                      <td className="data-cell">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ background: t.color ?? "hsl(var(--muted-foreground))" }}
                          />
                          <Link
                            to="/teams/$id"
                            params={{ id: t.id }}
                            className="font-medium hover:underline"
                          >
                            {t.name}
                          </Link>
                        </div>
                      </td>
                      <td className="data-cell max-w-[240px] truncate text-muted-foreground">
                        {t.description ?? "—"}
                      </td>
                      <td className="data-cell text-muted-foreground">{t.workspaceName}</td>
                      <td className="data-cell">
                        {t.leads.length === 0 ? (
                          <span className="text-[11px] text-muted-foreground">No lead</span>
                        ) : (
                          <div className="flex items-center -space-x-1.5">
                            {t.leads.slice(0, 4).map((l) => (
                              <UserAvatar key={l.membershipId} name={l.name} size={20} />
                            ))}
                            {t.leads.length > 4 ? (
                              <span className="pl-3 text-[11px] text-muted-foreground">
                                +{t.leads.length - 4}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td className="data-cell num text-right">{t.memberCount}</td>
                      <td className="data-cell num text-right">{t.projectCount}</td>
                      <td className="data-cell">
                        <StatusBadge tone={t.status === "active" ? "success" : "neutral"}>
                          {t.status}
                        </StatusBadge>
                      </td>
                      <td className="data-cell text-right">
                        <Button asChild size="sm" variant="outline" className="h-6 px-2 text-[11px]">
                          <Link to="/teams/$id" params={{ id: t.id }}>
                            Open
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

function NewTeamDialog() {
  const queryClient = useQueryClient();
  const { activeOrganization, activeWorkspace, workspaces } = useOrganization();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState("#6366f1");
  const [workspaceId, setWorkspaceId] = useState(activeWorkspace?.id ?? "");
  const [leadIds, setLeadIds] = useState<string[]>([]);
  const [memberIds, setMemberIds] = useState<string[]>([]);

  const wsId = workspaceId || activeWorkspace?.id || workspaces[0]?.id || "";
  const orgId = activeOrganization?.id ?? "";

  const eligible = useQuery({
    queryKey: ["team-eligible", orgId, wsId],
    queryFn: () => fetchEligibleMembers(orgId, wsId),
    enabled: open && Boolean(orgId && wsId),
  });

  const people = useMemo(() => eligible.data ?? [], [eligible.data]);

  const mutation = useMutation({
    mutationFn: () =>
      createTeam({
        workspaceId: wsId,
        name,
        description,
        color,
        leadIds,
        memberIds: memberIds.filter((id) => !leadIds.includes(id)),
      }),
    onSuccess: () => {
      toast.success("Team created");
      void queryClient.invalidateQueries({ queryKey: ["teams"] });
      setOpen(false);
      setName("");
      setDescription("");
      setLeadIds([]);
      setMemberIds([]);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = (list: string[], set: (v: string[]) => void, id: string) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="h-7 gap-1 px-2 text-[12px]">
          <Plus className="h-3.5 w-3.5" /> New team
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>New team</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Team name *</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Engineering" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Description</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="What this team is responsible for"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Workspace *</Label>
              <Select value={wsId} onValueChange={setWorkspaceId}>
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {workspaces.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Colour</Label>
              <Input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="h-8 w-16 p-1"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">People (optional)</Label>
            <div className="max-h-[180px] overflow-y-auto rounded border border-border">
              {people.length === 0 ? (
                <p className="p-3 text-[12px] text-muted-foreground">
                  No members with access to this workspace yet.
                </p>
              ) : (
                people.map((p) => (
                  <div
                    key={p.membershipId}
                    className="flex items-center gap-2 border-b border-border px-2 py-1.5 last:border-0"
                  >
                    <input
                      type="checkbox"
                      checked={memberIds.includes(p.membershipId) || leadIds.includes(p.membershipId)}
                      onChange={() => {
                        if (leadIds.includes(p.membershipId)) {
                          setLeadIds(leadIds.filter((x) => x !== p.membershipId));
                          return;
                        }
                        toggle(memberIds, setMemberIds, p.membershipId);
                      }}
                    />
                    <UserAvatar name={p.name} size={20} />
                    <span className="flex-1 truncate text-[12px]">{p.name}</span>
                    <button
                      type="button"
                      className={`rounded px-1.5 py-0.5 text-[11px] ${
                        leadIds.includes(p.membershipId)
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:bg-accent"
                      }`}
                      onClick={() => {
                        setMemberIds(memberIds.filter((x) => x !== p.membershipId));
                        toggle(leadIds, setLeadIds, p.membershipId);
                      }}
                    >
                      Lead
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={name.trim().length < 2 || !wsId || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Create team"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
