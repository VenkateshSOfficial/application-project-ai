const formatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

/** Formats an amount in paise (minor units) as INR, e.g. 1899900 -> "₹18,999.00". */
export function formatInr(minor: number): string {
  if (!Number.isFinite(minor)) return 'Not Found';
  return formatter.format(minor / 100);
}
