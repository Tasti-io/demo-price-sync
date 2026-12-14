/**
 * The diff of a change: per item, per channel, the price it shows now struck through
 * and the price it will show, with the difference beside it. Unchanged cells stay
 * quiet. Used by the preview (step 3) and the approve card (step 4), so the owner
 * approves exactly the table the proposer saw.
 */
import { CHANNEL_ORDER } from "../core/catalog";
import { formatCents, formatPct, formatSigned } from "../core/money";
import type { PreviewCell, PreviewRow } from "../core/rule";
import type { ChannelId } from "../core/types";
import { SHORT } from "./labels";

export function DiffTable({ rows, showLeft = true }: { rows: PreviewRow[]; showLeft?: boolean }) {
  return (
    <table className="stack-sm w-full border-collapse text-[14px]" data-testid="diff">
      <caption className="sr-only">Every price the change moves, channel by channel</caption>
      <thead>
        <tr className="text-left text-[11.5px] font-semibold uppercase tracking-[0.08em] text-muted">
          <th scope="col" className="px-5 py-3 font-semibold sm:px-6">
            Item
          </th>
          {CHANNEL_ORDER.map((c) => (
            <th key={c} scope="col" className="px-3 py-3 text-right font-semibold last:pr-6">
              {SHORT[c]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.itemId} className="border-t border-line align-top" data-item={r.itemId}>
            <td className="px-5 py-3 sm:px-6">
              <span className="font-medium">{r.name}</span>
              <span className="block text-[12px] text-muted">{r.category}</span>
            </td>
            {CHANNEL_ORDER.map((c) => (
              <DiffTd key={c} channel={c} cell={r.channels[c]} showLeft={showLeft} />
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DiffTd({ channel, cell, showLeft }: { channel: ChannelId; cell: PreviewCell | undefined; showLeft: boolean }) {
  if (!cell) {
    return (
      <td data-label={SHORT[channel]} className="px-3 py-3 text-right text-[12.5px] text-muted last:pr-6">
        not listed
      </td>
    );
  }
  if (!cell.moves) {
    return (
      <td data-label={SHORT[channel]} className="px-3 py-3 text-right last:pr-6">
        <span className="num text-muted">{formatCents(cell.from)}</span>
        <span className="sr-only"> unchanged</span>
      </td>
    );
  }
  const delta = cell.to - cell.from;
  return (
    <td data-label={SHORT[channel]} data-moves="true" className="px-3 py-3 text-right last:pr-6">
      <span className="inline-flex flex-col items-end gap-0.5">
        <span className="inline-flex items-baseline gap-1.5">
          <s className="num text-[12.5px] text-muted">{formatCents(cell.from)}</s>
          <span aria-hidden="true" className="text-muted">
            →
          </span>
          <span className="sr-only"> to </span>
          <b className="num font-semibold">{formatCents(cell.to)}</b>
        </span>
        <span className={`diff-delta num ${delta > 0 ? "up" : "down"}`}>{formatSigned(delta)}</span>
        {showLeft && cell.leftPctAfter != null ? (
          <span className="num text-[11.5px] text-muted">leaves {formatPct(cell.leftPctAfter)}</span>
        ) : null}
      </span>
    </td>
  );
}
