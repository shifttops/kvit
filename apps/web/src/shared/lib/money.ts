export const MAX_AMOUNT_KOPECKS = 1_000_000_000;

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

export function formatKopecksForInput(kopecks: number): string {
  const safe = Math.trunc(kopecks);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  if (frac === 0) {
    return `${sign}${whole}`;
  }
  return `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}

export type ParseRubResult =
  | { ok: true; kopecks: number }
  | { ok: false; reason: 'empty' | 'invalid' | 'non_positive' | 'too_large' };

export function parseRubToKopecksDetailed(
  raw: string,
  options?: { allowZero?: boolean }
): ParseRubResult {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) {
    return { ok: false, reason: 'empty' };
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
    return { ok: false, reason: 'invalid' };
  }

  const [intPart, fracPart = ''] = cleaned.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const kopecksBig = BigInt(intPart) * 100n + BigInt(paddedFrac);

  if (kopecksBig > BigInt(MAX_AMOUNT_KOPECKS)) {
    return { ok: false, reason: 'too_large' };
  }

  const kopecks = Number(kopecksBig);
  if (!Number.isSafeInteger(kopecks)) {
    return { ok: false, reason: 'too_large' };
  }

  if (!options?.allowZero && kopecks <= 0) {
    return { ok: false, reason: 'non_positive' };
  }

  return { ok: true, kopecks };
}

export function parseRubToKopecks(raw: string, options?: { allowZero?: boolean }): number | null {
  const result = parseRubToKopecksDetailed(raw, options);
  return result.ok ? result.kopecks : null;
}

export function parseRubToKopecksAllowZero(raw: string): number | null {
  return parseRubToKopecks(raw, { allowZero: true });
}
