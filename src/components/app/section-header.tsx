import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDuration } from "@/lib/format";

export function SectionHeader({
  name,
  taskCount,
  trackedSeconds,
  collapsed,
  canRename,
  pending,
  onToggle,
  onRename,
  onDelete,
}: {
  id: string | null;
  name: string;
  taskCount: number;
  trackedSeconds: number;
  collapsed: boolean;
  canRename: boolean;
  pending: boolean;
  onToggle: () => void;
  onRename: (name: string) => Promise<unknown>;
  onDelete?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const saving = useRef(false);

  useEffect(() => setValue(name), [name]);

  const save = async () => {
    if (saving.current) return;
    const next = value.trim();
    if (!next || next === name) {
      setValue(name);
      setEditing(false);
      return;
    }
    saving.current = true;
    try {
      await onRename(next);
      setEditing(false);
    } finally {
      saving.current = false;
    }
  };

  return (
    <div className="group sticky left-0 flex h-11 w-full items-center gap-2 px-3 text-[14px] font-semibold hover:bg-muted/40">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onToggle}
        className="h-7 w-7 shrink-0"
        aria-label={`${collapsed ? "Expand" : "Collapse"} ${name}`}
        aria-expanded={!collapsed}
      >
        {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </Button>
      {editing ? (
        <Input
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => void save()}
          onKeyDown={(event) => {
            if (event.key === "Enter") void save();
            if (event.key === "Escape") {
              setValue(name);
              setEditing(false);
            }
          }}
          disabled={pending}
          aria-label={`Rename ${name} section`}
          className="h-8 max-w-64 text-[14px] font-semibold"
        />
      ) : canRename ? (
        <button
          type="button"
          onClick={() => setEditing(true)}
          title="Click to rename"
          className="min-w-0 truncate rounded px-1 text-left underline decoration-dotted decoration-muted-foreground/40 underline-offset-4 hover:decoration-primary"
        >
          {name}
        </button>
      ) : (
        <span className="truncate">{name}</span>
      )}
      {!editing && canRename ? (
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 opacity-50 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          onClick={() => setEditing(true)}
          aria-label={`Rename ${name} section`}
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
      ) : null}
      {!editing && onDelete ? (
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 text-destructive opacity-50 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          onClick={onDelete}
          aria-label={`Delete ${name} section`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      ) : null}
      <span className="text-[12px] font-normal text-muted-foreground">{taskCount}</span>
      <span
        className="ml-2 font-mono text-[12px] font-normal tabular-nums text-muted-foreground"
        title="Your tracked time in this section"
      >
        {formatDuration(trackedSeconds)}
      </span>
    </div>
  );
}
