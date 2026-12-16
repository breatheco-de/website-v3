import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleButtonBar, ToggleButtonBarTrigger } from "@/components/ui/toggle-button-bar";

export type EvalOutcomeFilterValue = "all" | "pass" | "fail" | "unsafe_fail";
export type EvalGradeSetValue = "all" | "real" | "fixtures" | "unexpected";
export type EvalSortValue = "newest" | "worst";

export type EvalListFilterDims = {
  outcome: EvalOutcomeFilterValue;
  gradeSet: EvalGradeSetValue;
  skill: string;
  agentId: string;
  sort: EvalSortValue;
};

export const DEFAULT_EVAL_LIST_FILTERS: EvalListFilterDims = {
  outcome: "all",
  gradeSet: "all",
  skill: "",
  agentId: "",
  sort: "newest",
};

const ALL = "__all__";

export function countActiveEvalFilters(filters: EvalListFilterDims): number {
  let n = 0;
  if (filters.outcome !== "all") n += 1;
  if (filters.gradeSet !== "all") n += 1;
  if (filters.skill) n += 1;
  if (filters.agentId) n += 1;
  if (filters.sort !== "newest") n += 1;
  return n;
}

export function EvalListFiltersDialog({
  open,
  onOpenChange,
  filters,
  skills,
  agents,
  onApply,
  onClear,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: EvalListFilterDims;
  skills: string[];
  agents: string[];
  onApply: (next: EvalListFilterDims) => void;
  onClear: () => void;
}) {
  const [draft, setDraft] = useState<EvalListFilterDims>(filters);

  useEffect(() => {
    if (open) setDraft(filters);
  }, [open, filters]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="dialog-eval-filters">
        <DialogHeader>
          <DialogTitle>Filters</DialogTitle>
          <DialogDescription>
            Narrow results after a harness ingest. Pass rate KPIs stay site-scoped.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="space-y-2">
            <Label>Outcome</Label>
            <ToggleButtonBar
              value={draft.outcome}
              onValueChange={(v) => {
                if (v === "all" || v === "pass" || v === "fail" || v === "unsafe_fail") {
                  setDraft((d) => ({ ...d, outcome: v }));
                }
              }}
              listTestId="toggle-eval-filter-outcome"
              listClassName="flex flex-wrap"
            >
              <ToggleButtonBarTrigger value="all">All</ToggleButtonBarTrigger>
              <ToggleButtonBarTrigger value="pass">Pass</ToggleButtonBarTrigger>
              <ToggleButtonBarTrigger value="fail">Fail</ToggleButtonBarTrigger>
              <ToggleButtonBarTrigger value="unsafe_fail">Unsafe</ToggleButtonBarTrigger>
            </ToggleButtonBar>
          </div>

          <div className="space-y-2">
            <Label>Grade set</Label>
            <ToggleButtonBar
              value={draft.gradeSet}
              onValueChange={(v) => {
                if (v === "all" || v === "real" || v === "fixtures" || v === "unexpected") {
                  setDraft((d) => ({ ...d, gradeSet: v }));
                }
              }}
              listTestId="toggle-eval-filter-grade-set"
              listClassName="flex flex-wrap"
            >
              <ToggleButtonBarTrigger value="all">All</ToggleButtonBarTrigger>
              <ToggleButtonBarTrigger value="real">Real</ToggleButtonBarTrigger>
              <ToggleButtonBarTrigger value="fixtures">Fixtures</ToggleButtonBarTrigger>
              <ToggleButtonBarTrigger value="unexpected">Unexpected</ToggleButtonBarTrigger>
            </ToggleButtonBar>
          </div>

          <div className="space-y-2">
            <Label htmlFor="eval-filter-skill">Skill</Label>
            <Select
              value={draft.skill || ALL}
              onValueChange={(v) => setDraft((d) => ({ ...d, skill: v === ALL ? "" : v }))}
            >
              <SelectTrigger id="eval-filter-skill" data-testid="select-eval-filter-skill">
                <SelectValue placeholder="All skills" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All skills</SelectItem>
                {skills.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="eval-filter-agent">Agent</Label>
            <Select
              value={draft.agentId || ALL}
              onValueChange={(v) => setDraft((d) => ({ ...d, agentId: v === ALL ? "" : v }))}
            >
              <SelectTrigger id="eval-filter-agent" data-testid="select-eval-filter-agent">
                <SelectValue placeholder="All agents" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All agents</SelectItem>
                {agents.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Sort</Label>
            <ToggleButtonBar
              value={draft.sort}
              onValueChange={(v) => {
                if (v === "newest" || v === "worst") {
                  setDraft((d) => ({ ...d, sort: v }));
                }
              }}
              listTestId="toggle-eval-filter-sort"
              listClassName="flex"
            >
              <ToggleButtonBarTrigger value="newest">Newest</ToggleButtonBarTrigger>
              <ToggleButtonBarTrigger value="worst">Worst first</ToggleButtonBarTrigger>
            </ToggleButtonBar>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              onClear();
              onOpenChange(false);
            }}
            data-testid="button-eval-filters-clear"
          >
            Clear
          </Button>
          <Button
            type="button"
            onClick={() => {
              onApply(draft);
              onOpenChange(false);
            }}
            data-testid="button-eval-filters-apply"
          >
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
