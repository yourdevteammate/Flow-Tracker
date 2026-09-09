import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  BarChart3,
  Check,
  Clock3,
  FolderKanban,
  Menu,
  Play,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOptionalAuth } from "@/lib/auth/auth-context";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Chronoly — Time tracking for focused teams" },
      {
        name: "description",
        content: "Track time, manage projects, and understand team performance in one focused workspace.",
      },
      { property: "og:title", content: "Chronoly — Time tracking for focused teams" },
      {
        property: "og:description",
        content: "Track time, manage projects, and understand team performance in one focused workspace.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LandingPage,
});

const FEATURES = [
  {
    icon: Clock3,
    title: "Time that stays accurate",
    description: "Run a live timer or add time later. Every entry stays connected to the right project and task.",
  },
  {
    icon: FolderKanban,
    title: "Projects without the sprawl",
    description: "Plan work, assign owners, organize tasks, and keep delivery moving from one clear workspace.",
  },
  {
    icon: BarChart3,
    title: "Performance you can act on",
    description: "See utilization, billable hours, project cost, and profitability without rebuilding reports.",
  },
];

const WORKFLOW = [
  "Organize projects and tasks",
  "Track work in real time",
  "Review personal timesheets",
  "Understand team performance",
];

function LandingPage() {
  const isAuthenticated = useOptionalAuth()?.isAuthenticated ?? false;
  const [menuOpen, setMenuOpen] = useState(false);
  const appTarget = isAuthenticated ? "/dashboard" : "/signup";
  const appLabel = isAuthenticated ? "Open workspace" : "Get started";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5" aria-label="Chronoly home">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
              CH
            </span>
            <span className="text-base font-semibold">Chronoly</span>
          </Link>

          <nav className="hidden items-center gap-8 md:flex" aria-label="Main navigation">
            <a href="#product" className="text-sm text-muted-foreground transition-colors hover:text-foreground">Product</a>
            <a href="#workflow" className="text-sm text-muted-foreground transition-colors hover:text-foreground">How it works</a>
            <a href="#teams" className="text-sm text-muted-foreground transition-colors hover:text-foreground">For teams</a>
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            {!isAuthenticated ? (
              <Button asChild variant="ghost" size="sm"><Link to="/login">Sign in</Link></Button>
            ) : null}
            <Button asChild size="sm"><Link to={appTarget}>{appLabel}<ArrowRight className="ml-1 h-4 w-4" /></Link></Button>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
        {menuOpen ? (
          <nav className="border-t border-border px-5 py-4 md:hidden" aria-label="Mobile navigation">
            <div className="mx-auto flex max-w-7xl flex-col gap-1">
              {[["Product", "#product"], ["How it works", "#workflow"], ["For teams", "#teams"]].map(([label, href]) => (
                <a key={href} href={href} className="rounded-md px-3 py-2.5 text-sm hover:bg-accent" onClick={() => setMenuOpen(false)}>{label}</a>
              ))}
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-4">
                {!isAuthenticated ? <Button asChild variant="outline"><Link to="/login">Sign in</Link></Button> : <span />}
                <Button asChild><Link to={appTarget}>{appLabel}</Link></Button>
              </div>
            </div>
          </nav>
        ) : null}
      </header>

      <main>
        <section className="overflow-hidden border-b border-border">
          <div className="mx-auto grid max-w-7xl gap-14 px-5 pb-16 pt-20 lg:grid-cols-[0.88fr_1.12fr] lg:items-center lg:px-8 lg:pb-24 lg:pt-24">
            <div className="max-w-2xl">
              <div className="mb-6 inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium">
                <span className="h-2 w-2 rounded-full bg-success" /> Built for focused, accountable teams
              </div>
              <h1 className="text-4xl font-semibold leading-[1.08] sm:text-5xl lg:text-6xl">
                Every hour, project, and priority in one place.
              </h1>
              <p className="mt-6 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">
                Chronoly gives teams a clean way to track time, run projects, and understand where work is going—without adding more busywork.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg" className="h-11 px-5">
                  <Link to={appTarget}>{appLabel}<ArrowRight className="ml-2 h-4 w-4" /></Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="h-11 px-5">
                  <a href="#product"><Play className="mr-2 h-4 w-4" />See the product</a>
                </Button>
              </div>
              <p className="mt-4 text-xs text-muted-foreground">Set up your workspace in minutes. No credit card required.</p>
            </div>

            <ProductPreview />
          </div>
        </section>

        <section id="product" className="scroll-mt-20 border-b border-border bg-surface py-20">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase text-primary">One connected workspace</p>
              <h2 className="mt-3 text-3xl font-semibold sm:text-4xl">Know what is moving—and what is not.</h2>
              <p className="mt-4 text-base leading-7 text-muted-foreground">Chronoly connects daily work to the numbers that matter, so everyone sees the same picture.</p>
            </div>
            <div className="mt-12 grid gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, description }) => (
                <article key={title} className="bg-background p-7 lg:p-8">
                  <span className="flex h-10 w-10 items-center justify-center rounded-md bg-primary-soft text-primary"><Icon className="h-5 w-5" /></span>
                  <h3 className="mt-6 text-lg font-semibold">{title}</h3>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="workflow" className="scroll-mt-20 border-b border-border py-20">
          <div className="mx-auto grid max-w-7xl gap-12 px-5 lg:grid-cols-2 lg:items-center lg:px-8">
            <div>
              <p className="text-xs font-semibold uppercase text-primary">A simpler working rhythm</p>
              <h2 className="mt-3 max-w-xl text-3xl font-semibold sm:text-4xl">From planned work to useful insight.</h2>
              <p className="mt-4 max-w-xl text-base leading-7 text-muted-foreground">Keep the workflow familiar for your team while giving leaders a reliable view of progress and capacity.</p>
            </div>
            <ol className="divide-y divide-border border-y border-border">
              {WORKFLOW.map((item, index) => (
                <li key={item} className="flex items-center gap-5 py-5">
                  <span className="font-mono text-xs text-primary">0{index + 1}</span>
                  <span className="text-base font-medium">{item}</span>
                  <Check className="ml-auto h-4 w-4 text-success" />
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="teams" className="scroll-mt-20 bg-foreground py-20 text-background">
          <div className="mx-auto grid max-w-7xl gap-10 px-5 lg:grid-cols-[1fr_auto] lg:items-end lg:px-8">
            <div className="max-w-3xl">
              <div className="mb-5 flex gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-md bg-background/10"><Users className="h-4 w-4" /></span>
                <span className="flex h-9 w-9 items-center justify-center rounded-md bg-background/10"><ShieldCheck className="h-4 w-4" /></span>
              </div>
              <h2 className="text-3xl font-semibold sm:text-4xl">Give your team clarity. Keep control where it belongs.</h2>
              <p className="mt-4 max-w-2xl text-base leading-7 text-background/70">Structured roles, private time data, secure workspaces, and team-level organization help growing companies move with confidence.</p>
            </div>
            <Button asChild size="lg" variant="secondary" className="h-11 px-5">
              <Link to={appTarget}>{appLabel}<ArrowRight className="ml-2 h-4 w-4" /></Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-background">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <div className="flex items-center gap-2"><span className="font-semibold text-foreground">Chronoly</span><span>Time and work, understood.</span></div>
          <div className="flex items-center gap-5"><Link to="/login" className="hover:text-foreground">Sign in</Link><Link to="/signup" className="hover:text-foreground">Create account</Link></div>
        </div>
      </footer>
    </div>
  );
}

function ProductPreview() {
  const rows = [
    { name: "Website refresh", person: "Maya", hours: "24h 18m", width: "78%", tone: "bg-primary" },
    { name: "Mobile onboarding", person: "Noah", hours: "17h 42m", width: "58%", tone: "bg-chart-2" },
    { name: "Q3 campaign", person: "Ari", hours: "12h 05m", width: "41%", tone: "bg-chart-3" },
  ];
  return (
    <div className="relative mx-auto w-full max-w-2xl">
      <div className="overflow-hidden rounded-lg border border-border bg-surface shadow-xl">
        <div className="flex h-11 items-center justify-between border-b border-border px-4">
          <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-success" /><span className="text-xs font-medium">Workspace overview</span></div>
          <span className="text-[11px] text-muted-foreground">This week</span>
        </div>
        <div className="grid grid-cols-3 gap-px border-b border-border bg-border">
          {[["Tracked", "86h 32m"], ["Billable", "72h 10m"], ["Utilization", "83%"]].map(([label, value]) => (
            <div key={label} className="bg-surface p-4 sm:p-5"><div className="text-[10px] text-muted-foreground sm:text-xs">{label}</div><div className="mt-1 text-base font-semibold sm:text-xl">{value}</div></div>
          ))}
        </div>
        <div className="p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between"><span className="text-xs font-semibold">Active projects</span><span className="text-[10px] text-muted-foreground">3 on track</span></div>
          <div className="space-y-4">
            {rows.map((row) => (
              <div key={row.name} className="grid grid-cols-[1fr_auto] gap-3">
                <div className="min-w-0"><div className="flex items-center justify-between gap-3 text-xs"><span className="truncate font-medium">{row.name}</span><span className="shrink-0 text-muted-foreground">{row.person}</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${row.tone}`} style={{ width: row.width }} /></div></div>
                <span className="w-14 text-right font-mono text-[10px] sm:text-xs">{row.hours}</span>
              </div>
            ))}
          </div>
          <div className="mt-5 flex items-center gap-3 rounded-md border border-border bg-background p-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-success text-success-foreground"><Play className="h-3.5 w-3.5 fill-current" /></span>
            <div className="min-w-0 flex-1"><div className="truncate text-xs font-medium">Homepage wireframes</div><div className="text-[10px] text-muted-foreground">Website refresh</div></div>
            <span className="font-mono text-sm font-medium">01:42:18</span>
          </div>
        </div>
      </div>
    </div>
  );
}