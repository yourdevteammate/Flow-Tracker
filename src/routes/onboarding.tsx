import { useMemo, useRef, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AuthError, AuthShell } from "@/components/auth/auth-shell";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization } from "@/lib/auth/organization-context";

export const Route = createFileRoute("/onboarding")({
  head: () => ({
    meta: [
      { title: "Create your workspace — Chronoly" },
      { name: "description", content: "Set up your organization and first workspace so your team can start tracking time." },
      { property: "og:title", content: "Create your workspace — Chronoly" },
      { property: "og:description", content: "Set up your organization and first workspace in Chronoly." },
    ],
  }),
  component: OnboardingPage,
});

const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "PKR", "INR", "AED"];

function detectTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function timezoneOptions(current: string) {
  const base = [
    "UTC",
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
    "Europe/London",
    "Europe/Berlin",
    "Europe/Madrid",
    "Asia/Dubai",
    "Asia/Karachi",
    "Asia/Kolkata",
    "Asia/Singapore",
    "Australia/Sydney",
  ];
  return Array.from(new Set([current, ...base]));
}

function OnboardingPage() {
  const navigate = useNavigate();
  const { refresh } = useOrganization();
  const detected = useMemo(detectTimezone, []);
  const [orgName, setOrgName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("Main Workspace");
  const [timezone, setTimezone] = useState(detected);
  const [currency, setCurrency] = useState("USD");
  const [weekStart, setWeekStart] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  const tzOptions = useMemo(() => timezoneOptions(detected), [detected]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    setError(null);
    if (orgName.trim().length < 2) {
      setError("Enter your organization name.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    const { error: rpcError } = await supabase.rpc("create_initial_organization", {
      org_name: orgName.trim(),
      workspace_name: workspaceName.trim() || "Main Workspace",
      org_timezone: timezone,
      org_currency: currency,
      week_start: Number(weekStart),
    });
    if (rpcError) {
      submitting.current = false;
      setBusy(false);
      setError("We couldn't create your workspace. Please try again.");
      return;
    }
    await refresh();
    setBusy(false);
    submitting.current = false;
    void navigate({ to: "/dashboard", replace: true });
  }

  return (
    <AuthShell
      title="Create your workspace"
      subtitle="Set up your organization so your team can start managing projects and tracking time."
      showHistoryNav={false}
    >
      <AuthError message={error} />
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="org" className="text-[12px]">
            Organization name
          </Label>
          <Input id="org" value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Acme Inc." />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ws" className="text-[12px]">
            Workspace name
          </Label>
          <Input id="ws" value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-[12px]">Timezone</Label>
            <Select value={timezone} onValueChange={setTimezone}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {tzOptions.map((tz) => (
                  <SelectItem key={tz} value={tz}>
                    {tz}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12px]">Currency</Label>
            <Select value={currency} onValueChange={setCurrency}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURRENCIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label className="text-[12px]">Week starts on</Label>
          <Select value={weekStart} onValueChange={setWeekStart}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1">Monday</SelectItem>
              <SelectItem value="0">Sunday</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Create workspace
        </Button>
      </form>
    </AuthShell>
  );
}
