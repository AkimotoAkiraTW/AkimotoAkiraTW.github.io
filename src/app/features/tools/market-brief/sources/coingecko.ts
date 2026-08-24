import {
  failedSource,
  okSource,
  parseNumber,
  type CryptoCoinRow,
  type CryptoGlobal,
  type SourceResult,
} from '../market-brief.models';
import { fetchJson } from './http';

const BASE = 'https://api.coingecko.com/api/v3';
export const COINGECKO_SOURCE = 'CoinGecko';

interface GeckoGlobalResponse {
  data?: {
    active_cryptocurrencies?: number;
    markets?: number;
    total_market_cap?: { usd?: number };
    total_volume?: { usd?: number };
    market_cap_percentage?: { btc?: number; eth?: number };
    market_cap_change_percentage_24h_usd?: number;
    volume_change_percentage_24h_usd?: number;
    updated_at?: number;
  };
}

interface GeckoMarket {
  id?: string;
  symbol?: string;
  name?: string;
  image?: string;
  current_price?: number;
  high_24h?: number;
  low_24h?: number;
  market_cap?: number;
  market_cap_rank?: number;
  total_volume?: number;
  circulating_supply?: number;
  ath?: number;
  ath_change_percentage?: number;
  price_change_percentage_1h_in_currency?: number;
  price_change_percentage_24h_in_currency?: number;
  price_change_percentage_7d_in_currency?: number;
}

export async function fetchCryptoGlobal(
  signal?: AbortSignal
): Promise<SourceResult<CryptoGlobal>> {
  try {
    const body = await fetchJson<GeckoGlobalResponse>(`${BASE}/global`, signal);
    const data = body.data ?? {};
    return okSource(COINGECKO_SOURCE, {
      totalMarketCapUsd: parseNumber(data.total_market_cap?.usd),
      totalVolumeUsd: parseNumber(data.total_volume?.usd),
      btcDominance: parseNumber(data.market_cap_percentage?.btc),
      ethDominance: parseNumber(data.market_cap_percentage?.eth),
      marketCapChange24h: parseNumber(data.market_cap_change_percentage_24h_usd),
      volumeChange24h: parseNumber(data.volume_change_percentage_24h_usd),
      activeCoins: parseNumber(data.active_cryptocurrencies),
      marketCount: parseNumber(data.markets),
      updatedAt: data.updated_at
        ? new Date(data.updated_at * 1000).toISOString()
        : null,
    });
  } catch (error) {
    return failedSource(COINGECKO_SOURCE, error);
  }
}

/** `/coins/markets` 單頁上限 250。無金鑰公開端約 10–30 次/分，Demo 約 30–100 次/分；本頁只打 1 頁。 */
export const MARKET_CAP_PAGE_SIZE = 250;

export async function fetchMarketCapRanking(
  signal?: AbortSignal
): Promise<SourceResult<CryptoCoinRow[]>> {
  try {
    const url = new URL(`${BASE}/coins/markets`);
    url.searchParams.set('vs_currency', 'usd');
    url.searchParams.set('order', 'market_cap_desc');
    url.searchParams.set('per_page', String(MARKET_CAP_PAGE_SIZE));
    url.searchParams.set('page', '1');
    url.searchParams.set('sparkline', 'false');
    url.searchParams.set('price_change_percentage', '1h,24h,7d');
    const markets = await fetchJson<GeckoMarket[]>(url.toString(), signal);
    const coins = markets.map((item, index) => ({
      id: item.id ?? item.symbol ?? String(index),
      rank: parseNumber(item.market_cap_rank) ?? index + 1,
      symbol: (item.symbol ?? '').toUpperCase(),
      name: item.name ?? item.symbol ?? '—',
      image: item.image ?? '',
      price: parseNumber(item.current_price),
      high24h: parseNumber(item.high_24h),
      low24h: parseNumber(item.low_24h),
      chg1h: parseNumber(item.price_change_percentage_1h_in_currency),
      chg24h: parseNumber(item.price_change_percentage_24h_in_currency),
      chg7d: parseNumber(item.price_change_percentage_7d_in_currency),
      marketCap: parseNumber(item.market_cap),
      volume: parseNumber(item.total_volume),
      circulatingSupply: parseNumber(item.circulating_supply),
      ath: parseNumber(item.ath),
      athChangePct: parseNumber(item.ath_change_percentage),
    })).sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
    return okSource(COINGECKO_SOURCE, coins);
  } catch (error) {
    return failedSource(COINGECKO_SOURCE, error);
  }
}
