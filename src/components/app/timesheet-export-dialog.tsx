import { useEffect, useState } from "react";
import { CalendarIcon, Download, Loader2 } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { fetchTimeExport, toISODate } from "@/lib/time/api";
import {
  EXPORT_COLUMNS,
  addDays,
  daysBetween,
  rangeFor,
  validateRange,
  type RangePreset,
  buildCsv,
  entryRow,
  groupEntries,
  hours,
  totals,
  weekGrids,
  weekOf,
  type ExportEntry,
  type ExportGroupBy,
} from "@/lib/time/export";

type Preset = RangePreset;
type Format = "pdf" | "xlsx" | "csv" | "sheets";

export interface ExportPerson {
  membershipId: string;
  name: string;
}

const isoToDate = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y!, m! - 1, d!); };
const pretty = (iso: string) => isoToDate(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const fmtH = (s: number) => hours(s).toFixed(2);

export function TimesheetExportDialog({
  open,
  onOpenChange,
  workspaceId,
  weekStart,
  people,
  allowPicker,
  organizationName,
  workspaceName,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  workspaceId: string | null;
  weekStart: number;
  people: ExportPerson[];
  allowPicker: boolean;
  organizationName: string;
  workspaceName: string;
}) {
  const [preset, setPreset] = useState<Preset>("this_week");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [groupBy, setGroupBy] = useState<ExportGroupBy>("week");
  const [format, setFormat] = useState<Format>("pdf");
  const [person, setPerson] = useState<string>("all");
  const [busy, setBusy] = useState(false);
  const [nDays, setNDays] = useState(15);
  const [calOpen, setCalOpen] = useState(false);

  useEffect(() => {
    if (preset === "custom") return;
    const [f, t] = rangeFor(preset, toISODate(new Date()), weekStart, nDays);
    setFrom(f);
    setTo(t);
  }, [preset, weekStart, nDays]);

  const rangeError = validateRange(from, to);

  useEffect(() => {
    if (open) setPerson(allowPicker ? "all" : (people[0]?.membershipId ?? "all"));
  }, [open, allowPicker, people]);

  const run = async () => {
    if (!workspaceId) return;
    if (rangeError) { toast.error(rangeError); return; }
    const selected = person === "all" ? people : people.filter((p) => p.membershipId === person);
    if (selected.length === 0) { toast.error("No one to export"); return; }
    setBusy(true);
    try {
      const data = await fetchTimeExport({
        workspaceId,
        membershipIds: selected.map((p) => p.membershipId),
        fromDate: from,
        toDate: to,
      });
      const nameOf = new Map(people.map((p) => [p.membershipId, p.name]));
      const entries: ExportEntry[] = data.entries.map((e) => ({
        id: e.id,
        person: nameOf.get(e.membershipId) ?? "Unknown",
        date: e.entryDate,
        project: e.projectName ?? "",
        client: (e.projectId && data.clientByProject.get(e.projectId)) || "",
        task: e.taskTitle ?? "",
        description: e.description ?? "",
        startedAt: e.startedAt,
        endedAt: e.endedAt,
        seconds: e.durationSeconds,
        billable: e.billable,
        status: e.approvalStatus,
      }));
      if (entries.length === 0) {
        toast.info("No time recorded in this range");
        return;
      }
      const who = selected.length === 1 ? selected[0]!.name : "Team";
      const base = `timesheet-${who.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${from}-to-${to}`;
      const meta = { who, from, to, organizationName, workspaceName };

      if (format === "csv") {
        downloadBlob(new Blob([buildCsv(entries, weekStart)], { type: "text/csv;charset=utf-8" }), `${base}.csv`);
      } else if (format === "xlsx" || format === "sheets") {
        const blob = await buildXlsx(entries, groupBy, weekStart, meta);
        downloadBlob(blob, `${base}.xlsx`);
        if (format === "sheets")
          toast.success("Downloaded for Google Sheets", {
            description: "In Google Sheets choose File → Import → Upload and pick this file.",
            duration: 9000,
          });
      } else {
        const sheetStatus = (membershipId: string, wk: string) =>
          data.timesheetStatus.get(`${membershipId}:${wk}`) ?? "draft";
        const weekStatuses = selected.flatMap((p) =>
          [...new Set(data.entries.filter((e) => e.membershipId === p.membershipId).map((e) => weekOf(e.entryDate, weekStart)))]
            .sort()
            .map((wk) => ({ person: p.name, week: wk, status: sheetStatus(p.membershipId, wk) })),
        );
        const blob = await buildPdf(entries, groupBy, weekStart, meta, weekStatuses);
        downloadBlob(blob, `${base}.pdf`);
      }
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>Download timesheet</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          {allowPicker ? (
            <div className="space-y-1.5">
              <Label className="text-[12px]">Person</Label>
              <Select value={person} onValueChange={setPerson}>
                <SelectTrigger className="h-8 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Whole team</SelectItem>
                  {people.map((p) => (
                    <SelectItem key={p.membershipId} value={p.membershipId}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label className="text-[12px]">Date range</Label>
            <Select value={preset} onValueChange={(v) => setPreset(v as Preset)}>
              <SelectTrigger className="h-8 text-[13px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="this_week">This week</SelectItem>
                <SelectItem value="last_week">Last week</SelectItem>
                <SelectItem value="last_7">Last 7 days</SelectItem>
                <SelectItem value="last_15">Last 15 days</SelectItem>
                <SelectItem value="last_30">Last 30 days</SelectItem>
                <SelectItem value="this_month">This month</SelectItem>
                <SelectItem value="last_month">Last month</SelectItem>
                <SelectItem value="last_n">Last … days</SelectItem>
                <SelectItem value="custom">Custom range</SelectItem>
              </SelectContent>
            </Select>
            {preset === "last_n" ? (
              <div className="flex items-center gap-2 text-[13px]">
                <span>Last</span>
                <Input type="number" min={1} max={366} aria-label="Number of days" value={nDays} className="h-8 w-20 text-[13px]"
                  onChange={(e) => setNDays(Math.min(366, Math.max(1, Number(e.target.value) || 1)))} />
                <span>days</span>
              </div>
            ) : null}
            <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
              <Input type="date" aria-label="From" value={from} className="h-8 text-[13px]"
                onChange={(e) => { setPreset("custom"); setFrom(e.target.value); }} />
              <Input type="date" aria-label="To" value={to} className="h-8 text-[13px]"
                onChange={(e) => { setPreset("custom"); setTo(e.target.value); }} />
              <Popover open={calOpen} onOpenChange={setCalOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="h-8 w-8 p-0" aria-label="Pick range on calendar">
                    <CalendarIcon className="h-3.5 w-3.5" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="end">
                  <Calendar
                    mode="range"
                    numberOfMonths={2}
                    {...(from ? { defaultMonth: isoToDate(from) } : {})}
                    selected={from ? { from: isoToDate(from), ...(to ? { to: isoToDate(to) } : {}) } : undefined}
                    onSelect={(r) => {
                      setPreset("custom");
                      setFrom(r?.from ? toISODate(r.from) : "");
                      setTo(r?.to ? toISODate(r.to) : r?.from ? toISODate(r.from) : "");
                    }}
                    className="p-3 pointer-events-auto"
                  />
                </PopoverContent>
              </Popover>
            </div>
            <p className={rangeError ? "text-[12px] text-destructive" : "text-[12px] text-muted-foreground"}>
              {rangeError ?? `${pretty(from)} – ${pretty(to)} · ${daysBetween(from, to)} day${daysBetween(from, to) === 1 ? "" : "s"}`}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label className="text-[12px]">Group by</Label>
              <Select value={groupBy} onValueChange={(v) => setGroupBy(v as ExportGroupBy)}>
                <SelectTrigger className="h-8 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="week">Week</SelectItem>
                  <SelectItem value="day">Day</SelectItem>
                  <SelectItem value="project">Project</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">Format</Label>
              <Select value={format} onValueChange={(v) => setFormat(v as Format)}>
                <SelectTrigger className="h-8 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="pdf">PDF</SelectItem>
                  <SelectItem value="xlsx">Excel (.xlsx)</SelectItem>
                  <SelectItem value="csv">CSV</SelectItem>
                  <SelectItem value="sheets">Google Sheets</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="sm" onClick={() => void run()} disabled={busy || !!rangeError}>
            {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1.5 h-3.5 w-3.5" />}
            Download
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface Meta {
  who: string;
  from: string;
  to: string;
  organizationName: string;
  workspaceName: string;
}

async function buildXlsx(entries: ExportEntry[], groupBy: ExportGroupBy, weekStart: number, meta: Meta) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Time entries");
  ws.addRow([`Timesheet — ${meta.who}`]).font = { bold: true, size: 14 };
  ws.addRow([`${meta.organizationName} · ${meta.workspaceName}`]);
  ws.addRow([`${meta.from} to ${meta.to}`, `Generated ${new Date().toLocaleString()}`]);
  ws.addRow([]);
  const header = ws.addRow([...EXPORT_COLUMNS]);
  header.font = { bold: true };
  for (const g of groupEntries(entries, groupBy, weekStart)) {
    ws.addRow([g.label]).font = { bold: true, italic: true };
    const first = ws.rowCount + 1;
    for (const e of g.entries) ws.addRow(entryRow(e, weekStart));
    const last = ws.rowCount;
    const sub = ws.addRow(["Subtotal"]);
    sub.getCell(10).value = { formula: `SUM(J${first}:J${last})`, result: hours(g.seconds) };
    sub.font = { bold: true };
  }
  const t = totals(entries);
  ws.addRow([]);
  const gt = ws.addRow(["Grand total"]);
  gt.getCell(10).value = hours(t.seconds);
  gt.font = { bold: true };
  ws.columns.forEach((c, i) => (c.width = [18, 12, 12, 22, 18, 26, 30, 8, 8, 8, 9, 11][i] ?? 12));

  const sum = wb.addWorksheet("Summary");
  sum.addRow(["Project", "Hours"]).font = { bold: true };
  for (const p of t.byProject) sum.addRow([p.project, hours(p.seconds)]);
  sum.addRow([]);
  sum.addRow(["Billable", hours(t.billableSeconds)]);
  sum.addRow(["Non-billable", hours(t.nonBillableSeconds)]);
  sum.addRow(["Total", hours(t.seconds)]).font = { bold: true };
  sum.getColumn(1).width = 30;

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

async function buildPdf(
  entries: ExportEntry[],
  groupBy: ExportGroupBy,
  weekStart: number,
  meta: Meta,
  weekStatuses: { person: string; week: string; status: string }[],
) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const t = totals(entries);
  doc.setFontSize(18);
  doc.text(`Timesheet — ${meta.who}`, 40, 46);
  doc.setFontSize(10);
  doc.text(`${meta.organizationName} · ${meta.workspaceName}`, 40, 64);
  doc.text(`${meta.from} to ${meta.to}   ·   Generated ${new Date().toLocaleString()}`, 40, 78);
  doc.text(
    `Total ${fmtH(t.seconds)} h   ·   Billable ${fmtH(t.billableSeconds)} h   ·   Non-billable ${fmtH(t.nonBillableSeconds)} h`,
    40,
    96,
  );

  type WithTable = typeof doc & { lastAutoTable?: { finalY: number } };
  const y = () => ((doc as WithTable).lastAutoTable?.finalY ?? 100) + 18;

  autoTable(doc, {
    startY: 110,
    head: [["Person", "Week", "Timesheet status"]],
    body: weekStatuses.map((w) => [w.person, `${w.week} – ${addDays(w.week, 6)}`, w.status]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [40, 40, 40] },
  });

  for (const g of weekGrids(entries, weekStart)) {
    autoTable(doc, {
      startY: y(),
      head: [[`Week of ${g.weekStart}`, ...g.days.map((d) => d.slice(5)), "Total"]],
      body: [
        ...g.rows.map((r) => [r.label, ...r.perDay.map((s) => (s ? fmtH(s) : "")), fmtH(r.seconds)]),
        ["Total", ...g.dayTotals.map((s) => (s ? fmtH(s) : "")), fmtH(g.seconds)],
      ],
      styles: { fontSize: 8 },
      headStyles: { fillColor: [70, 70, 70] },
    });
  }

  doc.addPage();
  let firstOnPage = true;
  for (const g of groupEntries(entries, groupBy, weekStart)) {
    const startY = firstOnPage ? 40 : y();
    firstOnPage = false;
    autoTable(doc, {
      startY,
      head: [[{ content: `${g.label}  ·  ${fmtH(g.seconds)} h`, colSpan: EXPORT_COLUMNS.length }], [...EXPORT_COLUMNS]],
      body: g.entries.map((e) => entryRow(e, weekStart).map(String)),
      styles: { fontSize: 7 },
      headStyles: { fillColor: [40, 40, 40] },
    });
  }

  autoTable(doc, {
    startY: y(),
    head: [["Project", "Hours"]],
    body: [...t.byProject.map((p) => [p.project, fmtH(p.seconds)]), ["Grand total", fmtH(t.seconds)]],
    styles: { fontSize: 8 },
    tableWidth: 300,
  });

  let sy = y() + 30;
  if (sy > doc.internal.pageSize.getHeight() - 60) {
    doc.addPage();
    sy = 80;
  }
  doc.setFontSize(9);
  doc.line(40, sy, 260, sy);
  doc.line(320, sy, 540, sy);
  doc.text("Employee signature / date", 40, sy + 12);
  doc.text("Approver signature / date", 320, sy + 12);

  return doc.output("blob");
}
