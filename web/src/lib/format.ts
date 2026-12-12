export const inr = (n: number) => `INR ${Math.round(n).toLocaleString("en-IN")}`;
export const months = (n: number | null | undefined) => (n == null ? "n/a" : `${n.toFixed(1)} mo`);
export function ago(iso: string | null): string {
  if (!iso) return "";
  const s = Math.max(1, Math.round((Date.now() - new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
