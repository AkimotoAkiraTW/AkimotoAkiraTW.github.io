import {
  failedSource,
  okSource,
  parseNumber,
  type ChainTvlRow,
  type SourceResult,
  type StablecoinRow,
} from '../market-brief.models';
import { fetchJson } from './http';

export const DEFILLAMA_SOURCE = 'DefiLlama';

interface LlamaStableAsset {
  id?: string;
  name?: string;
  symbol?: string;
  pegMechanism?: string;
  price?: number;
  circulating?: { peggedUSD?: number };
  circulatingPrevDay?: { peggedUSD?: number };
  circulatingPrevWeek?: { peggedUSD?: number };
  circulatingPrevMonth?: { peggedUSD?: number };
  chainCirculating?: Record<string, { current?: { peggedUSD?: number } }>;
}

interface LlamaStableResponse {
  peggedAssets?: LlamaStableAsset[];
}

interface LlamaChain {
  gecko_id?: string | null;
  name?: string;
  tokenSymbol?: string | null;
  tvl?: number;
}

function delta(
  current: number | null,
  previous: number | null
): { usd: number | null; pct: number | null } {
  if (current == null || previous == null) return { usd: null, pct: null };
  const usd = current - previous;
  return { usd, pct: previous ? (usd / previous) * 100 : null };
}

function topChainLabel(asset: LlamaStableAsset): string {
  const entries = Object.entries(asset.chainCirculating ?? {})
    .map(([chain, value]) => ({
      chain,
      usd: parseNumber(value?.current?.peggedUSD) ?? 0,
    }))
    .filter((item) => item.usd > 0)
    .sort((a, b) => b.usd - a.usd)
    .slice(0, 3);

  return (
    entries
      .map((item) => `${item.chain} ${new Intl.NumberFormat('zh-TW', { notation: 'compact', maximumFractionDigits: 1 }).format(item.usd)}`)
      .join('、') || '—'
  );
}

export async function fetchStablecoins(
  signal?: AbortSignal
): Promise<SourceResult<StablecoinRow[]>> {
  try {
    const body = await fetchJson<LlamaStableResponse>(
      'https://stablecoins.llama.fi/stablecoins?includePrices=true',
      signal
    );
    // /stablecoins 無分頁，一次就是全清單。
    const rows = (body.peggedAssets ?? [])
      .map((asset) => {
        const circulating = parseNumber(asset.circulating?.peggedUSD);
        const day = delta(circulating, parseNumber(asset.circulatingPrevDay?.peggedUSD));
        const week = delta(circulating, parseNumber(asset.circulatingPrevWeek?.peggedUSD));
        const month = delta(circulating, parseNumber(asset.circulatingPrevMonth?.peggedUSD));
        return {
          id: String(asset.id ?? asset.symbol ?? asset.name ?? ''),
          symbol: (asset.symbol ?? '').toUpperCase(),
          name: asset.name ?? asset.symbol ?? '—',
          price: parseNumber(asset.price),
          pegMechanism: asset.pegMechanism ?? '—',
          circulatingUsd: circulating,
          change1dUsd: day.usd,
          change1dPct: day.pct,
          change1wUsd: week.usd,
          change1wPct: week.pct,
          change1mUsd: month.usd,
          change1mPct: month.pct,
          topChains: topChainLabel(asset),
        } satisfies StablecoinRow;
      })
      .filter((row) => row.circulatingUsd != null)
      .sort((a, b) => (b.circulatingUsd ?? 0) - (a.circulatingUsd ?? 0));
    return okSource(DEFILLAMA_SOURCE, rows);
  } catch (error) {
    return failedSource(DEFILLAMA_SOURCE, error);
  }
}

export async function fetchChainTvl(
  signal?: AbortSignal
): Promise<SourceResult<ChainTvlRow[]>> {
  try {
    const chains = await fetchJson<LlamaChain[]>(
      'https://api.llama.fi/v2/chains',
      signal
    );
    // /v2/chains 無分頁，一次就是全鏈。
    const rows = chains
      .map((chain) => ({
        id: chain.gecko_id ?? chain.name ?? '',
        name: chain.name ?? '—',
        tokenSymbol: chain.tokenSymbol ?? '—',
        tvl: parseNumber(chain.tvl),
      }))
      .filter((row) => row.tvl != null)
      .sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0));
    return okSource(DEFILLAMA_SOURCE, rows);
  } catch (error) {
    return failedSource(DEFILLAMA_SOURCE, error);
  }
}
