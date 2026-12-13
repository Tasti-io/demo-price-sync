/** Small pieces the five steps share. */
import type { ReactNode } from "react";
import { Card } from "../ui/Card";
import { Dot, type Tone } from "../ui/Chip";

/** A card with a titled head: title on the left, a quiet note or an action on the right. */
export function Panel({
  title,
  aside,
  children,
  className = "",
  testId,
}: {
  title: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <Card className={`overflow-hidden ${className}`} data-testid={testId}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-5 py-4 sm:px-6">
        <h3 className="text-[17px] font-bold tracking-[-0.02em]">{title}</h3>
        {aside ? <div className="text-[13px] text-muted">{aside}</div> : null}
      </div>
      {children}
    </Card>
  );
}

/** A line of context in a quiet box, with a status dot. */
export function Notice({ tone = "warn", children, role }: { tone?: Tone; children: ReactNode; role?: "status" }) {
  return (
    <div role={role} className="flex gap-3 rounded-xl bg-surface-2 px-4 py-3 text-[14px] leading-[1.55] text-muted">
      <span className="mt-[7px]">
        <Dot tone={tone} />
      </span>
      <div className="[&_b]:font-semibold [&_b]:text-fg">{children}</div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-14 text-center text-[15px] leading-[1.6] text-muted">
      {children}
    </div>
  );
}

/** A step's own heading inside the tool: what this step is for, in one sentence. */
export function StepIntro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-6 max-w-[70ch]">
      <h2 className="display text-[clamp(26px,3.2vw,34px)]">{title}</h2>
      <p className="mt-3 text-[15px] leading-[1.6] text-muted">{children}</p>
    </div>
  );
}

/** A row of figures in one card, divided by hairlines. Two columns on a phone. */
export function StatRow({ children }: { children: ReactNode }) {
  return (
    <Card className="grid grid-cols-2 overflow-hidden lg:grid-cols-4 [&>*]:border-line [&>*]:p-5 [&>*:nth-child(odd)]:border-r lg:[&>*:not(:last-child)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*:nth-child(-n+2)]:border-b-0">
      {children}
    </Card>
  );
}

/** "About these numbers": the assumption behind a figure, in words, under the figure. */
export function Footnote({ children }: { children: ReactNode }) {
  return (
    <p className="mt-5 max-w-[86ch] text-[13px] leading-[1.6] text-muted [&_b]:font-semibold [&_b]:text-fg">
      {children}
    </p>
  );
}
