import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Panel } from "./common";
import { useDesktopPrefs, useIsDesktopApp } from "./desktop-shell";
import {
  DESKTOP_EVENTS, checkForDesktopUpdate, desktopInfo, desktopListen, getAutostart, setAutostart,
} from "@/lib/desktop/bridge";
import { DEFAULT_SHORTCUT, IDLE_MINUTE_CHOICES } from "@/lib/desktop/logic";

/** Settings → Desktop app. Shown only inside the desktop app. */
export function DesktopSettingsPanel() {
  const desktop = useIsDesktopApp();
  return desktop ? <Inner /> : null;
}

function Inner() {
  const [prefs, setPrefs] = useDesktopPrefs();
  const [autostart, setAuto] = useState<boolean | null>(null);
  const [version, setVersion] = useState("");
  const [updateReady, setUpdateReady] = useState<string | null>(null);
  const [shortcut, setShortcut] = useState(prefs.shortcut);
  const [checking, setChecking] = useState(false);
  useEffect(() => setShortcut(prefs.shortcut), [prefs.shortcut]);
  useEffect(() => {
    void getAutostart().then((v) => setAuto(v ?? false)).catch(() => setAuto(false));
    void desktopInfo().then((i) => {
      setVersion(i?.version ?? "");
      setUpdateReady(i?.updateReady ?? null);
    });
    const off = desktopListen<string>(DESKTOP_EVENTS.updateReady, (v) => setUpdateReady(v));
    return () => { void off.then((f) => f()); };
  }, []);

  const row = "flex items-center justify-between gap-3 text-[13px]";
  return (
    <Panel title="Desktop app" bodyClassName="space-y-3 p-3">
      <div className={row}>
        <span>Open Flow Tracker when my computer starts</span>
        <Switch checked={Boolean(autostart)} disabled={autostart == null}
          onCheckedChange={(v) => setAutostart(v).then((r) => setAuto(r ?? v)).catch((e: Error) => toast.error(e.message))} />
      </div>
      <div className={row}>
        <span>Ask about time away from the computer after</span>
        <Select value={String(prefs.idleMinutes)} onValueChange={(v) => setPrefs({ ...prefs, idleMinutes: Number(v) })}>
          <SelectTrigger className="h-7 w-32 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            {IDLE_MINUTE_CHOICES.map((m) => (
              <SelectItem key={m} value={String(m)}>{m === 0 ? "Never" : `${m} minutes`}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className={row}>
        <span>Start / stop timer shortcut</span>
        <div className="flex items-center gap-2">
          <Input className="h-7 w-56 text-xs" value={shortcut} placeholder="None" aria-label="Timer shortcut"
            onChange={(e) => setShortcut(e.target.value)}
            onBlur={() => { if (shortcut.trim() !== prefs.shortcut) setPrefs({ ...prefs, shortcut: shortcut.trim() }); }} />
          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setPrefs({ ...prefs, shortcut: DEFAULT_SHORTCUT })}>Reset</Button>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">CommandOrControl means Cmd on Mac and Ctrl on Windows. Leave empty to turn it off.</p>
      {([
        ["notifyRequirements", "Notify me about new client requirements"],
        ["notifyDrafts", "Notify me when a client update email is drafted"],
        ["notifyLongTimer", "Warn me before a timer stops at 6 hours"],
      ] as const).map(([k, label]) => (
        <div key={k} className={row}>
          <span>{label}</span>
          <Switch checked={prefs[k]} onCheckedChange={(v) => setPrefs({ ...prefs, [k]: v })} />
        </div>
      ))}
      <div className={row}>
        <span className="text-muted-foreground">Version {version || "…"}</span>
        <Button size="sm" variant="outline" className="h-7 text-xs" disabled={checking}
          onClick={() => {
            setChecking(true);
            checkForDesktopUpdate()
              .then((v) => {
                setUpdateReady(v);
                toast.success(v ? `Flow Tracker ${v} downloaded. Fully quit and reopen to finish.` : "You're on the latest version.");
              })
              .catch(() => toast.error("Couldn't check for updates"))
              .finally(() => setChecking(false));
          }}>
          {checking ? "Checking…" : "Check for updates"}
        </Button>
      </div>
      {updateReady && (
        <p className="text-[11px] text-muted-foreground">
          Update {updateReady} downloaded — finish on next full launch. Choose Quit Flow Tracker in the tray, then reopen it.
        </p>
      )}
    </Panel>
  );
}
