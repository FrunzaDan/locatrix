/** Number, unit and period formatting. Single place to change locale behaviour. */

const LOCALE = 'en-GB';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatNumber(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '–';
  }
  return value.toLocaleString(LOCALE, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** Formats a value with its catalog unit: "3.20 %", "48,900 EUR per inhabitant", "555,957 persons". */
export function formatValue(value: number | null | undefined, unit: string, decimals = 0): string {
  const n = formatNumber(value, decimals);
  if (n === '–') {
    return n;
  }
  return unit === 'percent' ? `${n} %` : `${n} ${unitLabel(unit)}`.trim();
}

/** Compact form for KPI tiles: 19.04 M, 48.9 k. */
export function formatCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '–';
  }
  return new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 2 }).format(
    value,
  );
}

export function unitLabel(unit: string): string {
  switch (unit) {
    case 'percent':
      return '%';
    case 'persons':
      return 'people';
    default:
      return unit;
  }
}

/** "2026-06" → "Jun 2026", "2024" → "2024", "2024-Q2" → "Q2 2024". */
export function formatPeriod(period: string | null | undefined): string {
  if (!period) {
    return '–';
  }
  const monthly = /^(\d{4})-(\d{2})$/.exec(period);
  if (monthly) {
    return `${MONTHS[Number(monthly[2]) - 1]} ${monthly[1]}`;
  }
  const quarterly = /^(\d{4})-Q([1-4])$/.exec(period);
  if (quarterly) {
    return `Q${quarterly[2]} ${quarterly[1]}`;
  }
  return period;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) {
    return '–';
  }
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString(LOCALE, { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Signed change: "+1.2 %" / "−0.4 pp". */
export function formatDelta(
  value: number | null | undefined,
  suffix: '%' | 'pp',
  decimals = 1,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '–';
  }
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatNumber(Math.abs(value), decimals)} ${suffix}`;
}

/**
 * Rank among peers, saying what rank 1 is: "highest of 42", "22nd highest of 42", or with a direction (ADR-0015)
 * "best of 42", "3rd best of 42".
 */
export function formatRank(
  rank: number | null | undefined,
  of: number,
  order: 'best' | 'highest' = 'highest',
): string {
  if (rank === null || rank === undefined) {
    return '–';
  }
  const ofText = `of ${of.toLocaleString(LOCALE)}`;
  if (rank === 1) {
    return `${order} ${ofText}`;
  }
  const tens = rank % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][rank % 10] ?? 'th');
  return `${rank.toLocaleString(LOCALE)}${suffix} ${order} ${ofText}`;
}
