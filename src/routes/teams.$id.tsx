import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ConfirmDialog,
  EmptyState,
  KeyValue,
  PageHeader,
  Panel,
  StatusBadge,
  UserAvatar,
} from "@/components/app/common";
import { AccessDenied } from "@/components/app/permission";
import { useOrganization } from "@/lib/auth/organization-context";
import { ROLE_LABEL, usePermissions } from "@/lib/permissions";
import {
  addTeamMembers,
  changeTeamRole,
  fetchEligibleMembers,
  fetchTeam,
  fetchTeamActivity,
  fetchTeamMembers,
  fetchTeamProjects,
  removeTeamMember,
  setTeamStatus,
  type TeamRow,
} from "@/lib/teams/api";

export const Route = createFileRoute("/teams/$id")({
  head: () => ({
    meta: [
      { title: "Team details — members, projects and activity" },
      {
        name: "description",
        content:
          "Review a team's leads and members, the projects it owns, and everything that changed recently.",
      },
      { property: "og:title", content: "Team details — members, projects and activity" },
      {
        property: "og:description",
        content: "Team leads, members, projects and recent activity in one place.",
      },
    ],
  }),
  component: TeamDetailPage,
});

const ACTION_LABEL: Record<string, string> = {
  team_created: "created the team",
  team_updated: "updated the team",
  team_archived: "archived the team",
  team_restored: "restored the team",
  team_member_added: "added a member",
  team_member_removed: "removed a member",
  team_lead_assigned: "assigned a team lead",
  team_lead_removed: "removed a team lead",
};

function TeamDetailPage() {
  const { id } = Route.useParams();
  const perms = usePermissions();
  const { activeOrganization } = useOrganization();
  const orgId = activeOrganization?.id ?? null;

  const teamQuery = useQuery({
    queryKey: ["team", orgId, id],
    queryFn: () => fetchTeam(id),
    enabled: Boolean(orgId),
  });

  if (!perms.canViewTeams) {
    return <AccessDenied message="Teams are available to organization members." />;
  }
  if (teamQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      </div>
    );
  }
  const team = teamQuery.data;
  if (!team) {
    return <AccessDenied message="This team does not exist or you cannot access it." />;
  }

  return <TeamDetail team={team} />;
}

function TeamDetail({ team }: { team: TeamRow }) {
  const perms = usePermissions();
  const queryClient = useQueryClient();
  const canManage = perms.canManageTeam(team.id);
  const canArchive = perms.canArchiveTeam(team.id);
  const canAssignLead = perms.canAssignTeamLead(team.id);

  const members = useQuery({
    queryKey: ["team-members", team.organizationId, team.id],
    queryFn: () => fetchTeamMembers(team.id),
  });
  const projects = useQuery({
    queryKey: ["team-projects", team.organizationId, team.id],
    queryFn: () => fetchTeamProjects(team.id),
  });
  const activity = useQuery({
    queryKey: ["team-activity", team.organizationId, team.id],
    queryFn: () => fetchTeamActivity(team.id),
    enabled: perms.canViewTeamActivity(team.id),
  });

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["team-members"] });
    void queryClient.invalidateQueries({ queryKey: ["team-activity"] });
    void queryClient.invalidateQueries({ queryKey: ["teams"] });
    void queryClient.invalidateQueries({ queryKey: ["team", team.organizationId, team.id] });
  };

  const statusMutation = useMutation({
    mutationFn: (status: "active" | "archived") => setTeamStatus(team.id, status),
    onSuccess: () => {
      toast.success(team.status === "active" ? "Team archived" : "Team restored");
      refreshAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const activeProjects = (projects.data ?? []).filter(
    (p) => p.status === "active" || p.status === "planned" || p.status === "on_hold",
  );
  const teamMembers = members.data ?? [];
  const activeMembers = teamMembers.filter((m) => m.status === "active");

  return (
    <div>
      <PageHeader
        title={team.name}
        subtitle={`${team.workspaceName} · ${activeMembers.length} members · ${activeProjects.length} active projects`}
        actions={
          <div className="flex items-center gap-2">
            <Button asChild size="sm" variant="outline" className="h-7 gap-1 px-2 text-[12px]">
              <Link to="/teams">
                <ArrowLeft className="h-3.5 w-3.5" /> All teams
              </Link>
            </Button>
            <StatusBadge tone={team.status === "active" ? "success" : "neutral"}>
              {team.status}
            </StatusBadge>
            {canArchive ? (
              team.status === "active" ? (
                <ConfirmButton
                  label="Archive"
                  title="Archive team"
                  description={
                    activeProjects.length > 0
                      ? `This team has ${activeProjects.length} active project(s). Archiving the team will not archive those projects.`
                      : "The team will be hidden from active lists. Members, projects and history are kept."
                  }
                  confirmLabel="Archive team"
                  onConfirm={() => statusMutation.mutate("archived")}
                />
              ) : (
                <Button
                  size="sm"
                  className="h-7 px-2 text-[12px]"
                  onClick={() => statusMutation.mutate("active")}
                >
                  Restore
                </Button>
              )
            ) : null}
          </div>
        }
      />

      <div className="p-4">
        <Tabs defaultValue="overview">
          <TabsList className="mb-3 h-8">
            <TabsTrigger value="overview" className="text-xs">
              Overview
            </TabsTrigger>
            <TabsTrigger value="members" className="text-xs">
              Members
            </TabsTrigger>
            <TabsTrigger value="projects" className="text-xs">
              Projects
            </TabsTrigger>
            {perms.canViewTeamActivity(team.id) ? (
              <TabsTrigger value="activity" className="text-xs">
                Activity
              </TabsTrigger>
            ) : null}
          </TabsList>

          <TabsContent value="overview">
            <div className="grid gap-3 lg:grid-cols-2">
              <Panel title="Team">
                <div className="space-y-2">
                  <KeyValue label="Name" value={team.name} />
                  <KeyValue label="Description" value={team.description ?? "—"} />
                  <KeyValue label="Workspace" value={team.workspaceName} />
                  <KeyValue
                    label="Team leads"
                    value={
                      team.leads.length ? team.leads.map((l) => l.name).join(", ") : "No lead yet"
                    }
                  />
                  <KeyValue label="Members" value={String(activeMembers.length)} />
                  <KeyValue label="Active projects" value={String(activeProjects.length)} />
                </div>
              </Panel>
              <Panel title="Projects by status" bodyClassName="p-0">
                {projects.data && projects.data.length ? (
                  <ul className="divide-y divide-border">
                    {Object.entries(
                      (projects.data ?? []).reduce<Record<string, number>>((acc, p) => {
                        acc[p.status] = (acc[p.status] ?? 0) + 1;
                        return acc;
                      }, {}),
                    ).map(([status, count]) => (
                      <li
                        key={status}
                        className="flex items-center justify-between px-3 py-2 text-[13px]"
                      >
                        <span className="capitalize">{status.replace("_", " ")}</span>
                        <span className="num">{count}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="No projects assigned to this team" />
                )}
              </Panel>
            </div>
          </TabsContent>

          <TabsContent value="members">
            <Panel
              title={`Members · ${activeMembers.length}`}
              bodyClassName="p-0 overflow-x-auto"
              actions={
                canManage ? (
                  <AddMembersDialog team={team} onAdded={refreshAll} canAssignLead={canAssignLead} />
                ) : null
              }
            >
              {members.isLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                </div>
              ) : teamMembers.length === 0 ? (
                <EmptyState
                  title="No members yet"
                  {...(canManage
                    ? { description: "Add existing organization members to this team." }
                    : {})}
                />
              ) : (
                <table className="w-full min-w-[860px] text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                      <th className="data-cell text-left font-medium">Member</th>
                      <th className="data-cell text-left font-medium">Organization role</th>
                      <th className="data-cell text-left font-medium">Employment</th>
                      <th className="data-cell text-left font-medium">Team role</th>
                      <th className="data-cell text-left font-medium">Job title</th>
                      <th className="data-cell text-left font-medium">Status</th>
                      <th className="data-cell" />
                    </tr>
                  </thead>
                  <tbody>
                    {teamMembers.map((m) => (
                      <tr key={m.membershipId} className="border-b border-border last:border-0">
                        <td className="data-cell">
                          <div className="flex items-center gap-2">
                            <UserAvatar name={m.name} size={22} />
                            <div className="min-w-0">
                              <div className="truncate font-medium">{m.name}</div>
                              <div className="truncate text-[11px] text-muted-foreground">
                                {m.email ?? "—"}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="data-cell">{ROLE_LABEL[m.role]}</td>
                        <td className="data-cell capitalize text-muted-foreground">
                          {m.employmentType}
                        </td>
                        <td className="data-cell">
                          {canAssignLead ? (
                            <Select
                              value={m.teamRole}
                              onValueChange={(v) => {
                                changeTeamRole(team.id, m.membershipId, v as "lead" | "member")
                                  .then(() => {
                                    toast.success("Team role updated");
                                    refreshAll();
                                  })
                                  .catch((e: Error) => toast.error(e.message));
                              }}
                            >
                              <SelectTrigger className="h-7 w-[110px] text-[12px]">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="lead">Lead</SelectItem>
                                <SelectItem value="member">Member</SelectItem>
                              </SelectContent>
                            </Select>
                          ) : (
                            <StatusBadge tone={m.teamRole === "lead" ? "primary" : "neutral"}>
                              {m.teamRole}
                            </StatusBadge>
                          )}
                        </td>
                        <td className="data-cell text-muted-foreground">{m.jobTitle ?? "—"}</td>
                        <td className="data-cell">
                          <StatusBadge tone={m.status === "active" ? "success" : "warning"}>
                            {m.status}
                          </StatusBadge>
                        </td>
                        <td className="data-cell text-right">
                          {canManage && (m.teamRole !== "lead" || canAssignLead) ? (
                            <ConfirmButton
                              label="Remove"
                              small
                              title="Remove from team"
                              description={`${m.name} stays in the organization, workspace and their projects — only the team link is removed.`}
                              confirmLabel="Remove"
                              onConfirm={() => {
                                removeTeamMember(team.id, m.membershipId)
                                  .then(() => {
                                    toast.success("Removed from team");
                                    refreshAll();
                                  })
                                  .catch((e: Error) => toast.error(e.message));
                              }}
                            />
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Panel>
          </TabsContent>

          <TabsContent value="projects">
            <Panel title="Projects" bodyClassName="p-0 overflow-x-auto">
              {projects.isLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                </div>
              ) : (projects.data ?? []).length === 0 ? (
                <EmptyState title="No projects have this team as their primary team" />
              ) : (
                <table className="w-full min-w-[760px] text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                      <th className="data-cell text-left font-medium">Project</th>
                      <th className="data-cell text-left font-medium">Status</th>
                      <th className="data-cell text-left font-medium">Owner</th>
                      <th className="data-cell text-right font-medium">Members</th>
                      <th className="data-cell text-left font-medium">Start</th>
                      <th className="data-cell text-left font-medium">Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(projects.data ?? []).map((p) => (
                      <tr key={p.id} className="border-b border-border last:border-0">
                        <td className="data-cell font-medium">{p.name}</td>
                        <td className="data-cell capitalize text-muted-foreground">
                          {p.status.replace("_", " ")}
                        </td>
                        <td className="data-cell text-muted-foreground">{p.ownerName ?? "—"}</td>
                        <td className="data-cell num text-right">{p.memberCount}</td>
                        <td className="data-cell num">{p.startDate ?? "—"}</td>
                        <td className="data-cell num">{p.dueDate ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Panel>
          </TabsContent>

          <TabsContent value="activity">
            <Panel title="Activity" bodyClassName="p-0">
              {(activity.data ?? []).length === 0 ? (
                <EmptyState title="No team activity yet" />
              ) : (
                <ul className="divide-y divide-border">
                  {(activity.data ?? []).map((a) => (
                    <li key={a.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                      <span className="font-medium">{a.actorName ?? "Someone"}</span>
                      <span className="text-muted-foreground">
                        {ACTION_LABEL[a.action] ?? a.action}
                      </span>
                      {a.target ? <span>{a.target}</span> : null}
                      <span className="ml-auto text-[11px] text-muted-foreground">
                        {format(new Date(a.createdAt), "MMM d, HH:mm")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function AddMembersDialog({
  team,
  onAdded,
  canAssignLead,
}: {
  team: TeamRow;
  onAdded: () => void;
  canAssignLead: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [teamRole, setTeamRole] = useState<"lead" | "member">("member");

  const eligible = useQuery({
    queryKey: ["team-eligible", team.organizationId, team.workspaceId],
    queryFn: () => fetchEligibleMembers(team.organizationId, team.workspaceId),
    enabled: open,
  });

  const mutation = useMutation({
    mutationFn: () => addTeamMembers(team.id, selected, teamRole),
    onSuccess: (result) => {
      if (result.skipped.length) {
        toast.warning(
          `${result.added} added. ${result.skipped.length} skipped — those members do not currently have access to this workspace.`,
        );
      } else {
        toast.success(`${result.added} member(s) added`);
      }
      setSelected([]);
      setOpen(false);
      onAdded();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const people = (eligible.data ?? []).filter((p) =>
    p.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="h-7 px-2 text-[12px]">
          Add members
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Add members to {team.name}</DialogTitle>
        </DialogHeader>
        <p className="text-[12px] text-muted-foreground">
          Only active organization members with access to {team.workspaceName} can join this team.
          To bring in someone new, invite them from the Members list first.
        </p>
        <div className="space-y-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search people"
            className="h-8 text-[13px]"
          />
          <div className="max-h-[220px] overflow-y-auto rounded border border-border">
            {people.length === 0 ? (
              <p className="p-3 text-[12px] text-muted-foreground">No eligible members found.</p>
            ) : (
              people.map((p) => (
                <label
                  key={p.membershipId}
                  className="flex items-center gap-2 border-b border-border px-2 py-1.5 last:border-0"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(p.membershipId)}
                    onChange={() =>
                      setSelected(
                        selected.includes(p.membershipId)
                          ? selected.filter((x) => x !== p.membershipId)
                          : [...selected, p.membershipId],
                      )
                    }
                  />
                  <UserAvatar name={p.name} size={20} />
                  <span className="flex-1 truncate text-[12px]">{p.name}</span>
                  <span className="text-[11px] text-muted-foreground">{ROLE_LABEL[p.role]}</span>
                </label>
              ))
            )}
          </div>
          {canAssignLead ? (
            <div className="space-y-1.5">
              <Label className="text-xs">Add as</Label>
              <Select value={teamRole} onValueChange={(v) => setTeamRole(v as "lead" | "member")}>
                <SelectTrigger className="h-8 w-[160px] text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="member">Team member</SelectItem>
                  <SelectItem value="lead">Team lead</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={selected.length === 0 || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Add"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmButton({
  label,
  title,
  description,
  confirmLabel,
  onConfirm,
  small,
}: {
  label: string;
  title: string;
  description?: string;
  confirmLabel: string;
  onConfirm: () => void;
  small?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className={small ? "h-6 px-2 text-[11px]" : "h-7 px-2 text-[12px]"}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        {...(description ? { description } : {})}
        confirmLabel={confirmLabel}
        onConfirm={onConfirm}
      />
    </>
  );
}
