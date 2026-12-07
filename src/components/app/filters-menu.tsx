import type { ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * The single "Filters" button every page uses. Page filter controls are passed
 * as children and stacked inside the popover at full width.
 */
export function FiltersMenu({
  children,
  activeCount = 0,
  onReset,
  className,
}: {
  children: ReactNode;
  activeCount?: number;
  onReset?: () => void;
  className?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className={cn("h-8 gap-1.5 text-[12px]", className)}>
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Filters
          {activeCount > 0 ? (
            <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 text-primary-foreground">
              {activeCount}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[12px] font-medium">Filters</span>
          {onReset && activeCount > 0 ? (
            <button type="button" className="text-[11px] text-muted-foreground hover:text-foreground" onClick={onReset}>
              Reset
            </button>
          ) : null}
        </div>
        <div className="flex max-h-[70vh] flex-col gap-2 overflow-y-auto [&_button[role=combobox]]:w-full! [&_input]:w-full! [&>button]:w-full! [&>button]:justify-start">
          {children}
        </div>
      </PopoverContent>
    </Popover>
  );
}
