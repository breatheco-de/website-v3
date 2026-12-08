import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ChevronDown } from "lucide-react";

export type SplitReadingChoice = "normal" | "split";

interface SplitReadingLayoutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contentType: string;
  busy?: boolean;
  onChoose: (choice: SplitReadingChoice) => void | Promise<void>;
}

/**
 * First article on a shared template: normal single article vs split reading layout.
 */
export function SplitReadingLayoutDialog({
  open,
  onOpenChange,
  contentType,
  busy,
  onChoose,
}: SplitReadingLayoutDialogProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" data-testid="dialog-split-reading-layout">
        <DialogHeader>
          <DialogTitle>How should this article work?</DialogTitle>
          <DialogDescription className="text-left space-y-2 pt-1">
            <span className="block">
              This is the first article on the shared template for{" "}
              <span className="font-medium text-foreground">{contentType}</span>. Choose a normal
              body block, or a split reading layout with offers between parts of the article.
            </span>
            <span className="block">
              Split layout: main body → primary offer → optional continued body → optional secondary
              offer. Empty optional parts stay hidden on the live site. Confirming split also prepares
              the fields agents use to fill those slots.
            </span>
          </DialogDescription>
        </DialogHeader>

        <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm" className="px-0 text-xs text-muted-foreground">
              Read more (advanced)
              <ChevronDown
                className={`ml-1 h-3.5 w-3.5 transition-transform ${advancedOpen ? "rotate-180" : ""}`}
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="text-xs text-muted-foreground space-y-1 pb-2">
            <p>
              Fields: <code className="text-[11px]">content</code>,{" "}
              <code className="text-[11px]">content_continued</code>,{" "}
              <code className="text-[11px]">call_to_action</code> (primary),{" "}
              <code className="text-[11px]">cta_secondary</code>. Paths:{" "}
              <code className="text-[11px]">template.&#123;locale&#125;.yml</code> and{" "}
              <code className="text-[11px]">content-types.yml</code>. Affects every attached entry in
              this language; detached entries stay as-is. Legacy form CTAs soft-read into promotion
              buttons until rewritten.
            </p>
          </CollapsibleContent>
        </Collapsible>

        <DialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
          <Button
            className="w-full"
            disabled={busy}
            onClick={() => onChoose("split")}
            data-testid="button-split-reading-layout"
          >
            Split reading layout (with CTAs)
          </Button>
          <Button
            variant="outline"
            className="w-full"
            disabled={busy}
            onClick={() => onChoose("normal")}
            data-testid="button-normal-article"
          >
            Normal article
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
