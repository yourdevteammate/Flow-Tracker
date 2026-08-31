import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader, Panel } from "@/components/app/common";
import { useWorkspace } from "@/components/app/workspace";
import { updateSettings, updateWorkspace } from "@/lib/data/actions";
import { resetDb } from "@/lib/data/store";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Workspace settings — tracking, approvals and billing" },
      {
        name: "description",
        content: "Configure tracking limits, timesheet approvals, invoice defaults and workspace identity.",
      },
      { property: "og:title", content: "Workspace settings — tracking, approvals and billing" },
      {
        property: "og:description",
        content: "Configure tracking limits, approvals and billing defaults for the workspace.",
      },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { db, settings, workspace, perms } = useWorkspace();
  const disabled = !perms.canManageWorkspace;

  return (
    <div>
      <PageHeader title="Settings" subtitle="Rules that shape how everyone tracks and bills time." />

      <div className="p-4">
        <Tabs defaultValue="general">
          <TabsList className="h-8">
            <TabsTrigger value="general" className="text-xs">
              General
            </TabsTrigger>
            <TabsTrigger value="tracking" className="text-xs">
              Tracking
            </TabsTrigger>
            <TabsTrigger value="team" className="text-xs">
              Approvals
            </TabsTrigger>
            <TabsTrigger value="billing" className="text-xs">
              Billing
            </TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="mt-3 space-y-3">
            <Panel title="Workspace" bodyClassName="grid gap-3 p-3 md:grid-cols-2">
              <Field label="Name">
                <Input
                  className="h-8"
                  disabled={disabled}
                  defaultValue={workspace.name}
                  onBlur={(e) => updateWorkspace({ name: e.target.value })}
                />
              </Field>
              <Field label="Currency">
                <Select
                  value={workspace.currency}
                  disabled={disabled}
                  onValueChange={(v) => updateWorkspace({ currency: v })}
                >
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["USD", "EUR", "GBP", "CAD", "AUD"].map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </Panel>

            <Panel title="Demo controls" bodyClassName="grid gap-3 p-3 md:grid-cols-2">
              <Field label="View the app as">
                <Select
                  value={settings.demo.activeMemberId}
                  onValueChange={(v) =>
                    updateSettings((s) => {
                      s.demo.activeMemberId = v;
                    })
                  }
                >
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {db.members.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name} — {m.role}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Demo data">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-fit"
                  onClick={() => {
                    resetDb();
                    toast.success("Demo data regenerated");
                  }}
                >
                  Reset workspace data
                </Button>
              </Field>
            </Panel>
          </TabsContent>

          <TabsContent value="tracking" className="mt-3 space-y-3">
            <Panel title="Time tracking rules" bodyClassName="space-y-3 p-3">
              <Toggle
                label="Allow tracking without a task"
                checked={settings.tracking.allowWithoutTask}
                disabled={disabled}
                onChange={(v) =>
                  updateSettings((s) => {
                    s.tracking.allowWithoutTask = v;
                  })
                }
              />
              <Toggle
                label="Require an estimate before tracking"
                checked={settings.tracking.requireEstimate}
                disabled={disabled}
                onChange={(v) =>
                  updateSettings((s) => {
                    s.tracking.requireEstimate = v;
                  })
                }
              />
              <Toggle
                label="Prevent tracking past the estimate"
                checked={settings.tracking.preventAfterEstimate}
                disabled={disabled}
                onChange={(v) =>
                  updateSettings((s) => {
                    s.tracking.preventAfterEstimate = v;
                  })
                }
              />
              <div className="grid gap-3 md:grid-cols-3">
                <Field label="Max hours per day">
                  <Input
                    className="h-8"
                    disabled={disabled}
                    defaultValue={settings.tracking.maxDailyHours ?? ""}
                    onBlur={(e) =>
                      updateSettings((s) => {
                        s.tracking.maxDailyHours = e.target.value ? Number(e.target.value) : null;
                      })
                    }
                  />
                </Field>
                <Field label="Max hours per week">
                  <Input
                    className="h-8"
                    disabled={disabled}
                    defaultValue={settings.tracking.maxWeeklyHours ?? ""}
                    onBlur={(e) =>
                      updateSettings((s) => {
                        s.tracking.maxWeeklyHours = e.target.value ? Number(e.target.value) : null;
                      })
                    }
                  />
                </Field>
                <Field label="Auto-stop timer after (hours)">
                  <Input
                    className="h-8"
                    disabled={disabled}
                    defaultValue={settings.tracking.autoStopHours ?? ""}
                    onBlur={(e) =>
                      updateSettings((s) => {
                        s.tracking.autoStopHours = e.target.value ? Number(e.target.value) : null;
                      })
                    }
                  />
                </Field>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="Normal day minimum (hours)">
                  <Input
                    className="h-8"
                    disabled={disabled}
                    defaultValue={settings.tracking.normalDayMin}
                    onBlur={(e) =>
                      updateSettings((s) => {
                        s.tracking.normalDayMin = Number(e.target.value) || 0;
                      })
                    }
                  />
                </Field>
                <Field label="Normal day maximum (hours)">
                  <Input
                    className="h-8"
                    disabled={disabled}
                    defaultValue={settings.tracking.normalDayMax}
                    onBlur={(e) =>
                      updateSettings((s) => {
                        s.tracking.normalDayMax = Number(e.target.value) || 0;
                      })
                    }
                  />
                </Field>
              </div>
            </Panel>
          </TabsContent>

          <TabsContent value="team" className="mt-3 space-y-3">
            <Panel title="Timesheet approvals" bodyClassName="space-y-3 p-3">
              <Toggle
                label="Require weekly timesheet approval"
                checked={settings.team.approvalsEnabled}
                disabled={disabled}
                onChange={(v) =>
                  updateSettings((s) => {
                    s.team.approvalsEnabled = v;
                  })
                }
              />
              <Field label="Members can edit time within (days)">
                <Input
                  className="h-8 md:w-48"
                  disabled={disabled}
                  defaultValue={settings.team.editWindowDays ?? ""}
                  onBlur={(e) =>
                    updateSettings((s) => {
                      s.team.editWindowDays = e.target.value ? Number(e.target.value) : null;
                    })
                  }
                />
              </Field>
            </Panel>
          </TabsContent>

          <TabsContent value="billing" className="mt-3 space-y-3">
            <Panel title="Invoice defaults" bodyClassName="grid gap-3 p-3 md:grid-cols-3">
              <Field label="Default tax %">
                <Input
                  className="h-8"
                  disabled={disabled}
                  defaultValue={settings.billing.defaultTax}
                  onBlur={(e) =>
                    updateSettings((s) => {
                      s.billing.defaultTax = Number(e.target.value) || 0;
                    })
                  }
                />
              </Field>
              <Field label="Payment terms (days)">
                <Input
                  className="h-8"
                  disabled={disabled}
                  defaultValue={settings.billing.dueDays}
                  onBlur={(e) =>
                    updateSettings((s) => {
                      s.billing.dueDays = Number(e.target.value) || 0;
                    })
                  }
                />
              </Field>
              <Field label="Round time to (minutes)">
                <Select
                  value={String(settings.billing.rounding)}
                  disabled={disabled}
                  onValueChange={(v) =>
                    updateSettings((s) => {
                      s.billing.rounding = Number(v) as 0 | 5 | 10 | 15 | 30;
                    })
                  }
                >
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[0, 5, 10, 15, 30].map((r) => (
                      <SelectItem key={r} value={String(r)}>
                        {r === 0 ? "No rounding" : `${r} min`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </Panel>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

function Toggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between border-b border-border pb-2 text-[13px] last:border-0">
      {label}
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}
