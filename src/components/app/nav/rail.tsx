import { Link } from "@tanstack/react-router";
import { LogOut, Moon, Settings, Sun } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/lib/theme";
import { useIdentity } from "../workspace";
import { UserAvatar } from "../common";
import { useSignOut } from "@/lib/auth/use-sign-out";
import type { NavSection } from "./nav-config";

/** Sun/moon toggle pinned to the bottom of the far-left rail. */
function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          onClick={toggle}
          className="mt-auto h-10 w-10 rounded-md text-sidebar-foreground"
        >
          {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </Button>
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
  const identity = useIdentity();
  const signOut = useSignOut();
  return (
    <div className="glass-surface flex w-[64px] shrink-0 flex-col items-center gap-1.5 border-r border-sidebar-border py-2.5">
      <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-md border border-primary/20 bg-primary-soft font-display text-lg text-primary">
        {orgInitials}
      </div>
      {sections.map((section) => {
        const Icon = section.icon;
        const isActive = activeSection === section.key;
        const isSelected = selected === section.key;
        return (
          <Tooltip key={section.key}>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={section.label}
                aria-current={isActive ? "page" : undefined}
                onClick={() => onSelect(section.key)}
                className={cn(
                  "relative flex h-11 w-11 flex-col items-center justify-center gap-0.5 rounded-md text-sidebar-foreground transition-colors",
                  isActive || isSelected
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "hover:bg-accent",
                )}
              >
                <Icon className="h-[19px] w-[19px] stroke-[1.75]" />
                <span className="max-w-full truncate text-[9px] leading-none">{section.label}</span>
                {isActive ? <span className="absolute -left-1.5 h-5 w-0.5 rounded-full bg-primary" /> : null}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">{section.label}</TooltipContent>
          </Tooltip>
        );
      })}
      <ThemeToggle />
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger className="flex h-10 w-10 items-center justify-center rounded hover:bg-accent" aria-label="Account menu">
              <UserAvatar name={identity.name} size={24} />
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">Account</TooltipContent>
        </Tooltip>
        <DropdownMenuContent side="right" align="end" className="w-56">
          <DropdownMenuLabel className="min-w-0">
            <span className="block truncate text-[13px]">{identity.name}</span>
            <span className="block truncate text-[11px] font-normal text-muted-foreground">{identity.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to="/settings"><Settings /> Profile settings</Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void signOut()}>
            <LogOut /> Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
