import {
  failedSource,
  okSource,
  parseNumber,
  type NamedSymbol,
  type SourceResult,
  type UsBundle,
  type UsQuoteRow,
} from '../market-brief.models';
import { US_INDEX_ETFS, US_MEGA_CAPS } from '../universe';
import { fetchJson, mapPool, remember } from './http';

export const FINMIND_SOURCE = 'FinMind';
export const FINMIND_CACHE = 'finmind:us:v3';
const DAILY_TTL_MS = 10 * 60 * 1000;

interface FinMindBar {
  date?: string;
  stock_id?: string;
  Open?: number;
  High?: number;
  Low?: number;
  Close?: number;
  Adj_Close?: number;
  Volume?: number;
}

interface FinMindResponse {
  msg?: string;
  status?: number;
  data?: FinMindBar[];
}

function lookbackStart(): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - 12);
  return date.toISOString().slice(0, 10);
}

function toQuote(meta: NamedSymbol, bars: FinMindBar[]): UsQuoteRow | null {
  const sorted = [...bars].sort((a, b) =>
    String(a.date ?? '').localeCompare(String(b.date ?? ''))
  );
  const last = sorted.at(-1);
  if (!last) return null;
  const prev = sorted.at(-2);
  const close = parseNumber(last.Close);
  const prevClose = parseNumber(prev?.Close);
  const changePct =
    close != null && prevClose ? ((close - prevClose) / prevClose) * 100 : null;
  const highs = sorted.map((bar) => parseNumber(bar.High)).filter((n): n is number => n != null);
  const lows = sorted.map((bar) => parseNumber(bar.Low)).filter((n): n is number => n != null);
  return {
    id: meta.symbol,
    symbol: meta.symbol,
    name: meta.name,
    open: parseNumber(last.Open),
    high: parseNumber(last.High),
    low: parseNumber(last.Low),
    close,
    adjClose: parseNumber(last.Adj_Close),
    changePct,
    volume: parseNumber(last.Volume),
    date: last.date ?? null,
    rangeHigh: highs.length ? Math.max(...highs) : null,
    rangeLow: lows.length ? Math.min(...lows) : null,
    barCount: sorted.length,
  };
}

async function fetchSymbol(
  meta: NamedSymbol,
  startDate: string,
  signal?: AbortSignal
): Promise<UsQuoteRow | null> {
  const url = new URL('https://api.finmindtrade.com/api/v4/data');
  url.searchParams.set('dataset', 'USStockPrice');
  url.searchParams.set('data_id', meta.symbol);
  url.searchParams.set('start_date', startDate);
  const body = await fetchJson<FinMindResponse>(url.toString(), signal);
  if (body.status !== 200) {
    throw new Error(body.msg || `FinMind 讀取 ${meta.symbol} 失敗`);
  }
  return toQuote(meta, body.data ?? []);
}

export async function fetchUsBundle(
  signal?: AbortSignal
): Promise<SourceResult<UsBundle>> {
  try {
    const data = await remember(FINMIND_CACHE, DAILY_TTL_MS, async () => {
      const startDate = lookbackStart();
      // USStockPrice 一檔一次請求。匿名 300 次/時、有 token 600 次/時。
      // 清單刻意壓在約 24 檔，一次重整遠低於時額，才能手動多刷幾次。
      const quotes = await mapPool(
        [...US_INDEX_ETFS, ...US_MEGA_CAPS],
        4,
        async (meta) => {
          try {
            return await fetchSymbol(meta, startDate, signal);
          } catch {
            return null;
          }
        }
      );

      const bySymbol = new Map(
        quotes
          .filter((row): row is UsQuoteRow => row != null)
          .map((row) => [row.symbol, row])
      );

      return {
        indices: US_INDEX_ETFS.map((item) => bySymbol.get(item.symbol)).filter(
          (row): row is UsQuoteRow => row != null
        ),
        megaCaps: US_MEGA_CAPS.map((item) => bySymbol.get(item.symbol)).filter(
          (row): row is UsQuoteRow => row != null
        ),
      } satisfies UsBundle;
    });

    if (data.indices.length === 0 && data.megaCaps.length === 0) {
      throw new Error('FinMind 未回傳任何美股日線');
    }
    return okSource(FINMIND_SOURCE, data);
  } catch (error) {
    return failedSource(FINMIND_SOURCE, error);
  }
}
