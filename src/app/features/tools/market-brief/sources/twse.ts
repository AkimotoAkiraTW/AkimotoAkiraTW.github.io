import {
  failedSource,
  okSource,
  parseNumber,
  stripHtml,
  type SourceResult,
  type TwBundle,
  type TwFlowRow,
  type TwIndexRow,
  type TwVolumeRow,
} from '../market-brief.models';
import { TAIWAN_50_SET } from '../universe';
import { fetchJson, remember } from './http';

export const TWSE_SOURCE = '臺灣證券交易所';
const DAILY_TTL_MS = 10 * 60 * 1000;

interface TwseTable {
  title?: string;
  fields?: string[];
  data?: unknown[][];
}

interface TwseIndexResponse {
  stat?: string;
  date?: string;
  tables?: TwseTable[];
}

interface TwseListResponse {
  stat?: string;
  date?: string;
  data?: unknown[][];
}

const WANTED_INDICES: { id: string; match: (name: string) => boolean }[] = [
  { id: 'taiex', match: (name) => name === '發行量加權股價指數' },
  {
    id: 'tw50',
    match: (name) => name.includes('臺灣50指數') && !name.includes('報酬'),
  },
  {
    id: 'elec',
    match: (name) =>
      (name === '電子類指數' || name.includes('電子類發行量加權股價指數')) &&
      !name.includes('報酬') &&
      !name.includes('兩倍') &&
      !name.includes('反向'),
  },
  {
    id: 'fin',
    match: (name) =>
      (name === '金融保險類指數' || name.includes('金融保險類發行量')) &&
      !name.includes('報酬') &&
      !name.includes('兩倍') &&
      !name.includes('反向'),
  },
];

function assertOk(stat: string | undefined): void {
  if (stat && stat !== 'OK') {
    throw new Error(`TWSE 回傳 ${stat}`);
  }
}

function pickHighlightIndices(tables: TwseTable[]): TwIndexRow[] {
  const found = new Map<string, TwIndexRow>();
  for (const table of tables) {
    for (const row of table.data ?? []) {
      const name = String(row[0] ?? '').trim();
      const wanted = WANTED_INDICES.find((item) => item.match(name));
      if (!wanted || found.has(wanted.id)) continue;
      found.set(wanted.id, {
        id: wanted.id,
        name,
        close: parseNumber(row[1]),
        change: parseNumber(row[3]),
        changePct: parseNumber(row[4]),
      });
    }
  }
  return WANTED_INDICES.map((item) => found.get(item.id)).filter(
    (row): row is TwIndexRow => row != null
  );
}

function pickAllIndices(tables: TwseTable[]): TwIndexRow[] {
  const rows: TwIndexRow[] = [];
  const seen = new Set<string>();
  tables.forEach((table, tableIndex) => {
    (table.data ?? []).forEach((row, rowIndex) => {
      const name = String(row[0] ?? '').trim();
      if (!name || seen.has(name)) return;
      seen.add(name);
      rows.push({
        id: `${tableIndex}-${rowIndex}-${name}`,
        name,
        close: parseNumber(row[1]),
        change: parseNumber(row[3]),
        changePct: parseNumber(row[4]),
      });
    });
  });
  return rows;
}

function toFlowRow(row: unknown[]): TwFlowRow | null {
  const symbol = String(row[1] ?? '').trim();
  const name = String(row[2] ?? '').trim();
  if (!symbol || !name) return null;
  return {
    id: symbol,
    symbol,
    name,
    buy: parseNumber(row[9]),
    sell: parseNumber(row[10]),
    net: parseNumber(row[11]),
    exDealerNet: parseNumber(row[5]),
    dealerNet: parseNumber(row[8]),
    inTw50: TAIWAN_50_SET.has(symbol),
  };
}

export interface TwIndexSlice {
  date: string | null;
  indices: TwIndexRow[];
  highlightIndices: TwIndexRow[];
}

export interface TwFlowSlice {
  date: string | null;
  foreignNetShares: number | null;
  foreignFlows: TwFlowRow[];
  foreignBuys: TwFlowRow[];
  foreignSells: TwFlowRow[];
  tw50Buys: TwFlowRow[];
  tw50Sells: TwFlowRow[];
}

export interface TwVolumeSlice {
  date: string | null;
  volumeLeaders: TwVolumeRow[];
}

export const TWSE_INDEX_CACHE = 'twse:indices:v3';
export const TWSE_FLOW_CACHE = 'twse:flows:v3';
export const TWSE_VOLUME_CACHE = 'twse:volume:v4';

function sortFlows(flows: TwFlowRow[]): TwFlowSlice {
  const tw50 = flows.filter((row) => row.inTw50);
  return {
    date: null,
    foreignNetShares: flows.reduce((sum, row) => sum + (row.net ?? 0), 0),
    foreignFlows: [...flows].sort((a, b) => (b.net ?? 0) - (a.net ?? 0)),
    foreignBuys: [...flows]
      .filter((row) => (row.net ?? 0) > 0)
      .sort((a, b) => (b.net ?? 0) - (a.net ?? 0)),
    foreignSells: [...flows]
      .filter((row) => (row.net ?? 0) < 0)
      .sort((a, b) => (a.net ?? 0) - (b.net ?? 0)),
    tw50Buys: [...tw50]
      .filter((row) => (row.net ?? 0) > 0)
      .sort((a, b) => (b.net ?? 0) - (a.net ?? 0)),
    tw50Sells: [...tw50]
      .filter((row) => (row.net ?? 0) < 0)
      .sort((a, b) => (a.net ?? 0) - (b.net ?? 0)),
  };
}

export function composeTwBundle(
  indices: TwIndexSlice | null,
  flows: TwFlowSlice | null,
  volume: TwVolumeSlice | null
): TwBundle | null {
  if (!indices && !flows && !volume) return null;
  return {
    date: flows?.date ?? indices?.date ?? volume?.date ?? null,
    indices: indices?.indices ?? [],
    highlightIndices: indices?.highlightIndices ?? [],
    foreignNetShares: flows?.foreignNetShares ?? null,
    foreignFlows: flows?.foreignFlows ?? [],
    foreignBuys: flows?.foreignBuys ?? [],
    foreignSells: flows?.foreignSells ?? [],
    tw50Buys: flows?.tw50Buys ?? [],
    tw50Sells: flows?.tw50Sells ?? [],
    volumeLeaders: volume?.volumeLeaders ?? [],
  };
}

export async function fetchTwIndices(
  signal?: AbortSignal
): Promise<SourceResult<TwIndexSlice>> {
  try {
    const data = await remember(TWSE_INDEX_CACHE, DAILY_TTL_MS, async () => {
      const body = await fetchJson<TwseIndexResponse>(
        'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?response=json&type=IND',
        signal
      );
      assertOk(body.stat);
      return {
        date: body.date ?? null,
        indices: pickAllIndices(body.tables ?? []),
        highlightIndices: pickHighlightIndices(body.tables ?? []),
      } satisfies TwIndexSlice;
    });
    return okSource(TWSE_SOURCE, data);
  } catch (error) {
    return failedSource(TWSE_SOURCE, error);
  }
}

export async function fetchTwFlows(
  signal?: AbortSignal
): Promise<SourceResult<TwFlowSlice>> {
  try {
    const data = await remember(TWSE_FLOW_CACHE, DAILY_TTL_MS, async () => {
      const body = await fetchJson<TwseListResponse>(
        'https://www.twse.com.tw/rwd/zh/fund/TWT38U?response=json',
        signal
      );
      assertOk(body.stat);
      const flows = (body.data ?? [])
        .map(toFlowRow)
        .filter((row): row is TwFlowRow => row != null && row.net != null);
      return { ...sortFlows(flows), date: body.date ?? null };
    });
    return okSource(TWSE_SOURCE, data);
  } catch (error) {
    return failedSource(TWSE_SOURCE, error);
  }
}

function pickStockTable(tables: TwseTable[]): TwseTable | undefined {
  return tables.find((table) => (table.fields ?? [])[0] === '證券代號');
}

/**
 * MI_INDEX20 只給 20 檔。ALLBUT0999 一次回全部上市（不含權證），
 * 再依成交股數排序。證交所沒有公開 QPS，本頁有 10 分鐘快取且每來源只打 1 次。
 */
export async function fetchTwVolume(
  signal?: AbortSignal
): Promise<SourceResult<TwVolumeSlice>> {
  try {
    const data = await remember(TWSE_VOLUME_CACHE, DAILY_TTL_MS, async () => {
      const body = await fetchJson<TwseIndexResponse>(
        'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?response=json&type=ALLBUT0999',
        signal
      );
      assertOk(body.stat);
      const table = pickStockTable(body.tables ?? []);
      const volumeLeaders: TwVolumeRow[] = (table?.data ?? [])
        .map((row, index) => {
          const symbol = String(row[0] ?? '').trim();
          const sign = stripHtml(String(row[9] ?? ''));
          const rawChange = parseNumber(row[10]);
          return {
            id: symbol || String(index),
            rank: 0,
            symbol,
            name: String(row[1] ?? '').trim(),
            open: parseNumber(row[5]),
            high: parseNumber(row[6]),
            low: parseNumber(row[7]),
            close: parseNumber(row[8]),
            change: rawChange == null ? null : sign === '-' ? -rawChange : rawChange,
            changeSign: sign,
            volume: parseNumber(row[2]),
            turnover: parseNumber(row[4]),
            trades: parseNumber(row[3]),
            bid: parseNumber(row[11]),
            ask: parseNumber(row[13]),
            pe: parseNumber(row[15]),
            inTw50: TAIWAN_50_SET.has(symbol),
          };
        })
        .filter((row) => row.symbol)
        .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
        .map((row, index) => ({ ...row, rank: index + 1 }));
      return { date: body.date ?? null, volumeLeaders };
    });
    return okSource(TWSE_SOURCE, data);
  } catch (error) {
    return failedSource(TWSE_SOURCE, error);
  }
}
