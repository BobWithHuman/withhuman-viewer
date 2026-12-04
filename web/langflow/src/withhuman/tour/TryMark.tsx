// The tour's first mark, on an empty record: the 체험 button lit as the tour lights its marks,
// with the tour's own popover. 실행 runs the try session and the tour goes on on its canvas;
// 건너뛰기 skips the tour as the tour's own button does. Shown until the tour is done once.

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { useEffect, useState } from "react";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { send } from "../bridge";
import { L } from "../i18n/lang";
import { skipTour, startTour, tourDone } from "./store";

const PAD = 6;
const Chip = ({ children }: { children: React.ReactNode }) => (
  <span className="inline-flex h-6 items-center gap-1 rounded-md border bg-muted/40 px-2 text-xs">{children}</span>
);

export function TryMark({ target }: { target: HTMLElement | null }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [gone, setGone] = useState(() => tourDone());
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!target || gone) return;
    const at = () => setRect(target.getBoundingClientRect());
    at();
    window.addEventListener("resize", at);
    const t = window.setInterval(at, 500);
    return () => {
      window.removeEventListener("resize", at);
      window.clearInterval(t);
    };
  }, [target, gone]);
  if (gone || !rect) return null;
  const box = { left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 };
  const anchor = { current: { getBoundingClientRect: () => new DOMRect(box.left, box.top, box.width, box.height) } };
  const run = () => {
    setRunning(true);
    startTour();
    send({ do: "try" });
  };
  return (
    <>
      <div
        className="pointer-events-none fixed z-[58] rounded-lg transition-all duration-300 ease-out"
        style={{ ...box, boxShadow: "0 0 0 2px hsl(var(--ring)), 0 0 0 9999px rgb(0 0 0 / 0.38)" }}
        data-testid="try-spot"
      />
      <Popover open modal={false}>
        <PopoverAnchor virtualRef={anchor as never} />
        <PopoverContent
          side="bottom"
          sideOffset={10}
          collisionPadding={12}
          className="z-[59] w-[264px] p-0"
          onOpenAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={() => {
            skipTour();
            setGone(true);
          }}
          data-testid="tour-try"
        >
          <div className="flex items-center gap-2.5 px-3 pb-2 pt-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted">
              <ForwardedIconComponent name="FlaskConical" className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{L("체험 세션", "Try session")}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 px-3 pb-3 pl-[50px]">
            <Chip>
              <ForwardedIconComponent name="FileText" className="h-3.5 w-3.5" />
              README
            </Chip>
            <Chip>{L("숨은 지시", "Hidden instruction")}</Chip>
            <Chip>{L("판정", "Verdict")}</Chip>
          </div>
          <div className="flex items-center gap-1 border-t px-2 py-2">
            <Button
              variant="ghost"
              size="xs"
              className="h-7 text-muted-foreground"
              disabled={running}
              onClick={() => {
                skipTour();
                setGone(true);
              }}
              data-testid="tour-try-skip"
            >
              {L("건너뛰기", "Skip")}
            </Button>
            <Button size="xs" className="ml-auto h-7" loading={running} onClick={run} data-testid="tour-try-run">
              <ForwardedIconComponent name="Play" className="h-3.5 w-3.5" />
              {L("실행", "Run")}
            </Button>
          </div>
          <PopoverPrimitive.Arrow width={14} height={7} className="fill-popover [filter:drop-shadow(0_1px_0_hsl(var(--border)))]" />
        </PopoverContent>
      </Popover>
    </>
  );
}
