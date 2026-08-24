import { Injectable, computed, inject, signal } from '@angular/core';
import { formatTaipeiDateTime, okSource, type SourceResult } from './market-brief.models';
import type { CryptoCoinRow, CryptoGlobal, ChainTvlRow, ExchangeTickerRow, StablecoinRow, TwBundle, UsBundle } from './market-brief.models';
import { MarketBriefStore, type SnapshotKind } from './market-brief.store';
import { fetchCryptoGlobal, fetchMarketCapRanking } from './sources/coingecko';
import { fetchChainTvl, fetchStablecoins } from './sources/defillama';
import { fetchBinanceTickers } from './sources/binance';
import {
  TWSE_FLOW_CACHE,
  TWSE_INDEX_CACHE,
  TWSE_SOURCE,
  TWSE_VOLUME_CACHE,
  composeTwBundle,
  fetchTwFlows,
  fetchTwIndices,
  fetchTwVolume,
  type TwFlowSlice,
  type TwIndexSlice,
  type TwVolumeSlice,
} from './sources/twse';
import { FINMIND_CACHE, fetchUsBundle } from './sources/finmind';
import { invalidateCache } from './sources/http';

export type FeedTab = 'crypto' | 'tw' | 'us';
export type FeedId =
  | 'coingecko-global'
  | 'coingecko-markets'
  | 'llama-stables'
  | 'llama-tvl'
  | 'binance-tickers'
  | 'twse-indices'
  | 'twse-flows'
  | 'twse-volume'
  | 'finmind-us';

export interface FeedDef {
  id: FeedId;
  tab: FeedTab;
  label: string;
  source: string;
  intervalMs: number | null;
  snapshot: SnapshotKind;
  cacheKey?: string;
}

export interface FeedView {
  id: FeedId;
  tab: FeedTab;
  label: string;
  source: string;
  auto: boolean;
  status: 'idle' | 'loading' | 'ok' | 'error';
  fetchedAt: string | null;
  fetchedLabel: string;
  error: string | null;
  detail: string;
}

export const FEEDS: FeedDef[] = [
  { id: 'coingecko-global', tab: 'crypto', label: '全球行情', source: 'CoinGecko', intervalMs: 60_000, snapshot: 'crypto-global' },
  { id: 'coingecko-markets', tab: 'crypto', label: '市值排行', source: 'CoinGecko', intervalMs: 60_000, snapshot: 'crypto-coins' },
  { id: 'llama-stables', tab: 'crypto', label: '穩定幣', source: 'DefiLlama', intervalMs: 60_000, snapshot: 'crypto-stables' },
  { id: 'llama-tvl', tab: 'crypto', label: '鏈上 TVL', source: 'DefiLlama', intervalMs: 60_000, snapshot: 'crypto-tvl' },
  { id: 'binance-tickers', tab: 'crypto', label: 'USDT 成交額', source: 'Binance', intervalMs: 60_000, snapshot: 'crypto-tickers' },
  { id: 'twse-indices', tab: 'tw', label: '大盤指數', source: TWSE_SOURCE, intervalMs: null, snapshot: 'tw-indices', cacheKey: TWSE_INDEX_CACHE },
  { id: 'twse-flows', tab: 'tw', label: '外資買賣超', source: TWSE_SOURCE, intervalMs: null, snapshot: 'tw-flows', cacheKey: TWSE_FLOW_CACHE },
  { id: 'twse-volume', tab: 'tw', label: '全日收盤行情', source: TWSE_SOURCE, intervalMs: null, snapshot: 'tw-volume', cacheKey: TWSE_VOLUME_CACHE },
  { id: 'finmind-us', tab: 'us', label: '美股日線', source: 'FinMind', intervalMs: null, snapshot: 'us-bundle', cacheKey: FINMIND_CACHE },
];

const AUTO_MS = 60_000;

@Injectable({ providedIn: 'root' })
export class MarketBriefFeed {
  private readonly store = inject(MarketBriefStore);
  private readonly aborts = new Map<FeedId, AbortController>();

  readonly paused = signal(false);
  readonly persistCount = signal(0);
  readonly persistAt = signal<string | null>(null);
  readonly exchangeOk = signal(false);

  readonly global = signal<SourceResult<CryptoGlobal> | null>(null);
  readonly coins = signal<SourceResult<CryptoCoinRow[]> | null>(null);
  readonly stables = signal<SourceResult<StablecoinRow[]> | null>(null);
  readonly tvl = signal<SourceResult<ChainTvlRow[]> | null>(null);
  readonly tickers = signal<SourceResult<ExchangeTickerRow[]> | null>(null);
  readonly indices = signal<SourceResult<TwIndexSlice> | null>(null);
  readonly flows = signal<SourceResult<TwFlowSlice> | null>(null);
  readonly volume = signal<SourceResult<TwVolumeSlice> | null>(null);
  readonly us = signal<SourceResult<UsBundle> | null>(null);

  private readonly loading = signal<Partial<Record<FeedId, boolean>>>({});
  private readonly errors = signal<Partial<Record<FeedId, string>>>({});

  readonly tw = computed<SourceResult<TwBundle> | null>(() => {
    const indices = this.indices();
    const flows = this.flows();
    const volume = this.volume();
    const bundle = composeTwBundle(
      indices?.ok ? indices.data : null,
      flows?.ok ? flows.data : null,
      volume?.ok ? volume.data : null
    );
    if (bundle) {
      return {
        ok: true,
        data: bundle,
        fetchedAt: flows?.fetchedAt ?? indices?.fetchedAt ?? volume?.fetchedAt ?? new Date().toISOString(),
        source: TWSE_SOURCE,
      };
    }
    const failed = [indices, flows, volume].find((item) => item != null && !item.ok);
    return failed && !failed.ok
      ? { ok: false, error: failed.error, fetchedAt: failed.fetchedAt, source: TWSE_SOURCE }
      : null;
  });

  readonly views = computed(() => FEEDS.map((feed) => this.toView(feed)));

  viewsFor(tab: FeedTab): FeedView[] {
    return this.views().filter((item) => item.tab === tab);
  }

  tabBusy(tab: FeedTab | 'all'): boolean {
    const ids = FEEDS.filter((feed) => tab === 'all' || feed.tab === tab).map((feed) => feed.id);
    const loading = this.loading();
    return ids.some((id) => loading[id]);
  }

  async hydrate(): Promise<void> {
    const snapshots = await this.store.readAll();
    this.assign('crypto-global', snapshots['crypto-global'], (value) => this.global.set(value as SourceResult<CryptoGlobal>));
    this.assign('crypto-coins', snapshots['crypto-coins'], (value) => this.coins.set(value as SourceResult<CryptoCoinRow[]>));
    this.assign('crypto-stables', snapshots['crypto-stables'], (value) => this.stables.set(value as SourceResult<StablecoinRow[]>));
    this.assign('crypto-tvl', snapshots['crypto-tvl'], (value) => this.tvl.set(value as SourceResult<ChainTvlRow[]>));
    this.assign('crypto-tickers', snapshots['crypto-tickers'], (value) => this.tickers.set(value as SourceResult<ExchangeTickerRow[]>));
    this.assign('tw-indices', snapshots['tw-indices'], (value) => this.indices.set(value as SourceResult<TwIndexSlice>));
    this.assign('tw-flows', snapshots['tw-flows'], (value) => this.flows.set(value as SourceResult<TwFlowSlice>));
    this.assign('tw-volume', snapshots['tw-volume'], (value) => this.volume.set(value as SourceResult<TwVolumeSlice>));
    this.assign('us-bundle', snapshots['us-bundle'], (value) => this.us.set(value as SourceResult<UsBundle>));

    const legacy = snapshots['tw-bundle'];
    if (legacy?.ok && !snapshots['tw-indices'] && !snapshots['tw-flows'] && !snapshots['tw-volume']) {
      const bundle = legacy.data as TwBundle;
      this.indices.set(okSource(TWSE_SOURCE, {
        date: bundle.date,
        indices: bundle.indices,
        highlightIndices: bundle.highlightIndices,
      }));
      this.flows.set(okSource(TWSE_SOURCE, {
        date: bundle.date,
        foreignNetShares: bundle.foreignNetShares,
        foreignFlows: bundle.foreignFlows,
        foreignBuys: bundle.foreignBuys,
        foreignSells: bundle.foreignSells,
        tw50Buys: bundle.tw50Buys,
        tw50Sells: bundle.tw50Sells,
      }));
      this.volume.set(okSource(TWSE_SOURCE, {
        date: bundle.date,
        volumeLeaders: bundle.volumeLeaders,
      }));
    }
    await this.refreshPersistMeta();
  }

  togglePause(): void {
    this.paused.update((value) => !value);
  }

  async refresh(id: FeedId): Promise<void> {
    const feed = FEEDS.find((item) => item.id === id);
    if (!feed) return;
    if (feed.cacheKey) invalidateCache(feed.cacheKey);
    this.aborts.get(id)?.abort();
    const controller = new AbortController();
    this.aborts.set(id, controller);
    this.loading.update((map) => ({ ...map, [id]: true }));
    try {
      const result = await this.load(id, controller.signal);
      if (controller.signal.aborted || result == null) return;
      await this.commit(feed, result);
    } finally {
      if (this.aborts.get(id) === controller) {
        this.loading.update((map) => ({ ...map, [id]: false }));
      }
    }
  }

  async refreshTab(tab: FeedTab | 'all'): Promise<void> {
    const ids = FEEDS.filter((feed) => tab === 'all' || feed.tab === tab).map((feed) => feed.id);
    if (tab === 'all') invalidateCache();
    await Promise.all(ids.map((id) => this.refresh(id)));
  }

  async tickAuto(): Promise<void> {
    if (this.paused()) return;
    await Promise.all(FEEDS.filter((feed) => feed.intervalMs === AUTO_MS).map((feed) => this.refresh(feed.id)));
  }

  private async load(id: FeedId, signal: AbortSignal): Promise<SourceResult<unknown> | null> {
    switch (id) {
      case 'coingecko-global':
        return fetchCryptoGlobal(signal);
      case 'coingecko-markets':
        return fetchMarketCapRanking(signal);
      case 'llama-stables':
        return fetchStablecoins(signal);
      case 'llama-tvl':
        return fetchChainTvl(signal);
      case 'binance-tickers': {
        const result = await fetchBinanceTickers(signal);
        this.exchangeOk.set(result.ok);
        return result;
      }
      case 'twse-indices':
        return fetchTwIndices(signal);
      case 'twse-flows':
        return fetchTwFlows(signal);
      case 'twse-volume':
        return fetchTwVolume(signal);
      case 'finmind-us':
        return fetchUsBundle(signal);
    }
  }

  private async commit(feed: FeedDef, next: SourceResult<unknown>): Promise<void> {
    const current = this.resultOf(feed.id);
    if (next.ok) {
      this.setResult(feed.id, next);
      this.errors.update((map) => {
        const copy = { ...map };
        delete copy[feed.id];
        return copy;
      });
      await this.store.write(feed.snapshot, next);
      await this.refreshPersistMeta();
      return;
    }
    this.errors.update((map) => ({ ...map, [feed.id]: next.error }));
    if (!current?.ok) this.setResult(feed.id, next);
  }

  private resultOf(id: FeedId): SourceResult<unknown> | null {
    switch (id) {
      case 'coingecko-global': return this.global();
      case 'coingecko-markets': return this.coins();
      case 'llama-stables': return this.stables();
      case 'llama-tvl': return this.tvl();
      case 'binance-tickers': return this.tickers();
      case 'twse-indices': return this.indices();
      case 'twse-flows': return this.flows();
      case 'twse-volume': return this.volume();
      case 'finmind-us': return this.us();
    }
  }

  private setResult(id: FeedId, result: SourceResult<unknown>): void {
    switch (id) {
      case 'coingecko-global': this.global.set(result as SourceResult<CryptoGlobal>); break;
      case 'coingecko-markets': this.coins.set(result as SourceResult<CryptoCoinRow[]>); break;
      case 'llama-stables': this.stables.set(result as SourceResult<StablecoinRow[]>); break;
      case 'llama-tvl': this.tvl.set(result as SourceResult<ChainTvlRow[]>); break;
      case 'binance-tickers': this.tickers.set(result as SourceResult<ExchangeTickerRow[]>); break;
      case 'twse-indices': this.indices.set(result as SourceResult<TwIndexSlice>); break;
      case 'twse-flows': this.flows.set(result as SourceResult<TwFlowSlice>); break;
      case 'twse-volume': this.volume.set(result as SourceResult<TwVolumeSlice>); break;
      case 'finmind-us': this.us.set(result as SourceResult<UsBundle>); break;
    }
  }

  private assign(
    _kind: SnapshotKind,
    result: SourceResult<unknown> | undefined,
    setter: (value: SourceResult<unknown>) => void
  ): void {
    if (result) setter(result);
  }

  private async refreshPersistMeta(): Promise<void> {
    const snapshots = await this.store.readAll();
    this.persistCount.set(Object.keys(snapshots).length);
    this.persistAt.set(await this.store.latestWriteAt());
  }

  private toView(feed: FeedDef): FeedView {
    const result = this.resultOf(feed.id);
    const loading = Boolean(this.loading()[feed.id]);
    const error = this.errors()[feed.id] ?? (result && !result.ok ? result.error : null);
    const ok = result?.ok === true;
    return {
      id: feed.id,
      tab: feed.tab,
      label: feed.label,
      source: feed.source,
      auto: feed.intervalMs != null,
      status: loading ? 'loading' : error ? 'error' : ok ? 'ok' : 'idle',
      fetchedAt: result?.fetchedAt ?? null,
      fetchedLabel: result?.fetchedAt ? `${formatTaipeiDateTime(result.fetchedAt)} 台北` : '尚未取得',
      error: error ?? null,
      detail: this.detailOf(feed.id, result),
    };
  }

  private detailOf(id: FeedId, result: SourceResult<unknown> | null): string {
    if (!result?.ok) return '';
    const data = result.data as { length?: number } | TwIndexSlice | TwFlowSlice | TwVolumeSlice | UsBundle | CryptoGlobal;
    if (Array.isArray(data)) return `${data.length} 筆`;
    if (id === 'twse-indices' && 'indices' in data) return `${data.indices.length} 筆`;
    if (id === 'twse-flows' && 'foreignFlows' in data) return `${data.foreignFlows.length} 筆`;
    if (id === 'twse-volume' && 'volumeLeaders' in data) return `${data.volumeLeaders.length} 筆`;
    if (id === 'finmind-us' && 'megaCaps' in data) return `${data.indices.length + data.megaCaps.length} 筆`;
    return '已更新';
  }
}
