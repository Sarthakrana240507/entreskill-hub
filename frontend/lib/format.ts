/** "12 Jan 2027, 3:30 pm" in the viewer's locale and time zone. */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** The value a <input type="datetime-local"> expects for "now plus N minutes" (local time). */
export function localInputValue(minutesFromNow = 0): string {
  const d = new Date(Date.now() + minutesFromNow * 60_000);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

/** "MENTOR_APPROVED" -> "Mentor approved", "BUSINESS_IDEA" -> "Business idea". */
export function humanize(code: string): string {
  const text = code.replace(/_/g, " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** 150000 -> "₹1,50,000" (Indian digit grouping). */
export function formatRupees(amount: number): string {
  return rupees.format(amount);
}

/** Compact form for cards: 800 -> "₹800", 15000 -> "₹15k", 150000 -> "₹1.5L". */
export function formatRupeesShort(amount: number): string {
  if (amount >= 100_000) return `₹${+(amount / 100_000).toFixed(1)}L`;
  if (amount >= 1_000) return `₹${+(amount / 1_000).toFixed(1)}k`;
  return `₹${amount}`;
}

/** "12 Jan 2027" in the viewer's locale. */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });
}
