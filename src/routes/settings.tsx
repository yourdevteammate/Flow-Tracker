import { DesktopSettingsPanel } from "@/components/app/desktop-settings-panel";
import { GmailConnectionPanel } from "@/components/app/gmail-connection-panel";
import { shouldPersistSetting } from "@/lib/settings/form";
import { fetchTimesheetPeriodKind, saveTimesheetPeriodKind } from "@/lib/timesheets/api";
import { TIMESHEET_PERIOD_LABEL, isTimesheetPeriodKind, type TimesheetPeriodKind } from "@/lib/timesheets/period";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DEFAULT_HEALTH_THRESHOLDS,
  fetchHealthThresholds,
  saveHealthThresholds,
  type HealthThresholds,
} from "@/lib/projects/health";
import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader, Panel } from "@/components/app/common";
import { useWorkspace } from "@/components/app/workspace";
import { useWorkspaceSettings } from "@/lib/settings/use-workspace-settings";
import type { SharedWorkspaceSettings } from "@/lib/settings/api";
import { Blocks, Building2, CalendarRange, Clock, Plus, Receipt, Trash2, Users, Wallet } from "lucide-react";
import { CreateWorkspaceDialog } from "@/components/app/create-workspace-dialog";
import { WorkspacePeopleDialog } from "@/components/app/workspace-people";
import { DeleteWorkspaceDialog } from "@/components/app/delete-workspace-dialog";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions } from "@/lib/permissions";
import type { AppKey } from "@/lib/settings/api";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Workspace settings — tracking, approvals and billing" },
      {
        name: "description",
        content:
          "Configure tracking limits, timesheet approvals, invoice defaults and workspace identity.",
      },
      { property: "og:title", content: "Workspace settings — tracking, approvals and billing" },
      {
        property: "og:description",
        content: "Configure tracking limits, approvals and billing defaults for the workspace.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { perms, workspace } = useWorkspace();
  const { settings, update, updateWorkspaceProfile, isLoading, error, saving } = useWorkspaceSettings();
  const updateSettings = (recipe: (draft: SharedWorkspaceSettings) => void) => {
    if (isLoading || error || saving || !workspace.id) return;
    const next = structuredClone(settings);
    recipe(next);
    if (JSON.stringify(next) === JSON.stringify(settings)) return;
    update(recipe)
      .then(() => toast.success("Settings saved"))
      .catch((e: Error) => toast.error(e.message || "Could not save settings"));
  };
  const updateWorkspace = (patch: { name?: string; currency?: string }) => {
    updateWorkspaceProfile(patch)
      .then(() => toast.success("Workspace updated"))
      .catch((e: Error) => toast.error(e.message || "Could not update the workspace"));
  };
  const canViewOrgSettings = perms.has("organization.settings.view");
  const disabled = !perms.has("organization.settings.manage") || isLoading || !!error || saving || !workspace.id;
  const hash = useRouterState({ select: (state) => state.location.hash });
  const requestedTab = ["general", "tracking", "team", "features", "workspaces"].includes(hash)
    ? hash
    : "general";

  // Members and guests only ever see their own profile here.
  if (!canViewOrgSettings) {
    return (
      <div>
        <PageHeader title="Settings" />
        <div className="space-y-3 p-4">
          <ProfilePanel />
          <GmailConnectionPanel />
          <DesktopSettingsPanel />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Settings" />

      <div className="p-4">
        {isLoading && <p role="status" className="text-sm text-muted-foreground">Loading settings…</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <Tabs key={requestedTab} defaultValue={requestedTab}>
          <TabsList className="h-8">
            <TabsTrigger value="general" className="text-xs">
              General
            </TabsTrigger>
            <TabsTrigger value="tracking" className="text-xs">
              Time Tracking
            </TabsTrigger>
            <TabsTrigger value="team" className="text-xs">
              Approvals
            </TabsTrigger>
            <TabsTrigger value="features" className="text-xs">
              Features
            </TabsTrigger>
            <TabsTrigger value="workspaces" className="text-xs">
              Workspaces
            </TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="mt-3 space-y-3">
            <OrganizationPanel />



            <ProfilePanel />

            <GmailConnectionPanel />

            <DesktopSettingsPanel />

            <PasswordPanel />

            <Panel title="Invoice defaults" bodyClassName="grid gap-3 p-3 md:grid-cols-3">
              <Field label="Default tax %">
                <SettingsInput
                  className="h-8"
                  disabled={disabled}
                  scopeKey={workspace.id ?? ""}
                  serverValue={settings.billing.defaultTax}
                  onBlur={(e) =>
                    updateSettings((s) => {
                      s.billing.defaultTax = Number(e.target.value) || 0;
                    })
                  }
                />
              </Field>
              <Field label="Payment terms (days)">
                <SettingsInput
                  className="h-8"
                  disabled={disabled}
                  scopeKey={workspace.id ?? ""}
                  serverValue={settings.billing.dueDays}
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

          <TabsContent value="tracking" className="mt-3 space-y-3">
            <TimesheetPeriodPanel />
            <HealthThresholdsPanel />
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
                  <SettingsInput
                    className="h-8"
                    disabled={disabled}
                    scopeKey={workspace.id ?? ""}
                  serverValue={settings.tracking.maxDailyHours ?? ""}
                    onBlur={(e) =>
                      updateSettings((s) => {
                        s.tracking.maxDailyHours = e.target.value ? Number(e.target.value) : null;
                      })
                    }
                  />
                </Field>
                <Field label="Max hours per week">
                  <SettingsInput
                    className="h-8"
                    disabled={disabled}
                    scopeKey={workspace.id ?? ""}
                  serverValue={settings.tracking.maxWeeklyHours ?? ""}
                    onBlur={(e) =>
                      updateSettings((s) => {
                        s.tracking.maxWeeklyHours = e.target.value ? Number(e.target.value) : null;
                      })
                    }
                  />
                </Field>
                <Field label="Auto-stop timer after (hours)">
                  <SettingsInput
                    className="h-8"
                    disabled={disabled}
                    scopeKey={workspace.id ?? ""}
                  serverValue={settings.tracking.autoStopHours ?? ""}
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
                  <SettingsInput
                    className="h-8"
                    disabled={disabled}
                    scopeKey={workspace.id ?? ""}
                  serverValue={settings.tracking.normalDayMin}
                    onBlur={(e) =>
                      updateSettings((s) => {
                        s.tracking.normalDayMin = Number(e.target.value) || 0;
                      })
                    }
                  />
                </Field>
                <Field label="Normal day maximum (hours)">
                  <SettingsInput
                    className="h-8"
                    disabled={disabled}
                    scopeKey={workspace.id ?? ""}
                  serverValue={settings.tracking.normalDayMax}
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
                <SettingsInput
                  className="h-8 md:w-48"
                  disabled={disabled}
                  scopeKey={workspace.id ?? ""}
                  serverValue={settings.team.editWindowDays ?? ""}
                  onBlur={(e) =>
                    updateSettings((s) => {
                      s.team.editWindowDays = e.target.value ? Number(e.target.value) : null;
                    })
                  }
                />
              </Field>
            </Panel>
          </TabsContent>

          <TabsContent value="features" className="mt-3 space-y-3">
            <FeaturesPanel />
          </TabsContent>

          <TabsContent value="workspaces" className="mt-3 space-y-3">
            <WorkspacesPanel />
            <ActiveWorkspacePanel />
          </TabsContent>

        </Tabs>
      </div>
    </div>
  );
}

const FEATURES: { key: AppKey; name: string; description: string; icon: typeof Blocks }[] = [
  { key: "clients", name: "Clients", description: "Group projects by client.", icon: Building2 },
  { key: "invoices", name: "Invoices", description: "Create customer invoices from tracked work.", icon: Receipt },
  { key: "expenses", name: "Expenses", description: "Record project costs and billable expenses.", icon: Wallet },
  { key: "timecards", name: "Timecards", description: "Clock in, clock out, and record breaks.", icon: Clock },
  { key: "timeoff", name: "Time off", description: "Manage leave requests and balances.", icon: CalendarRange },
  { key: "planner", name: "Planner", description: "Schedule work against team capacity.", icon: Blocks },
];

function TimesheetPeriodPanel() {
  const { activeRole, activeWorkspace } = useOrganization();
  const queryClient = useQueryClient();
  const workspaceId = activeWorkspace?.id ?? null;
  const isOwner = activeRole === "owner";
  const kind = useQuery({
    queryKey: ["timesheet-period", workspaceId],
    queryFn: () => fetchTimesheetPeriodKind(workspaceId!),
    enabled: Boolean(workspaceId && isOwner),
  });
  const save = useMutation({
    mutationFn: (next: TimesheetPeriodKind) => saveTimesheetPeriodKind(workspaceId!, next),
    onSuccess: () => {
      toast.success("Timesheet period saved");
      void queryClient.invalidateQueries({ queryKey: ["timesheet-period", workspaceId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!isOwner || !workspaceId) return null;
  return (
    <Panel title="Timesheet submissions" bodyClassName="p-3">
      <Field label="Members submit their timesheet">
        <Select
          value={kind.data ?? "weekly"}
          disabled={!kind.data || save.isPending}
          onValueChange={(v) => { if (isTimesheetPeriodKind(v)) save.mutate(v); }}
        >
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>
            {(Object.keys(TIMESHEET_PERIOD_LABEL) as TimesheetPeriodKind[]).map((k) => (
              <SelectItem key={k} value={k}>{TIMESHEET_PERIOD_LABEL[k]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </Panel>
  );
}

function HealthThresholdsPanel() {
  const { activeRole, activeWorkspace } = useOrganization();
  const queryClient = useQueryClient();
  const workspaceId = activeWorkspace?.id ?? null;
  const isOwner = activeRole === "owner";
  const thresholds = useQuery({
    queryKey: ["health-thresholds", workspaceId],
    queryFn: () => fetchHealthThresholds(workspaceId!),
    enabled: Boolean(workspaceId && isOwner),
  });
  const save = useMutation({
    mutationFn: (next: HealthThresholds) => saveHealthThresholds(workspaceId!, next),
    onSuccess: () => {
      toast.success("Health thresholds saved");
      void queryClient.invalidateQueries({ queryKey: ["health-thresholds", workspaceId] });
      void queryClient.invalidateQueries({ queryKey: ["project-health"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!isOwner || !workspaceId) return null;
  const current = thresholds.data ?? DEFAULT_HEALTH_THRESHOLDS;
  const disabled = !thresholds.data || save.isPending;
  return (
    <Panel title="Client project health" bodyClassName="grid gap-3 p-3 md:grid-cols-2">
      <Field label="Warn when due within (days, 1–90)">
        <SettingsInput
          type="number"
          min={1}
          max={90}
          className="h-8 md:w-48"
          disabled={disabled}
          scopeKey={workspaceId}
          serverValue={current.approachingDays}
          onBlur={(e) => {
            const v = Number(e.target.value);
            if (!Number.isInteger(v) || v < 1 || v > 90) return void toast.error("Days must be between 1 and 90");
            save.mutate({ ...current, approachingDays: v });
          }}
        />
      </Field>
      <Field label="Warn when open tasks overdue (%, 1–100)">
        <SettingsInput
          type="number"
          min={1}
          max={100}
          className="h-8 md:w-48"
          disabled={disabled}
          scopeKey={workspaceId}
          serverValue={current.overdueTaskPercent}
          onBlur={(e) => {
            const v = Number(e.target.value);
            if (!Number.isInteger(v) || v < 1 || v > 100) return void toast.error("Percent must be between 1 and 100");
            save.mutate({ ...current, overdueTaskPercent: v });
          }}
        />
      </Field>
    </Panel>
  );
}

function PasswordPanel() {
  const { updatePassword } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!current) {
      toast.error("Enter your current password");
      return;
    }
    if (next.length < 8) {
      toast.error("New password must be at least 8 characters");
      return;
    }
    if (next !== confirm) {
      toast.error("New passwords don't match");
      return;
    }
    setSaving(true);
    const res = await updatePassword(next, current);
    setSaving(false);
    if (res.ok) {
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success("Password updated");
    } else toast.error(res.error ?? "Could not update your password");
  }

  return (
    <Panel title="Password" bodyClassName="grid gap-3 p-3 md:grid-cols-3">
      <Field label="Current password">
        <Input
          className="h-8"
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
      </Field>
      <Field label="New password">
        <Input
          className="h-8"
          type="password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
      </Field>
      <Field label="Confirm new password">
        <Input
          className="h-8"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </Field>
      <div className="md:col-span-3">
        <Button size="sm" className="h-8" disabled={saving} onClick={() => void save()}>
          Update password
        </Button>
      </div>
    </Panel>
  );
}

function FeaturesPanel() {
  const { perms } = useWorkspace();
  const { settings, update, isLoading, error, saving } = useWorkspaceSettings();
  return (
    <Panel title="Features" bodyClassName="p-0">
      <ul>
        {FEATURES.map((feature) => {
          const Icon = feature.icon;
          return (
            <li key={feature.key} className="flex items-center gap-3 border-b border-border p-3 last:border-0">
              <div className="flex h-8 w-8 items-center justify-center rounded bg-accent">
                <Icon className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium">{feature.name}</div>
                <div className="text-xs text-muted-foreground">{feature.description}</div>
              </div>
              <Switch
                checked={settings.apps[feature.key]}
                disabled={!perms.has("apps.manage") || isLoading || !!error || saving}
                onCheckedChange={(enabled) => {
                  update((next) => { next.apps[feature.key] = enabled; })
                    .then(() => toast.success(`${feature.name} ${enabled ? "enabled" : "disabled"}`))
                    .catch((e: Error) => toast.error(e.message || "Could not update features"));
                }}
              />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** Rename / set currency for the workspace currently open. */
function ActiveWorkspacePanel() {
  const { perms, workspace } = useWorkspace();
  const { updateWorkspaceProfile } = useWorkspaceSettings();
  const disabled = !perms.has("workspace.manage") || !workspace.id;
  const updateWorkspace = (patch: { name?: string; currency?: string }) => {
    updateWorkspaceProfile(patch)
      .then(() => toast.success("Workspace updated"))
      .catch(() => toast.error("Could not update workspace"));
  };

  return (
    <Panel
      title={`Current workspace — ${workspace.name}`}
      bodyClassName="grid gap-3 p-3 md:grid-cols-2"
    >
      <Field label="Name">
        <SettingsInput
          className="h-8"
          disabled={disabled || !workspace.id}
          scopeKey={workspace.id ?? ""}
          serverValue={workspace.name}
          onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== workspace.name) updateWorkspace({ name }); }}
        />
      </Field>
      <Field label="Currency">
        <Select
          value={workspace.currency}
          disabled={disabled}
          onValueChange={(v) => { if (v !== workspace.currency) updateWorkspace({ currency: v }); }}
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
  );
}

/** Extra workspaces live here — most companies never need a second one. */

function WorkspacesPanel() {
  const { workspaces, activeOrganization, activeRole } = useOrganization();
  const perms = usePermissions();
  const [open, setOpen] = useState(false);
  const [peopleFor, setPeopleFor] = useState<{ id: string; name: string } | null>(null);
  const [deleteFor, setDeleteFor] = useState<{ id: string; name: string } | null>(null);
  const isOwner = activeRole === "owner";
  if (!perms.has("workspace.manage")) return null;

  return (
    <Panel
      title="Workspaces"
      actions={
        <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => setOpen(true)}>
          <Plus className="mr-1 h-3 w-3" /> Add workspace
        </Button>
      }
      bodyClassName="p-0"
    >
      <div className="divide-y divide-border">
        {workspaces.map((w) => (
          <div key={w.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
            <span className="min-w-0 flex-1 truncate">{w.name}</span>
            <span className="text-[11px] text-muted-foreground">{w.currency}</span>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-[11px]"
              onClick={() => setPeopleFor({ id: w.id, name: w.name })}
            >
              <Users className="mr-1 h-3 w-3" /> People
            </Button>
            {isOwner && workspaces.length > 1 ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-[11px] text-destructive hover:text-destructive"
                onClick={() => setDeleteFor({ id: w.id, name: w.name })}
              >
                <Trash2 className="mr-1 h-3 w-3" /> Delete
              </Button>
            ) : null}
          </div>
        ))}
      </div>
      <p className="px-3 py-2 text-[11px] text-muted-foreground">
        Each workspace keeps its own projects, teams and time. People only see the workspaces they
        belong to.
      </p>
      <CreateWorkspaceDialog open={open} onOpenChange={setOpen} />
      {peopleFor ? (
        <WorkspacePeopleDialog
          open
          onOpenChange={(next) => {
            if (!next) setPeopleFor(null);
          }}
          organizationId={activeOrganization?.id ?? null}
          workspaceId={peopleFor.id}
          workspaceName={peopleFor.name}
        />
      ) : null}
      {deleteFor ? (
        <DeleteWorkspaceDialog
          open
          onOpenChange={(next) => {
            if (!next) setDeleteFor(null);
          }}
          workspaceId={deleteFor.id}
          workspaceName={deleteFor.name}
        />
      ) : null}
    </Panel>
  );
}

/** The company everyone is invited into. Owners/admins can rename it here. */
function OrganizationPanel() {
  const { activeOrganization, refresh } = useOrganization();
  const perms = usePermissions();
  const canEdit = perms.has("organization.settings.manage");
  const [saving, setSaving] = useState(false);

  if (!activeOrganization) return null;

  const save = async (name: string) => {
    const next = name.trim();
    if (!next || next === activeOrganization.name) return;
    setSaving(true);
    const { error } = await supabase
      .from("organizations")
      .update({ name: next })
      .eq("id", activeOrganization.id);
    setSaving(false);
    if (error) {
      toast.error(error.message || "Could not rename the company");
      return;
    }
    toast.success("Company name updated");
    await refresh();
  };

  return (
    <Panel title="Organization" bodyClassName="grid gap-3 p-3 md:grid-cols-2">
      <Field label="Company name">
        <SettingsInput
          className="h-8"
          disabled={!canEdit || saving}
          serverValue={activeOrganization.name}
          scopeKey={activeOrganization.id}
          onBlur={(e) => void save(e.target.value)}
        />
      </Field>
      <div className="flex items-end">
        <p className="text-[11px] text-muted-foreground">
          This is the company everyone is invited into. Workspaces live inside it.
        </p>
      </div>
    </Panel>
  );
}

function ProfilePanel() {
  const { profile, user, updateProfile } = useAuth();
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFullName(profile?.full_name ?? "");
  }, [user?.id, profile?.full_name]);

  const unchanged = !profile || fullName.trim() === (profile.full_name ?? "");

  async function saveProfile() {
    if (!profile || saving || unchanged) return;
    if (fullName.trim().length < 2) {
      toast.error("Enter your full name");
      return;
    }
    setSaving(true);
    // Full name is the only name shown across the app; clear any legacy display name.
    const res = await updateProfile({ full_name: fullName.trim(), display_name: null });
    setSaving(false);
    if (res.ok) toast.success("Profile updated");
    else toast.error(res.error ?? "Could not update your profile");
  }

  return (
    <Panel title="Your profile" bodyClassName="grid gap-3 p-3 md:grid-cols-2">
      <Field label="Full name">
        <Input disabled={!profile || saving} className="h-8" value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </Field>
      <Field label="Email">
        <Input className="h-8" value={user?.email ?? ""} disabled />
      </Field>
      <div className="flex gap-2 md:col-span-2">
        <Button size="sm" className="h-8" disabled={saving || unchanged} onClick={() => void saveProfile()}>
          Save profile
        </Button>
      </div>
    </Panel>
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

/** Controlled draft, reset for each loaded server value and workspace. */
function SettingsInput({ serverValue, scopeKey, onBlur, disabled, ...props }: Omit<React.ComponentProps<typeof Input>, "value" | "defaultValue" | "onChange"> & { serverValue: string | number; scopeKey: string }) {
  const [draft, setDraft] = useState(String(serverValue));
  const [scope, setScope] = useState(scopeKey);
  useEffect(() => { setDraft(String(serverValue)); setScope(scopeKey); }, [serverValue, scopeKey]);
  return <Input {...props} disabled={disabled} value={scope === scopeKey ? draft : String(serverValue)} onChange={(e) => setDraft(e.target.value)} onBlur={(e) => {
    if (shouldPersistSetting(draft, serverValue, !disabled, scope, scopeKey)) onBlur?.(e);
  }} />;
}
