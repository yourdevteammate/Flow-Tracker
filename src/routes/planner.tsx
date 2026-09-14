import { useState } from "react";
import { RequirePermission } from "@/components/app/permission";
import { createFileRoute } from "@tanstack/react-router";
import { addDays, format } from "date-fns";
import { Plus, Trash2 } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader, Panel, UserAvatar, WeekNavigator, useWeek } from "@/components/app/common";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CapacityTab } from "./team.index";
import { useWorkspace } from "@/components/app/workspace";
import { createAssignment, deleteAssignment } from "@/lib/data/actions";
import { plannedHours, weeklyCapacity } from "@/lib/calc";
import { isoDate } from "@/lib/format";

export const Route = createFileRoute("/planner")({
  head: () => ({
    meta: [
      { title: "Planner — schedule work against capacity" },
      {
        name: "description",
        content:
          "Plan assignments per member and day, compare planned hours to capacity and spot overbooking.",
      },
      { property: "og:title", content: "Planner — schedule work against capacity" },
      {
        property: "og:description",
        content: "Plan assignments per member and day and spot overbooking before it happens.",
      },
    ],
  }),
  component: GuardedPlannerPage,
});

function PlannerPage() {
  const { db, perms } = useWorkspace();
  const week = useWeek();
  const days = Array.from({ length: 7 }, (_, i) => addDays(week.start, i));
  const [open, setOpen] = useState(false);
  const [prefill, setPrefill] = useState<{ memberId: string; date: string } | null>(null);

  return (
    <div>
      <PageHeader
        title="Planner"
        subtitle="Who is working on what, and whether the week fits."
        actions={
          perms.canManageProjects ? (
            <Button
              size="sm"
              className="h-7 gap-1 text-xs"
              onClick={() => {
                setPrefill(null);
                setOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" /> New assignment
            </Button>
          ) : null
        }
      />

      <div className="p-4">
        <Tabs defaultValue="schedule">
          <TabsList className="mb-3 h-8">
            <TabsTrigger value="schedule" className="text-xs">Schedule</TabsTrigger>
            <TabsTrigger value="capacity" className="text-xs">Capacity</TabsTrigger>
          </TabsList>
          <TabsContent value="schedule">
            <Panel
          title={`Week of ${format(week.start, "MMM d")}`}
          bodyClassName="p-0 overflow-x-auto"
          actions={
            <WeekNavigator
              start={week.start}
              onPrev={week.prev}
              onNext={week.next}
              onToday={week.today}
            />
          }
        >
          <table className="w-full min-w-[900px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                <th className="data-cell text-left font-medium">Member</th>
                {days.map((d) => (
                  <th key={d.toISOString()} className="data-cell text-left font-medium">
                    {format(d, "EEE d")}
                  </th>
                ))}
                <th className="data-cell text-right font-medium">Load</th>
              </tr>
            </thead>
            <tbody>
              {db.members.map((m) => {
                const capacity = weeklyCapacity(db, m, week.start);
                const planned = plannedHours(db, m.id, week.start);
                const over = planned > capacity;
                return (
                  <tr key={m.id} className="border-b border-border align-top last:border-0">
                    <td className="data-cell w-[180px]">
                      <div className="flex items-center gap-2">
                        <UserAvatar name={m.name} color={m.color} size={20} />
                        <span className="truncate">{m.name}</span>
                      </div>
                    </td>
                    {days.map((d) => {
                      const iso = isoDate(d);
                      const items = db.plannerAssignments.filter(
                        (a) => a.memberId === m.id && iso >= a.startDate && iso <= a.endDate,
                      );
                      return (
                        <td key={iso} className="data-cell w-[110px] p-1">
                          <div className="space-y-1">
                            {items.map((a) => {
                              const project = db.projects.find((p) => p.id === a.projectId);
                              const type = db.timeOffTypes.find((t) => t.id === a.timeOffTypeId);
                              return (
                                <div
                                  key={a.id}
                                  className="group rounded px-1.5 py-1 text-[11px]"
                                  style={{
                                    backgroundColor: `${project?.color ?? type?.color ?? "#64748b"}22`,
                                    borderLeft: `2px solid ${project?.color ?? type?.color ?? "#64748b"}`,
                                  }}
                                >
                                  <div className="flex items-center gap-1">
                                    <span className="flex-1 truncate">
                                      {project?.name ?? type?.name ?? a.note ?? "Work"}
                                    </span>
                                    <button
                                      className="opacity-0 group-hover:opacity-100"
                                      onClick={() => {
                                        deleteAssignment(a.id);
                                        toast.success("Assignment removed");
                                      }}
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                  <div className="num text-muted-foreground">{a.hoursPerDay}h</div>
                                </div>
                              );
                            })}
                            <button
                              className="w-full rounded border border-dashed border-border py-0.5 text-[11px] text-muted-foreground opacity-0 hover:bg-accent focus:opacity-100 hover:opacity-100"
                              onClick={() => {
                                setPrefill({ memberId: m.id, date: iso });
                                setOpen(true);
                              }}
                            >
                              +
                            </button>
                          </div>
                        </td>
                      );
                    })}
                    <td className="data-cell num w-[100px] text-right">
                      <span className={over ? "font-semibold text-destructive" : ""}>
                        {planned}h
                      </span>
                      <span className="text-[11px] text-muted-foreground">/{capacity}h</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
            </Panel>
          </TabsContent>
          <TabsContent value="capacity">
            <CapacityTab />
          </TabsContent>
        </Tabs>
      </div>

      <AssignmentDialog open={open} onOpenChange={setOpen} prefill={prefill} />
    </div>
  );
}

function AssignmentDialog({
  open,
  onOpenChange,
  prefill,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  prefill: { memberId: string; date: string } | null;
}) {
  const { db } = useWorkspace();
  const [memberId, setMemberId] = useState(db.members[0]?.id ?? "");
  const [projectId, setProjectId] = useState(db.projects[0]?.id ?? "");
  const [start, setStart] = useState(isoDate(new Date()));
  const [end, setEnd] = useState(isoDate(addDays(new Date(), 4)));
  const [hours, setHours] = useState("4");

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (v && prefill) {
          setMemberId(prefill.memberId);
          setStart(prefill.date);
          setEnd(prefill.date);
        }
        onOpenChange(v);
      }}
    >
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>Plan work</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Member</Label>
              <Select value={memberId} onValueChange={setMemberId}>
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {db.members.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Project</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {db.projects
                    .filter((p) => !p.archived)
                    .map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Start</Label>
              <Input
                type="date"
                className="h-8"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">End</Label>
              <Input
                type="date"
                className="h-8"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Hours / day</Label>
              <Input className="h-8" value={hours} onChange={(e) => setHours(e.target.value)} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => {
              if (!memberId || !projectId) {
                toast.error("Create a project first, then plan work on it");
                return;
              }
              createAssignment({
                memberId,
                kind: "project",
                projectId,
                startDate: start,
                endDate: end,
                hoursPerDay: Number(hours) || 1,
              });
              toast.success("Assignment planned");
              onOpenChange(false);
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GuardedPlannerPage() {
  return (
    <RequirePermission capability="planner.view">
      <PlannerPage />
    </RequirePermission>
  );
}
