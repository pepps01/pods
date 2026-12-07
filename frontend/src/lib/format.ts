/** Dates in the viewer's own time zone (works in server and client components). */
export const formatDateTime = (iso: string | Date, timeZone?: string) =>
  new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(
    typeof iso === 'string' ? new Date(iso) : iso,
  );

export const formatTime = (d: Date) =>
  new Intl.DateTimeFormat('en-NG', { hour: 'numeric', minute: '2-digit' }).format(d);

/** "now", "5m", "3h", "2d", then a short date. For comments and notifications. */
export const timeAgo = (iso: string, now = Date.now()) => {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short' }).format(new Date(iso));
};

/** 1.2k style counts for buttons. */
export const compactCount = (n: number) =>
  n < 1000 ? String(n) : new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
