export type SourceResult<T> =
  | { ok: true; data: T; fetchedAt: string; source: string }
  | { ok: false; error: string; fetchedAt: string; source: string };

export interface NamedSymbol {
  symbol: string;
  name: string;
}

export interface CryptoGlobal {
  totalMarketCapUsd: number | null;
  totalVolumeUsd: number | null;
  btcDominance: number | null;
  ethDominance: number | null;
  marketCapChange24h: number | null;
  volumeChange24h: number | null;
  activeCoins: number | null;
  marketCount: number | null;
  updatedAt: string | null;
}

export interface CryptoCoinRow {
  id: string;
  rank: number | null;
  symbol: string;
  name: string;
  image: string;
  price: number | null;
  high24h: number | null;
  low24h: number | null;
  chg1h: number | null;
  chg24h: number | null;
  chg7d: number | null;
  marketCap: number | null;
  volume: number | null;
  circulatingSupply: number | null;
  ath: number | null;
  athChangePct: number | null;
}

export interface StablecoinRow {
  id: string;
  symbol: string;
  name: string;
  price: number | null;
  pegMechanism: string;
  circulatingUsd: number | null;
  change1dUsd: number | null;
  change1dPct: number | null;
  change1wUsd: number | null;
  change1wPct: number | null;
  change1mUsd: number | null;
  change1mPct: number | null;
  topChains: string;
}

export interface ChainTvlRow {
  id: string;
  name: string;
  tokenSymbol: string;
  tvl: number | null;
}

export interface ExchangeTickerRow {
  id: string;
  symbol: string;
  lastPrice: number | null;
  high24h: number | null;
  low24h: number | null;
  chg24h: number | null;
  volume: number | null;
  quoteVolume: number | null;
  trades: number | null;
}

export interface CryptoBundle {
  global: CryptoGlobal;
  coins: CryptoCoinRow[];
  stables: StablecoinRow[];
  chains: ChainTvlRow[];
  tickers: ExchangeTickerRow[];
  exchangeReachable: boolean;
}

export interface TwIndexRow {
  id: string;
  name: string;
  close: number | null;
  change: number | null;
  changePct: number | null;
}

export interface TwFlowRow {
  id: string;
  symbol: string;
  name: string;
  buy: number | null;
  sell: number | null;
  net: number | null;
  exDealerNet: number | null;
  dealerNet: number | null;
  inTw50: boolean;
}

export interface TwVolumeRow {
  id: string;
  rank: number | null;
  symbol: string;
  name: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  change: number | null;
  changeSign: string;
  volume: number | null;
  turnover: number | null;
  trades: number | null;
  bid: number | null;
  ask: number | null;
  pe: number | null;
  inTw50: boolean;
}

export interface TwBundle {
  date: string | null;
  indices: TwIndexRow[];
  highlightIndices: TwIndexRow[];
  foreignNetShares: number | null;
  foreignFlows: TwFlowRow[];
  foreignBuys: TwFlowRow[];
  foreignSells: TwFlowRow[];
  tw50Buys: TwFlowRow[];
  tw50Sells: TwFlowRow[];
  volumeLeaders: TwVolumeRow[];
}

export function formatTwseDate(raw: string | null | undefined): string {
  if (!raw) return '—';
  if (/^\d{8}$/.test(raw)) {
    return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
  }
  return raw;
}

export interface UsQuoteRow {
  id: string;
  symbol: string;
  name: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  adjClose: number | null;
  changePct: number | null;
  volume: number | null;
  date: string | null;
  rangeHigh: number | null;
  rangeLow: number | null;
  barCount: number | null;
}

export interface UsBundle {
  indices: UsQuoteRow[];
  megaCaps: UsQuoteRow[];
}

export function isoNow(): string {
  return new Date().toISOString();
}

export function failedSource(source: string, error: unknown): SourceResult<never> {
  const message = error instanceof Error ? error.message : '未知錯誤';
  return { ok: false, error: message, fetchedAt: isoNow(), source };
}

export function okSource<T>(source: string, data: T): SourceResult<T> {
  return { ok: true, data, fetchedAt: isoNow(), source };
}

export function parseNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/,/g, '').replace(/%/g, '').replace(/<[^>]+>/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '--' || cleaned === '—') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function stripHtml(value: string): string {
  return value.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
}

export function formatCompact(value: number | null | undefined, locale = 'zh-TW'): string {
  if (value == null) return '—';
  return new Intl.NumberFormat(locale, {
    notation: 'compact',
    compactDisplay: 'short',
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatUsd(value: number | null | undefined, digits = 2): string {
  if (value == null) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value == null) return '—';
  return new Intl.NumberFormat('zh-TW', {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  }).format(value);
}

export function formatPct(value: number | null | undefined, digits = 2): string {
  if (value == null) return '—';
  const abs = Math.abs(value).toFixed(digits);
  if (value > 0) return `+${abs}%`;
  if (value < 0) return `-${abs}%`;
  return `${abs}%`;
}

export function formatShares(value: number | null | undefined): string {
  if (value == null) return '—';
  const lots = value / 1000;
  return `${formatNumber(lots, 0)} 張`;
}

export function formatTaipeiDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

export function changeTone(value: number | null | undefined): 'up' | 'down' | 'flat' {
  if (value == null || value === 0) return 'flat';
  return value > 0 ? 'up' : 'down';
}
