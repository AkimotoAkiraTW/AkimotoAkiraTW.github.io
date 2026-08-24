import type { TableCellView } from '../../../shared/components/responsive-table/responsive-table.component';
import {
  changeTone,
  formatCompact,
  formatNumber,
  formatPct,
  formatShares,
  formatUsd,
  type ChainTvlRow,
  type CryptoCoinRow,
  type ExchangeTickerRow,
  type StablecoinRow,
  type TwFlowRow,
  type TwIndexRow,
  type TwVolumeRow,
  type UsQuoteRow,
} from './market-brief.models';

export interface PreparedTable<T extends Record<string, unknown>> {
  columns: string[];
  labels: Record<string, string>;
  rows: T[];
}

function money(value: number | null | undefined): string {
  if (value == null) return '—';
  return formatUsd(value, value >= 1 ? 2 : 4);
}

function tonePct(value: number | null | undefined): TableCellView {
  return { text: formatPct(value), tone: changeTone(value) };
}

function toneText(text: string, value: number | null | undefined): TableCellView {
  return { text, tone: changeTone(value) };
}

export const COIN_TABLE = {
  columns: [
    'rank', 'name', 'price', 'chg1h', 'chg24h', 'chg7d',
    'marketCap', 'volume', 'high24h', 'low24h', 'circulatingSupply', 'ath', 'athChangePct',
  ],
  labels: {
    rank: '#',
    name: '名稱',
    price: '價格',
    chg1h: '1h',
    chg24h: '24h',
    chg7d: '7d',
    marketCap: '市值',
    volume: '成交量',
    high24h: '24h高',
    low24h: '24h低',
    circulatingSupply: '流通量',
    ath: 'ATH',
    athChangePct: '距ATH',
  },
} as const;

export function presentCoins(rows: CryptoCoinRow[]): Record<string, unknown>[] {
  return rows.map((row) => ({
    id: row.id,
    rank: row.rank ?? '—',
    name: { text: row.name, sub: row.symbol, image: row.image || undefined },
    price: money(row.price),
    chg1h: tonePct(row.chg1h),
    chg24h: tonePct(row.chg24h),
    chg7d: tonePct(row.chg7d),
    marketCap: formatCompact(row.marketCap),
    volume: formatCompact(row.volume),
    high24h: money(row.high24h),
    low24h: money(row.low24h),
    circulatingSupply: formatCompact(row.circulatingSupply),
    ath: money(row.ath),
    athChangePct: tonePct(row.athChangePct),
  }));
}

export const STABLE_TABLE = {
  columns: [
    'symbol', 'name', 'price', 'pegMechanism', 'circulatingUsd',
    'change1dUsd', 'change1dPct', 'change1wUsd', 'change1wPct',
    'change1mUsd', 'change1mPct', 'topChains',
  ],
  labels: {
    symbol: '代碼',
    name: '名稱',
    price: '價格',
    pegMechanism: '錨定',
    circulatingUsd: '流通量',
    change1dUsd: '1日變化',
    change1dPct: '1日%',
    change1wUsd: '1週變化',
    change1wPct: '1週%',
    change1mUsd: '1月變化',
    change1mPct: '1月%',
    topChains: '主要鏈',
  },
} as const;

export function presentStables(rows: StablecoinRow[]): Record<string, unknown>[] {
  return rows.map((row) => ({
    id: row.id,
    symbol: row.symbol,
    name: row.name,
    price: money(row.price),
    pegMechanism: row.pegMechanism,
    circulatingUsd: formatCompact(row.circulatingUsd),
    change1dUsd: toneText(formatCompact(row.change1dUsd), row.change1dUsd),
    change1dPct: tonePct(row.change1dPct),
    change1wUsd: toneText(formatCompact(row.change1wUsd), row.change1wUsd),
    change1wPct: tonePct(row.change1wPct),
    change1mUsd: toneText(formatCompact(row.change1mUsd), row.change1mUsd),
    change1mPct: tonePct(row.change1mPct),
    topChains: row.topChains,
  }));
}

export const TVL_TABLE = {
  columns: ['name', 'tokenSymbol', 'tvl'],
  labels: { name: '鏈', tokenSymbol: '代幣', tvl: 'TVL' },
} as const;

export function presentChains(rows: ChainTvlRow[]): Record<string, unknown>[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    tokenSymbol: row.tokenSymbol,
    tvl: formatCompact(row.tvl),
  }));
}

export const TICKER_TABLE = {
  columns: ['symbol', 'lastPrice', 'high24h', 'low24h', 'chg24h', 'volume', 'quoteVolume', 'trades'],
  labels: {
    symbol: '交易對',
    lastPrice: '最新價',
    high24h: '24h高',
    low24h: '24h低',
    chg24h: '24h',
    volume: '成交量',
    quoteVolume: '成交額',
    trades: '筆數',
  },
} as const;

export function presentTickers(rows: ExchangeTickerRow[]): Record<string, unknown>[] {
  return rows.map((row) => ({
    id: row.id,
    symbol: row.symbol,
    lastPrice: money(row.lastPrice),
    high24h: money(row.high24h),
    low24h: money(row.low24h),
    chg24h: tonePct(row.chg24h),
    volume: formatCompact(row.volume),
    quoteVolume: formatCompact(row.quoteVolume),
    trades: formatNumber(row.trades, 0),
  }));
}

export const INDEX_TABLE = {
  columns: ['name', 'close', 'change', 'changePct'],
  labels: { name: '指數', close: '收盤', change: '漲跌點', changePct: '漲跌%' },
} as const;

export function presentIndices(rows: TwIndexRow[]): Record<string, unknown>[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    close: formatNumber(row.close),
    change: toneText(formatNumber(row.change), row.change),
    changePct: tonePct(row.changePct),
  }));
}

export const FLOW_TABLE = {
  columns: ['symbol', 'name', 'buy', 'sell', 'net', 'exDealerNet', 'dealerNet'],
  labels: {
    symbol: '代號',
    name: '名稱',
    buy: '合計買進',
    sell: '合計賣出',
    net: '合計買賣超',
    exDealerNet: '不含自營',
    dealerNet: '外資自營',
  },
} as const;

export function presentFlows(rows: TwFlowRow[]): Record<string, unknown>[] {
  return rows.map((row) => ({
    id: row.id,
    symbol: row.symbol,
    name: { text: row.name, badge: row.inTw50 ? 'TW50' : undefined },
    buy: formatShares(row.buy),
    sell: formatShares(row.sell),
    net: toneText(formatShares(row.net), row.net),
    exDealerNet: toneText(formatShares(row.exDealerNet), row.exDealerNet),
    dealerNet: toneText(formatShares(row.dealerNet), row.dealerNet),
  }));
}

export const VOLUME_TABLE = {
  columns: [
    'rank', 'symbol', 'name', 'open', 'high', 'low', 'close',
    'change', 'volume', 'turnover', 'trades', 'bid', 'ask', 'pe',
  ],
  labels: {
    rank: '#',
    symbol: '代號',
    name: '名稱',
    open: '開盤',
    high: '最高',
    low: '最低',
    close: '收盤',
    change: '漲跌',
    volume: '成交股數',
    turnover: '成交金額',
    trades: '成交筆數',
    bid: '買進',
    ask: '賣出',
    pe: '本益比',
  },
} as const;

export function presentVolume(rows: TwVolumeRow[]): Record<string, unknown>[] {
  return rows.map((row) => ({
    id: row.id,
    rank: row.rank ?? '—',
    symbol: row.symbol,
    name: { text: row.name, badge: row.inTw50 ? 'TW50' : undefined },
    open: formatNumber(row.open),
    high: formatNumber(row.high),
    low: formatNumber(row.low),
    close: formatNumber(row.close),
    change: toneText(formatNumber(row.change), row.change),
    volume: formatNumber(row.volume, 0),
    turnover: formatCompact(row.turnover),
    trades: formatNumber(row.trades, 0),
    bid: formatNumber(row.bid),
    ask: formatNumber(row.ask),
    pe: formatNumber(row.pe),
  }));
}

export const US_TABLE = {
  columns: [
    'symbol', 'name', 'open', 'high', 'low', 'close', 'adjClose',
    'changePct', 'volume', 'rangeHigh', 'rangeLow', 'barCount', 'date',
  ],
  labels: {
    symbol: '代號',
    name: '名稱',
    open: '開盤',
    high: '最高',
    low: '最低',
    close: '收盤',
    adjClose: '還原收',
    changePct: '漲跌',
    volume: '成交量',
    rangeHigh: '近窗高',
    rangeLow: '近窗低',
    barCount: '日K數',
    date: '日期',
  },
} as const;

export function presentUs(rows: UsQuoteRow[]): Record<string, unknown>[] {
  return rows.map((row) => ({
    id: row.id,
    symbol: row.symbol,
    name: row.name,
    open: formatNumber(row.open),
    high: formatNumber(row.high),
    low: formatNumber(row.low),
    close: formatNumber(row.close),
    adjClose: formatNumber(row.adjClose),
    changePct: tonePct(row.changePct),
    volume: formatCompact(row.volume),
    rangeHigh: formatNumber(row.rangeHigh),
    rangeLow: formatNumber(row.rangeLow),
    barCount: formatNumber(row.barCount, 0),
    date: row.date ?? '—',
  }));
}
