import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, Search, Star } from "lucide-react";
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
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  BudgetProgress,
  EmptyState,
  PageHeader,
  Panel,
  StatusBadge,
  UserAvatar,
} from "@/components/app/common";
import { useWorkspace } from "@/components/app/workspace";
import { createProject } from "@/lib/data/actions";
import { projectStats } from "@/lib/calc";
import { formatDuration, formatMoney } from "@/lib/format";
import type { BillingMethod } from "@/lib/data/types";

export const Route = createFileRoute("/projects/")({
  head: () => ({
    meta: [
      { title: "Projects — budgets, billing and progress" },
      {
        name: "description",
        content:
          "Track every project's hours, billable amount, budget usage and profitability in one dense list.",
      },
      { property: "og:title", content: "Projects — budgets, billing and progress" },
      {
        property: "og:description",
        content: "Hours, billable amount, budget usage and profitability for every project.",
      },
    ],
  }),
  component: ProjectsPage,
});

function ProjectsPage() {
  const { db, currency, perms } = useWorkspace();
  const [query, setQuery] = useState("");
  const [clientFilter, setClientFilter] = useState("all");
  const [showArchived, setShowArchived] = useState(false);
  const [open, setOpen] = useState(false);

  const rows = useMemo(() => {
    return db.projects
      .filter((p) => (showArchived ? true : !p.archived))
      .filter((p) => (clientFilter === "all" ? true : (p.clientId ?? "internal") === clientFilter))
      .filter((p) => p.name.toLowerCase().includes(query.toLowerCase()))
      .map((p) => ({ project: p, stats: projectStats(db, p) }))
      .sort((a, b) => Number(b.project.favorite) - Number(a.project.favorite) || b.stats.seconds - a.stats.seconds);
  }, [db, query, clientFilter, showArchived]);

  return (
    <div>
      <PageHeader
        title="Projects"
        subtitle={`${rows.length} project${rows.length === 1 ? "" : "s"} · click any row for tasks, time and budget`}
        actions={
          perms.canManageProjects ? (
            <Button size="sm" className="h-7 gap-1 text-xs" onClick={() => setOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> New project
            </Button>
          ) : null
        }
      />

      <div className="p-4">
        <Panel
          bodyClassName="p-0"
          title="All projects"
          actions={
            <div className="flex items-center gap-1.5">
              <div className="relative">
                <Search className="absolute top-1.5 left-2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search projects"
                  className="h-6 w-[160px] pl-7 text-[11px]"
                />
              </div>
              <Select value={clientFilter} onValueChange={setClientFilter}>
                <SelectTrigger className="h-6 w-[140px] text-[11px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All clients</SelectItem>
                  <SelectItem value="internal">Internal</SelectItem>
                  {db.clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant={showArchived ? "secondary" : "ghost"}
                className="h-6 px-2 text-[11px]"
                onClick={() => setShowArchived((v) => !v)}
              >
                Archived
              </Button>
            </div>
          }
        >
          {rows.length === 0 ? (
            <EmptyState title="No projects found" description="Adjust filters or create a new project." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-[13px]">
                <thead>
                  <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                    <th className="data-cell text-left font-medium">Project</th>
                    <th className="data-cell text-left font-medium">Team</th>
                    <th className="data-cell text-right font-medium">Tracked</th>
                    <th className="data-cell text-right font-medium">Billable</th>
                    {perms.canSeeFinancials ? (
                      <>
                        <th className="data-cell text-right font-medium">Amount</th>
                        <th className="data-cell text-right font-medium">Profit</th>
                      </>
                    ) : null}
                    <th className="data-cell text-left font-medium">Budget</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ project, stats }) => {
                    const client = db.clients.find((c) => c.id === project.clientId);
                    const members = db.projectMembers
                      .filter((pm) => pm.projectId === project.id)
                      .map((pm) => db.members.find((m) => m.id === pm.memberId))
                      .filter(Boolean)
                      .slice(0, 4);
                    return (
                      <tr key={project.id} className="border-b border-border last:border-0 hover:bg-accent/50">
                        <td className="data-cell">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: project.color }}
                            />
                            <div className="min-w-0">
                              <Link
                                to="/projects/$id"
                                params={{ id: project.id }}
                                className="truncate font-medium hover:underline"
                              >
                                {project.name}
                              </Link>
                              <div className="truncate text-[11px] text-muted-foreground">
                                {client?.name ?? "Internal"} · {billingLabel(project.billingMethod)}
                              </div>
                            </div>
                            {project.favorite ? (
                              <Star className="h-3 w-3 fill-warning text-warning" />
                            ) : null}
                            {project.archived ? <StatusBadge tone="neutral">Archived</StatusBadge> : null}
                          </div>
                        </td>
                        <td className="data-cell">
                          <div className="flex -space-x-1.5">
                            {members.map((m) => (
                              <UserAvatar key={m!.id} name={m!.name} color={m!.color} size={20} />
                            ))}
                          </div>
                        </td>
                        <td className="data-cell num text-right">{formatDuration(stats.seconds)}</td>
                        <td className="data-cell num text-right">{formatDuration(stats.billableSeconds)}</td>
                        {perms.canSeeFinancials ? (
                          <>
                            <td className="data-cell num text-right">
                              {formatMoney(stats.revenue, currency, true)}
                            </td>
                            <td
                              className={`data-cell num text-right ${stats.profit < 0 ? "text-destructive" : ""}`}
                            >
                              {formatMoney(stats.profit, currency, true)}
                            </td>
                          </>
                        ) : null}
                        <td className="data-cell">
                          <BudgetProgress
                            used={stats.budgetUsed}
                            limit={stats.budgetLimit}
                            type={project.budgetType}
                            currency={currency}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      <NewProjectDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}

export function billingLabel(method: BillingMethod) {
  return method === "non_billable"
    ? "Non-billable"
    : method === "project_rate"
      ? "Project rate"
      : method === "member_rate"
        ? "Member rates"
        : "Fixed fee";
}

function NewProjectDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { db } = useWorkspace();
  const [name, setName] = useState("");
  const [clientId, setClientId] = useState("internal");
  const [billingMethod, setBillingMethod] = useState<BillingMethod>("member_rate");
  const [rate, setRate] = useState("120");
  const [budgetType, setBudgetType] = useState<"none" | "hours" | "money">("none");
  const [budgetLimit, setBudgetLimit] = useState("");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Name</Label>
            <Input className="h-8" value={name} onChange={(e) => setName(e.target.value)} placeholder="Website redesign" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Client</Label>
              <Select value={clientId} onValueChange={setClientId}>
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="internal">Internal</SelectItem>
                  {db.clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Billing</Label>
              <Select value={billingMethod} onValueChange={(v) => setBillingMethod(v as BillingMethod)}>
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="non_billable">Non-billable</SelectItem>
                  <SelectItem value="project_rate">Project rate</SelectItem>
                  <SelectItem value="member_rate">Member rates</SelectItem>
                  <SelectItem value="fixed_fee">Fixed fee</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {billingMethod === "project_rate" || billingMethod === "fixed_fee" ? (
            <div className="space-y-1.5">
              <Label className="text-xs">
                {billingMethod === "fixed_fee" ? "Fixed fee amount" : "Hourly project rate"}
              </Label>
              <Input className="h-8" value={rate} onChange={(e) => setRate(e.target.value)} />
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Budget</Label>
              <Select value={budgetType} onValueChange={(v) => setBudgetType(v as typeof budgetType)}>
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No budget</SelectItem>
                  <SelectItem value="hours">Hours</SelectItem>
                  <SelectItem value="money">Money</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {budgetType !== "none" ? (
              <div className="space-y-1.5">
                <Label className="text-xs">Limit</Label>
                <Input className="h-8" value={budgetLimit} onChange={(e) => setBudgetLimit(e.target.value)} />
              </div>
            ) : null}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => {
              if (!name.trim()) {
                toast.error("Project name is required");
                return;
              }
              createProject({
                name: name.trim(),
                clientId: clientId === "internal" ? null : clientId,
                billingMethod,
                projectRate: billingMethod === "project_rate" ? Number(rate) || null : null,
                fixedFee: billingMethod === "fixed_fee" ? Number(rate) || null : null,
                budgetType,
                budgetLimit: budgetType === "none" ? null : Number(budgetLimit) || null,
              });
              toast.success("Project created");
              setName("");
              onOpenChange(false);
            }}
          >
            Create project
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
