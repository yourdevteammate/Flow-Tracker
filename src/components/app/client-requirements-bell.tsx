import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { fetchMyNewRequirements } from "@/lib/client-requirements/api";
import { fetchMyStatusDrafts } from "@/lib/status-emails/api";

/** Alerts project owners to new client requirements waiting for review. */
export function ClientRequirementsBell() {
  const query = useQuery({ queryKey: ["my-new-client-requirements"], queryFn: fetchMyNewRequirements, refetchInterval: 5 * 60 * 1000 });
  const items = query.data ?? [];
  const draftsQuery = useQuery({ queryKey: ["my-status-drafts"], queryFn: fetchMyStatusDrafts, refetchInterval: 5 * 60 * 1000 });
  const drafts = draftsQuery.data ?? [];
  const total = items.reduce((n, i) => n + i.count, 0) + drafts.reduce((n, i) => n + i.count, 0);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-8 w-8 shrink-0" aria-label={total ? `${total} new client requirements` : "Notifications"}>
          <Bell className="h-4 w-4" />
          {total ? (
            <span className="absolute -right-0.5 -top-0.5 rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground">{total > 99 ? "99+" : total}</span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-2">
        <div className="px-1 pb-1 text-[12px] font-medium">Notifications</div>
        {items.length === 0 && drafts.length === 0 ? <p className="px-1 py-2 text-[12px] text-muted-foreground">Nothing new.</p> : null}
        <ul className="space-y-0.5">
          {items.map((i) => (
            <li key={i.projectId}>
              <Link to="/projects/$id" params={{ id: i.projectId }} search={{ tab: "requirements" }}
                className="block rounded-md px-2 py-1.5 text-[12px] hover:bg-muted">
                {i.count} new client requirement{i.count === 1 ? "" : "s"} in <span className="font-medium">{i.projectName}</span>
              </Link>
            </li>
          ))}
          {drafts.map((d) => (
            <li key={`d-${d.projectId}`}>
              <Link to="/projects/$id" params={{ id: d.projectId }} search={{ tab: "client-updates" }}
                className="block rounded-md px-2 py-1.5 text-[12px] hover:bg-muted">
                {d.count} client email draft{d.count === 1 ? "" : "s"} to review in <span className="font-medium">{d.projectName}</span>
              </Link>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
