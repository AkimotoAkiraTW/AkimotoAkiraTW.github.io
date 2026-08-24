import {
  failedSource,
  okSource,
  parseNumber,
  type ExchangeTickerRow,
  type SourceResult,
} from '../market-brief.models';
import { fetchJson } from './http';

export const BINANCE_SOURCE = 'Binance';

interface BinanceTicker {
  symbol?: string;
  lastPrice?: string;
  highPrice?: string;
  lowPrice?: string;
  priceChangePercent?: string;
  volume?: string;
  quoteVolume?: string;
  count?: number;
}

/**
 * 省略 symbol 一次拿全部交易對（權重 80）。現貨 IP 權重上限約 6000/分，
 * 每 60 秒打一次遠低於上限。逐檔 `symbol=` 反而更耗請求數。
 */
export async function fetchBinanceTickers(
  signal?: AbortSignal
): Promise<SourceResult<ExchangeTickerRow[]>> {
  try {
    const items = await fetchJson<BinanceTicker[]>(
      'https://api.binance.com/api/v3/ticker/24hr',
      signal
    );
    const rows = items
      .filter((item) => (item.symbol ?? '').endsWith('USDT'))
      .map((item, index) => ({
        id: item.symbol ?? String(index),
        symbol: item.symbol ?? '',
        lastPrice: parseNumber(item.lastPrice),
        high24h: parseNumber(item.highPrice),
        low24h: parseNumber(item.lowPrice),
        chg24h: parseNumber(item.priceChangePercent),
        volume: parseNumber(item.volume),
        quoteVolume: parseNumber(item.quoteVolume),
        trades: parseNumber(item.count),
      }))
      .filter((row) => row.symbol)
      .sort((a, b) => (b.quoteVolume ?? 0) - (a.quoteVolume ?? 0));
    return okSource(BINANCE_SOURCE, rows);
  } catch (error) {
    return failedSource(BINANCE_SOURCE, error);
  }
}
