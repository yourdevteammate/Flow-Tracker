import { useMemo, useState } from "react";
import { RequirePermission } from "@/components/app/permission";
import { createFileRoute } from "@tanstack/react-router";
import {
  endOfMonth,
  endOfWeek,
  format,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from "date-fns";
import { Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, KeyValue, PageHeader, Panel } from "@/components/app/common";
import { useWorkspace } from "@/components/app/workspace";
import { createReport, deleteReport } from "@/lib/data/actions";
import { entryCost, entryRevenue } from "@/lib/calc";
import { WEEK_OPTS, formatDuration, formatMoney, isoDate } from "@/lib/format";
import type { PeriodPreset, ReportConfig, TimeEntry } from "@/lib/data/types";

export const Route = createFileRoute("/reports")({
  head: () => ({
    meta: [
      { title: "Reports — analyze time, cost and profit" },
      {
        name: "description",
        content:
          "Build grouped reports across members, projects and clients with billable, cost and profit columns.",
      },
      { property: "og:title", content: "Reports — analyze time, cost and profit" },
      {
        property: "og:description",
        content: "Group tracked time by project, client, member or week and export the result.",
      },
    ],
  }),
  component: GuardedReportsPage,
});

const GROUPS = [
  { key: "project", label: "Project" },
  { key: "client", label: "Client" },
  { key: "member", label: "Member" },
  { key: "task", label: "Task" },
  { key: "date", label: "Date" },
  { key: "week", label: "Week" },
] as const;

const COLUMNS = [
  { key: "time", label: "Time" },
  { key: "billable", label: "Billable" },
  { key: "nonbillable", label: "Non-billable" },
  { key: "revenue", label: "Revenue" },
  { key: "cost", label: "Cost" },
  { key: "profit", label: "Profit" },
] as const;

const defaultConfig = (): ReportConfig => ({
  columns: ["time", "billable", "revenue", "cost", "profit"],
  groupBy: ["project"],
  period: "this_month",
  customStart: null,
  customEnd: null,
  filters: { memberIds: [], clientIds: [], projectIds: [], teamGroupIds: [], billable: "all" },
  formatting: { negativeProfit: true, budgetOver90: true, overtime: true },
  settings: { timeFormat: "hm", rounding: 0 },
  schedule: { frequency: "none", email: "" },
});

function periodRange(config: ReportConfig) {
  const today = new Date();
  switch (config.period) {
    case "today":
      return { start: isoDate(today), end: isoDate(today) };
    case "yesterday": {
      const d = subDays(today, 1);
      return { start: isoDate(d), end: isoDate(d) };
    }
    case "this_week":
      return {
        start: isoDate(startOfWeek(today, WEEK_OPTS)),
        end: isoDate(endOfWeek(today, WEEK_OPTS)),
      };
    case "last_week": {
      const d = subWeeks(today, 1);
      return { start: isoDate(startOfWeek(d, WEEK_OPTS)), end: isoDate(endOfWeek(d, WEEK_OPTS)) };
    }
    case "this_month":
      return { start: isoDate(startOfMonth(today)), end: isoDate(endOfMonth(today)) };
    case "last_month": {
      const d = subMonths(today, 1);
      return { start: isoDate(startOfMonth(d)), end: isoDate(endOfMonth(d)) };
    }
    default:
      return {
        start: config.customStart ?? isoDate(startOfMonth(today)),
        end: config.customEnd ?? isoDate(today),
      };
  }
}

function ReportsPage() {
  const { db, currency, perms } = useWorkspace();
  const [config, setConfig] = useState<ReportConfig>(defaultConfig);
  const [name, setName] = useState("");

  const range = periodRange(config);

  const entries = useMemo(
    () =>
      db.timeEntries.filter((e) => {
        if (e.date < range.start || e.date > range.end) return false;
        if (config.filters.memberIds.length && !config.filters.memberIds.includes(e.memberId))
          return false;
        if (
          config.filters.projectIds.length &&
          (!e.projectId || !config.filters.projectIds.includes(e.projectId))
        )
          return false;
        if (config.filters.clientIds.length) {
          const project = db.projects.find((p) => p.id === e.projectId);
          if (!project?.clientId || !config.filters.clientIds.includes(project.clientId))
            return false;
        }
        if (config.filters.billable === "billable" && !e.billable) return false;
        if (config.filters.billable === "non_billable" && e.billable) return false;
        return true;
      }),
    [db, range.start, range.end, config.filters],
  );

  const keyOf = (e: TimeEntry, group: string) => {
    const project = db.projects.find((p) => p.id === e.projectId);
    switch (group) {
      case "project":
        return project?.name ?? "No project";
      case "client":
        return db.clients.find((c) => c.id === project?.clientId)?.name ?? "No client";
      case "member":
        return db.members.find((m) => m.id === e.memberId)?.name ?? "Unknown";
      case "task":
        return db.tasks.find((t) => t.id === e.taskId)?.title ?? "No task";
      case "week":
        return format(startOfWeek(new Date(`${e.date}T12:00`), WEEK_OPTS), "'Week of' MMM d");
      default:
        return e.date;
    }
  };

  const rows = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        seconds: number;
        billable: number;
        nonbillable: number;
        revenue: number;
        cost: number;
      }
    >();
    entries.forEach((e) => {
      const key = (config.groupBy.length ? config.groupBy : ["project"])
        .map((g) => keyOf(e, g))
        .join(" · ");
      const row = map.get(key) ?? {
        key,
        seconds: 0,
        billable: 0,
        nonbillable: 0,
        revenue: 0,
        cost: 0,
      };
      row.seconds += e.seconds;
      if (e.billable) row.billable += e.seconds;
      else row.nonbillable += e.seconds;
      row.revenue += entryRevenue(db, e);
      row.cost += entryCost(db, e);
      map.set(key, row);
    });
    return [...map.values()].sort((a, b) => b.seconds - a.seconds);
  }, [entries, config.groupBy, db]);

  const totals = rows.reduce(
    (a, r) => ({
      seconds: a.seconds + r.seconds,
      billable: a.billable + r.billable,
      nonbillable: a.nonbillable + r.nonbillable,
      revenue: a.revenue + r.revenue,
      cost: a.cost + r.cost,
    }),
    { seconds: 0, billable: 0, nonbillable: 0, revenue: 0, cost: 0 },
  );

  const showMoney = perms.canSeeFinancials;
  const activeColumns = COLUMNS.filter(
    (c) =>
      config.columns.includes(c.key) &&
      (showMoney || !["revenue", "cost", "profit"].includes(c.key)),
  );

  const exportCsv = () => {
    const header = ["Group", ...activeColumns.map((c) => c.label)].join(",");
    const lines = rows.map((r) =>
      [
        `"${r.key}"`,
        ...activeColumns.map((c) => {
          if (c.key === "time") return (r.seconds / 3600).toFixed(2);
          if (c.key === "billable") return (r.billable / 3600).toFixed(2);
          if (c.key === "nonbillable") return (r.nonbillable / 3600).toFixed(2);
          if (c.key === "revenue") return r.revenue.toFixed(2);
          if (c.key === "cost") return r.cost.toFixed(2);
          return (r.revenue - r.cost).toFixed(2);
        }),
      ].join(","),
    );
    const blob = new Blob([[header, ...lines].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "report.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle="Slice tracked time by anything and keep the useful views."
        actions={
          <>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={exportCsv}>
              Export CSV
            </Button>
          </>
        }
      />

      <div className="grid gap-3 p-4 lg:grid-cols-[240px_1fr]">
        <div className="space-y-3">
          <Panel title="Period" bodyClassName="space-y-2 p-3">
            <Select
              value={config.period}
              onValueChange={(v) => setConfig({ ...config, period: v as PeriodPreset })}
            >
              <SelectTrigger className="h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[
                  "today",
                  "yesterday",
                  "this_week",
                  "last_week",
                  "this_month",
                  "last_month",
                  "custom",
                ].map((p) => (
                  <SelectItem key={p} value={p}>
                    {p.replace("_", " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {config.period === "custom" ? (
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="date"
                  className="h-8"
                  value={config.customStart ?? ""}
                  onChange={(e) => setConfig({ ...config, customStart: e.target.value })}
                />
                <Input
                  type="date"
                  className="h-8"
                  value={config.customEnd ?? ""}
                  onChange={(e) => setConfig({ ...config, customEnd: e.target.value })}
                />
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                {range.start} → {range.end}
              </p>
            )}
          </Panel>

          <Panel title="Group by" bodyClassName="space-y-1.5 p-3">
            {GROUPS.map((g) => (
              <label key={g.key} className="flex items-center gap-2 text-xs">
                <Checkbox
                  checked={config.groupBy.includes(g.key)}
                  onCheckedChange={(v) =>
                    setConfig({
                      ...config,
                      groupBy: v
                        ? [...config.groupBy, g.key]
                        : config.groupBy.filter((x) => x !== g.key),
                    })
                  }
                />
                {g.label}
              </label>
            ))}
          </Panel>

          <Panel title="Columns" bodyClassName="space-y-1.5 p-3">
            {COLUMNS.map((c) => (
              <label key={c.key} className="flex items-center gap-2 text-xs">
                <Checkbox
                  checked={config.columns.includes(c.key)}
                  onCheckedChange={(v) =>
                    setConfig({
                      ...config,
                      columns: v
                        ? [...config.columns, c.key]
                        : config.columns.filter((x) => x !== c.key),
                    })
                  }
                />
                {c.label}
              </label>
            ))}
          </Panel>

          <Panel title="Filters" bodyClassName="space-y-2 p-3">
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">Billable</Label>
              <Select
                value={config.filters.billable}
                onValueChange={(v) =>
                  setConfig({
                    ...config,
                    filters: {
                      ...config.filters,
                      billable: v as ReportConfig["filters"]["billable"],
                    },
                  })
                }
              >
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All time</SelectItem>
                  <SelectItem value="billable">Billable only</SelectItem>
                  <SelectItem value="non_billable">Non-billable only</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">Member</Label>
              <Select
                value={config.filters.memberIds[0] ?? "all"}
                onValueChange={(v) =>
                  setConfig({
                    ...config,
                    filters: { ...config.filters, memberIds: v === "all" ? [] : [v] },
                  })
                }
              >
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Everyone</SelectItem>
                  {db.members.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">Client</Label>
              <Select
                value={config.filters.clientIds[0] ?? "all"}
                onValueChange={(v) =>
                  setConfig({
                    ...config,
                    filters: { ...config.filters, clientIds: v === "all" ? [] : [v] },
                  })
                }
              >
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All clients</SelectItem>
                  {db.clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </Panel>

          <Panel title="Saved reports" bodyClassName="space-y-1.5 p-3">
            <div className="flex gap-1.5">
              <Input
                className="h-7 text-xs"
                placeholder="Report name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Button
                size="icon"
                variant="outline"
                className="h-7 w-7 shrink-0"
                onClick={() => {
                  if (!name.trim()) {
                    toast.error("Name the report first");
                    return;
                  }
                  createReport(name.trim(), null, config);
                  setName("");
                  toast.success("Report saved");
                }}
              >
                <Save className="h-3.5 w-3.5" />
              </Button>
            </div>
            {db.savedReports.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">No saved reports yet.</p>
            ) : (
              db.savedReports.map((r) => (
                <div key={r.id} className="group flex items-center gap-1">
                  <button
                    className="flex-1 truncate rounded px-1 py-0.5 text-left text-xs hover:bg-accent"
                    onClick={() => setConfig(r.config)}
                  >
                    {r.name}
                  </button>
                  <button
                    className="opacity-0 group-hover:opacity-100"
                    onClick={() => {
                      deleteReport(r.id);
                      toast.success("Report deleted");
                    }}
                  >
                    <Trash2 className="h-3 w-3 text-muted-foreground" />
                  </button>
                </div>
              ))
            )}
          </Panel>
        </div>

        <div className="space-y-3">
          <Panel bodyClassName="flex flex-wrap gap-6 p-3">
            <KeyValue
              label="Tracked"
              value={formatDuration(totals.seconds, config.settings.timeFormat)}
            />
            <KeyValue
              label="Billable"
              value={formatDuration(totals.billable, config.settings.timeFormat)}
            />
            {showMoney ? (
              <KeyValue label="Revenue" value={formatMoney(totals.revenue, currency)} />
            ) : null}
            {showMoney ? (
              <KeyValue label="Cost" value={formatMoney(totals.cost, currency)} />
            ) : null}
            {showMoney ? (
              <KeyValue
                label="Profit"
                value={formatMoney(totals.revenue - totals.cost, currency)}
              />
            ) : null}
          </Panel>

          <Panel title={`Results (${rows.length})`} bodyClassName="p-0">
            {rows.length === 0 ? (
              <EmptyState
                title="No data in this period"
                description="Widen the period or clear filters."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                      <th className="data-cell text-left font-medium">
                        {config.groupBy
                          .map((g) => GROUPS.find((x) => x.key === g)?.label)
                          .join(" · ") || "Group"}
                      </th>
                      {activeColumns.map((c) => (
                        <th key={c.key} className="data-cell text-right font-medium">
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const profit = r.revenue - r.cost;
                      return (
                        <tr
                          key={r.key}
                          className="border-b border-border last:border-0 hover:bg-accent/40"
                        >
                          <td className="data-cell">{r.key}</td>
                          {activeColumns.map((c) => (
                            <td
                              key={c.key}
                              className={
                                "data-cell num text-right" +
                                (c.key === "profit" &&
                                profit < 0 &&
                                config.formatting.negativeProfit
                                  ? " font-semibold text-destructive"
                                  : "")
                              }
                            >
                              {c.key === "time"
                                ? formatDuration(r.seconds, config.settings.timeFormat)
                                : c.key === "billable"
                                  ? formatDuration(r.billable, config.settings.timeFormat)
                                  : c.key === "nonbillable"
                                    ? formatDuration(r.nonbillable, config.settings.timeFormat)
                                    : c.key === "revenue"
                                      ? formatMoney(r.revenue, currency)
                                      : c.key === "cost"
                                        ? formatMoney(r.cost, currency)
                                        : formatMoney(profit, currency)}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function GuardedReportsPage() {
  return (
    <RequirePermission capability="reports.view">
      <ReportsPage />
    </RequirePermission>
  );
}
