/**
 * Money is integer cents everywhere a price is stored or sent. Fractions of a cent
 * appear only in computed figures (a 25% commission on $24.49) and are rounded here,
 * on display, and nowhere else.
 */

const body = (cents: number, locale: string) =>
  (Math.abs(cents) / 100).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Cents to "$1,284.55" (or "-$3.50"). Display only. */
export function formatCents(cents: number | null | undefined, locale = "en-CA"): string {
  if (cents == null || !Number.isFinite(cents)) return "";
  // Round first so -0.4 cents shows as "$0.00", not "-$0.00".
  const c = Math.round(cents);
  return `${c < 0 ? "-" : ""}$${body(c, locale)}`;
}

/** Cents with an explicit sign: "+$12.00", "-$3.50", "$0.00". */
export function formatSigned(cents: number, locale = "en-CA"): string {
  const c = Math.round(cents);
  return `${c > 0 ? "+" : c < 0 ? "-" : ""}$${body(c, locale)}`;
}

/** A share as a percentage with one decimal: 0.4567 is "45.7%". */
export const formatPct = (share: number): string => `${(share * 100).toFixed(1)}%`;

/** Whole dollars, rounded to the nearest: 110769 cents is "$1,108". For headline figures only. */
export function formatDollars(cents: number, locale = "en-CA"): string {
  const d = Math.round(cents / 100);
  return `${d < 0 ? "-" : ""}$${Math.abs(d).toLocaleString(locale)}`;
}
