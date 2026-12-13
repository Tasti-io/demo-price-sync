import type { CSSProperties } from "react";

/** A placeholder in the shape of the content it stands for. Pulses; still under reduced motion. */
export function Skeleton({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden="true" className={`skeleton block ${className}`} style={style} />;
}
