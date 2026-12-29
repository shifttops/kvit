const rubFormatter = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatRub(kopecks: number, options?: { showSign?: boolean }): string {
  const absRub = Math.abs(kopecks) / 100;
  const formatted = rubFormatter.format(absRub);
  const sign = kopecks < 0 ? '−' : options?.showSign && kopecks > 0 ? '+' : '';
  return `${sign}${formatted}\u00A0₽`;
}

export function parseRubToKopecks(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const value = Math.round(Number(cleaned) * 100);
  if (!Number.isSafeInteger(value) || value < 0) {
    return null;
  }
  return value;
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
  }).format(date);
}
