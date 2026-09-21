import { useMemo, useRef, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AuthError, AuthShell } from "@/components/auth/auth-shell";
import { InvitationLink } from "@/components/app/invitation-link";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization } from "@/lib/auth/organization-context";
import {
  acceptPendingInvitation,
  createInvitation,
  fetchMyPendingInvitations,
  type IssuedInvitation,
  type MyPendingInvitation,
} from "@/lib/members/api";
import { clearInviteToken } from "@/lib/members/pending-invite";
import { useQuery } from "@tanstack/react-query";

export const Route = createFileRoute("/onboarding")({
  head: () => ({
    meta: [
      { title: "Set up your company — Flowtracker" },
      { name: "description", content: "Set up your company so your team can start tracking time." },
      { property: "og:title", content: "Set up your company — Flowtracker" },
      { property: "og:description", content: "Set up your company in Flowtracker in under a minute." },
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
  const [step, setStep] = useState<"company" | "invite">("company");
  const [setUpOwnCompany, setSetUpOwnCompany] = useState(false);
  const pending = useQuery({
    queryKey: ["my-pending-invitations"],
    queryFn: fetchMyPendingInvitations,
    staleTime: 0,
  });

  if (pending.isLoading) {
    return (
      <AuthShell title="Just a moment…" subtitle="Checking your invitations." showHistoryNav={false}>
        <div className="flex justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      </AuthShell>
    );
  }

  // People who were invited join their team — they are never asked for company details.
  if (!setUpOwnCompany && pending.data && pending.data.length > 0) {
    return (
      <JoinStep invitations={pending.data} onSetUpOwnCompany={() => setSetUpOwnCompany(true)} />
    );
  }

  return step === "company" ? (
    <CompanyStep onDone={() => setStep("invite")} />
  ) : (
    <InviteStep />
  );
}

/** Shown when the signed-in person has an invitation waiting for their email. */
function JoinStep({
  invitations,
  onSetUpOwnCompany,
}: {
  invitations: MyPendingInvitation[];
  onSetUpOwnCompany: () => void;
}) {
  const navigate = useNavigate();
  const { refresh, switchOrganization } = useOrganization();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function join(invitation: MyPendingInvitation) {
    setError(null);
    setBusyId(invitation.invitationId);
    try {
      const result = await acceptPendingInvitation(invitation.invitationId);
      clearInviteToken();
      await refresh();
      switchOrganization(result.organizationId);
      void navigate({ to: "/dashboard", replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "We couldn't add you to this company.");
      setBusyId(null);
    }
  }

  const first = invitations[0]!;
  return (
    <AuthShell
      title={`Join ${first.organizationName}`}
      subtitle="You were invited to this team, so there's nothing to set up."
      showHistoryNav={false}
    >
      <AuthError message={error} />
      <div className="space-y-3">
        {invitations.map((invitation) => (
          <Button
            key={invitation.invitationId}
            className="w-full"
            disabled={busyId !== null}
            onClick={() => void join(invitation)}
          >
            {busyId === invitation.invitationId ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : null}
            Join {invitation.organizationName}
          </Button>
        ))}
        <button
          type="button"
          className="w-full text-[12px] text-muted-foreground hover:text-foreground"
          onClick={onSetUpOwnCompany}
        >
          I'm setting up my own company instead
        </button>
      </div>
    </AuthShell>
  );
}


/** Step 1 — the only thing a new customer is asked for. */
function CompanyStep({ onDone }: { onDone: () => void }) {
  const { refresh } = useOrganization();
  const detected = useMemo(detectTimezone, []);
  const [orgName, setOrgName] = useState("");
  const [timezone, setTimezone] = useState(detected);
  const [currency, setCurrency] = useState("USD");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  const tzOptions = useMemo(() => timezoneOptions(detected), [detected]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    setError(null);
    if (orgName.trim().length < 2) {
      setError("Enter your company name.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    // The main workspace, owner membership and defaults are created for them.
    const { error: rpcError } = await supabase.rpc("create_initial_organization", {
      org_name: orgName.trim(),
      workspace_name: "Main Workspace",
      org_timezone: timezone,
      org_currency: currency,
      week_start: 1,
    });
    if (rpcError) {
      submitting.current = false;
      setBusy(false);
      setError("We couldn't set up your company. Please try again.");
      return;
    }
    await refresh();
    setBusy(false);
    submitting.current = false;
    onDone();
  }

  return (
    <AuthShell
      title="Set up your company"
      subtitle="Just a couple of details and your team can start tracking time."
      showHistoryNav={false}
    >
      <AuthError message={error} />
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="org" className="text-[12px]">
            Company name
          </Label>
          <Input id="org" value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Acme Inc." />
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
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Continue
        </Button>
      </form>
    </AuthShell>
  );
}

/** Step 2 — optional. Invitations use simple defaults: Member, Main Workspace, no team. */
function InviteStep() {
  const navigate = useNavigate();
  const { activeOrganization, activeWorkspace } = useOrganization();
  const [emails, setEmails] = useState<string[]>(["", ""]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<IssuedInvitation[]>([]);

  const goToApp = () => void navigate({ to: "/dashboard", replace: true });

  async function sendInvites() {
    const list = emails.map((e) => e.trim()).filter(Boolean);
    if (!list.length) return goToApp();
    if (list.some((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))) {
      setError("One of the email addresses doesn't look right.");
      return;
    }
    if (!activeOrganization) {
      setError("Your company is still being set up. Try again in a moment.");
      return;
    }
    setError(null);
    setBusy(true);
    const created: IssuedInvitation[] = [];
    for (const email of list) {
      try {
        created.push(
          await createInvitation({
            organizationId: activeOrganization.id,
            email,
            role: "member",
            employmentType: "employee",
            jobTitle: "",
            workspaceIds: activeWorkspace ? [activeWorkspace.id] : [],
            teamIds: [],
          }),
        );
      } catch {
        setError(`We couldn't create an invitation for ${email}.`);
      }
    }
    setBusy(false);
    setIssued(created);
  }

  if (issued.length) {
    return (
      <AuthShell
        title="Share these invitation links"
        subtitle="Send each link to the person it belongs to. Links expire in 7 days."
        showHistoryNav={false}
      >
        <div className="space-y-3">
          {issued.map((inv) => (
            <InvitationLink key={inv.email} token={inv.token} email={inv.email} />
          ))}
          <Button className="w-full" onClick={goToApp}>
            Go to my dashboard
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Invite your teammates"
      subtitle={
        activeOrganization
          ? `Add the people who will work in ${activeOrganization.name}.`
          : "Add the people who will work with you."
      }
      showHistoryNav={false}
    >
      <AuthError message={error} />
      <div className="space-y-3">
        {emails.map((value, index) => (
          <div key={index} className="flex items-center gap-2">
            <Input
              type="email"
              value={value}
              placeholder="teammate@company.com"
              onChange={(e) =>
                setEmails((prev) => prev.map((v, i) => (i === index ? e.target.value : v)))
              }
            />
            {emails.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 w-9 shrink-0 p-0"
                aria-label="Remove this email"
                onClick={() => setEmails((prev) => prev.filter((_, i) => i !== index))}
              >
                <X className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8"
          onClick={() => setEmails((prev) => [...prev, ""])}
        >
          <Plus className="mr-1 h-3.5 w-3.5" /> Add another
        </Button>

        <Button className="w-full" disabled={busy} onClick={() => void sendInvites()}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Create invitations
        </Button>
        <button
          type="button"
          className="w-full text-[12px] text-muted-foreground hover:text-foreground"
          onClick={goToApp}
        >
          Skip for now
        </button>
      </div>
    </AuthShell>
  );
}
