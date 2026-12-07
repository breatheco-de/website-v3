import { ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import {
  planeStatusLabel,
  type CloudSyncPlane,
  type PlaneStatus,
} from "@/lib/cloudSyncPlanes";

function planeBadgeVariant(
  status: PlaneStatus,
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "ok":
      return "default";
    case "catching_up":
      return "secondary";
    case "behind":
    case "blocked":
    case "error":
    case "unavailable":
      return "destructive";
    case "off":
    case "local_only_expected":
      return "outline";
    default:
      return "outline";
  }
}

function planeBadgeClass(status: PlaneStatus): string | undefined {
  if (status === "off") {
    return "border-amber-500/50 text-amber-700 dark:text-amber-400";
  }
  if (status === "local_only_expected") {
    return "text-muted-foreground";
  }
  if (status === "behind" || status === "blocked") {
    return "bg-amber-600 hover:bg-amber-600 text-white border-transparent";
  }
  return undefined;
}

export function PlaneStatusBadge({
  status,
  testId,
}: {
  status: PlaneStatus;
  testId?: string;
}) {
  return (
    <Badge
      variant={planeBadgeVariant(status)}
      className={cn("text-xs shrink-0", planeBadgeClass(status))}
      data-testid={testId}
    >
      {planeStatusLabel(status)}
    </Badge>
  );
}

export default function PlaneCard({
  plane,
  open,
  onOpenChange,
  headerExtra,
  children,
}: {
  plane: CloudSyncPlane;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card data-testid={`card-plane-${plane.id}`}>
      <Collapsible open={open} onOpenChange={onOpenChange}>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base">{plane.title}</CardTitle>
                <PlaneStatusBadge status={plane.status} testId={`badge-plane-${plane.id}`} />
              </div>
              <CardDescription>{plane.blurb}</CardDescription>
              <p className="text-sm text-foreground" data-testid={`text-plane-summary-${plane.id}`}>
                {plane.summary}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {headerExtra}
              <CollapsibleTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  data-testid={`button-review-plane-${plane.id}`}
                >
                  Review
                  <ChevronDown
                    className={cn("h-3.5 w-3.5 ml-1 transition-transform", open && "rotate-180")}
                  />
                </Button>
              </CollapsibleTrigger>
            </div>
          </div>
        </CardHeader>
        <CollapsibleContent>
          <CardContent
            className="pt-0 space-y-3 border-t border-border"
            data-testid={`drill-plane-${plane.id}`}
          >
            <div className="pt-3">{children}</div>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
