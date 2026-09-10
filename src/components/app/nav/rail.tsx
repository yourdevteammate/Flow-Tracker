import { Moon, Sun } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useTheme } from "@/lib/theme";
import type { NavSection } from "./nav-config";

/** Sun/moon toggle pinned to the bottom of the far-left rail. */
function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={toggle}
          className="mt-auto flex h-10 w-10 items-center justify-center rounded text-sidebar-foreground transition-colors hover:bg-accent"
        >
          {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Slim always-visible icon rail. Selecting an icon opens its panel; it never
 * navigates on its own, so nothing about the pages themselves changes.
 */
export function NavRail({
  sections,
  activeSection,
  selected,
  onSelect,
  orgInitials,
}: {
  sections: NavSection[];
  activeSection: string | null;
  selected: string;
  onSelect: (key: string) => void;
  orgInitials: string;
}) {
  return (
    <div className="flex w-[56px] shrink-0 flex-col items-center gap-1 border-r border-sidebar-border bg-sidebar py-2">
      <div className="mb-1 flex h-7 w-7 items-center justify-center rounded bg-primary text-[11px] font-bold text-primary-foreground">
        {orgInitials}
      </div>
      {sections.map((section) => {
        const Icon = section.icon;
        const isActive = activeSection === section.key;
        const isSelected = selected === section.key;
        return (
          <Tooltip key={section.key}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={section.label}
                aria-current={isActive ? "page" : undefined}
                onClick={() => onSelect(section.key)}
                className={cn(
                  "flex h-10 w-10 flex-col items-center justify-center gap-0.5 rounded text-sidebar-foreground transition-colors",
                  isActive || isSelected
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "hover:bg-accent",
                )}
              >
                <Icon className="h-[18px] w-[18px]" />
                <span className="max-w-full truncate text-[9px] leading-none">{section.label}</span>
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">{section.label}</TooltipContent>
          </Tooltip>
        );
      })}
      <ThemeToggle />
    </div>
  );
}
