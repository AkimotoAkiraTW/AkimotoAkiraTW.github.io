import {
  formatCompact,
  formatNumber,
  formatPct,
  formatShares,
  type ChainTvlRow,
  type CryptoCoinRow,
  type CryptoGlobal,
  type ExchangeTickerRow,
  type SourceResult,
  type StablecoinRow,
  type TwBundle,
  type TwFlowRow,
  type TwIndexRow,
  type TwVolumeRow,
  type UsBundle,
  type UsQuoteRow,
} from './market-brief.models';

export type IntegrationVerdict = 'joinable' | 'thematic' | 'weak' | 'noise';

export interface IntegrationEvidence {
  label: string;
  value: string;
  tone?: number | null;
}

export interface IntegrationFinding {
  id: string;
  title: string;
  verdict: IntegrationVerdict;
  verdictLabel: string;
  score: number;
  why: string;
  evidence: IntegrationEvidence[];
}

export interface IntegrationStat {
  label: string;
  value: string;
  hint: string;
}

export interface IntegrationReport {
  headline: string;
  summary: string;
  stats: IntegrationStat[];
  findings: IntegrationFinding[];
}

export interface AnalysisInput {
  global: SourceResult<CryptoGlobal> | null;
  coins: SourceResult<CryptoCoinRow[]> | null;
  stables: SourceResult<StablecoinRow[]> | null;
  tvl: SourceResult<ChainTvlRow[]> | null;
  tickers: SourceResult<ExchangeTickerRow[]> | null;
  tw: SourceResult<TwBundle> | null;
  us: SourceResult<UsBundle> | null;
}

const VERDICT_LABEL: Record<IntegrationVerdict, string> = {
  joinable: '可對齊',
  thematic: '主題對照',
  weak: '弱連結',
  noise: '不宜硬併',
};

const CROSS_LISTINGS = [{ tw: '2330', us: 'TSM', name: '台積電 / TSM' }] as const;

const CHAIN_ALIASES: Record<string, string[]> = {
  BTC: ['Bitcoin'],
  ETH: ['Ethereum'],
  SOL: ['Solana'],
  BNB: ['BSC', 'BNB Chain'],
  TRX: ['Tron'],
  XRP: ['XRPL', 'Ripple'],
  ADA: ['Cardano'],
  AVAX: ['Avalanche'],
  DOT: ['Polkadot'],
  SUI: ['Sui'],
  TON: ['TON'],
};

function matchChain(coin: CryptoCoinRow, chains: ChainTvlRow[]): ChainTvlRow | null {
  const aliases = CHAIN_ALIASES[coin.symbol.toUpperCase()] ?? [];
  const byName = chains.find((chain) => aliases.includes(chain.name));
  if (byName && (byName.tvl ?? 0) > 0) return byName;
  const byToken = chains
    .filter(
      (chain) =>
        chain.tokenSymbol.toUpperCase() === coin.symbol.toUpperCase() && (chain.tvl ?? 0) > 0
    )
    .sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0));
  if (aliases.length) {
    return (
      byToken.find((chain) => aliases.includes(chain.name)) ?? null
    );
  }
  return byToken[0] ?? null;
}

const TW_SEMI = new Set([
  '2330', '2454', '2303', '3711', '3661', '2379', '3034', '2408', '3037', '2345', '3008',
]);
const US_SEMI = new Set(['NVDA', 'AVGO']);
const TW_FINANCE = new Set([
  '2881', '2882', '2891', '2886', '2884', '2892', '5880', '2880', '5876',
]);
const US_FINANCE = new Set(['JPM', 'V', 'MA', 'BRK.B']);

function okData<T>(result: SourceResult<T> | null): T | null {
  return result?.ok ? result.data : null;
}

function mean(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((value): value is number => value != null);
  if (nums.length === 0) return null;
  return nums.reduce((sum, value) => sum + value, 0) / nums.length;
}

function pickIndex(indices: TwIndexRow[], match: (name: string) => boolean): TwIndexRow | undefined {
  return indices.find((row) => match(row.name));
}

function flowAbsShare(flows: TwFlowRow[], topN: number): number | null {
  const weights = flows
    .map((row) => Math.abs(row.net ?? 0))
    .filter((value) => value > 0)
    .sort((a, b) => b - a);
  const total = weights.reduce((sum, value) => sum + value, 0);
  if (!total) return null;
  return (weights.slice(0, topN).reduce((sum, value) => sum + value, 0) / total) * 100;
}

function themeFlowNet(flows: TwFlowRow[], symbols: Set<string>): number | null {
  const rows = flows.filter((row) => symbols.has(row.symbol));
  if (rows.length === 0) return null;
  return rows.reduce((sum, row) => sum + (row.net ?? 0), 0);
}

function themeChange(rows: UsQuoteRow[], symbols: Set<string>): number | null {
  return mean(rows.filter((row) => symbols.has(row.symbol)).map((row) => row.changePct));
}

function calendarNote(twDate: string | null, usDate: string | null): string {
  if (twDate && usDate && twDate === usDate) return `台／美同一交易日 ${twDate}`;
  if (twDate && usDate) return `台股 ${twDate}、美股 ${usDate}，不是同一根日K`;
  return '台／美交易日不完整，跨市比較要打折';
}

export function analyzeMarketIntegration(input: AnalysisInput): IntegrationReport | null {
  const global = okData(input.global);
  const coins = okData(input.coins) ?? [];
  const stables = okData(input.stables) ?? [];
  const chains = okData(input.tvl) ?? [];
  const tickers = okData(input.tickers) ?? [];
  const tw = okData(input.tw);
  const us = okData(input.us);

  if (!global && coins.length === 0 && !tw && !us) return null;

  const findings: IntegrationFinding[] = [];

  const tickerByBase = new Map(
    tickers.map((row) => [row.symbol.replace(/USDT$/i, '').toUpperCase(), row])
  );
  const venuePairs = coins
    .map((coin) => {
      const ticker = tickerByBase.get(coin.symbol.toUpperCase());
      if (!ticker || coin.price == null || ticker.lastPrice == null) return null;
      const gapPct = coin.price ? ((ticker.lastPrice - coin.price) / coin.price) * 100 : null;
      return { coin, ticker, gapPct };
    })
    .filter((row): row is NonNullable<typeof row> => row != null);

  const avgAbsGap = mean(venuePairs.map((row) => Math.abs(row.gapPct ?? 0)));
  findings.push({
    id: 'venue',
    title: 'CoinGecko 市值榜 × Binance USDT',
    verdict: venuePairs.length >= 5 ? 'joinable' : 'weak',
    verdictLabel: VERDICT_LABEL[venuePairs.length >= 5 ? 'joinable' : 'weak'],
    score: venuePairs.length >= 5 ? 86 : 35,
    why:
      venuePairs.length >= 5
        ? '同一資產、兩個來源，價差與量差可以直接對齊。這是這批資料裡最乾淨的整合。'
        : '對得上的交易對太少，交易所對照還不夠當主表。',
    evidence: [
      { label: '對得上的標的', value: `${venuePairs.length} / ${coins.length}` },
      { label: '平均絕對價差', value: formatPct(avgAbsGap) },
      ...venuePairs.slice(0, 3).map((row) => ({
        label: `${row.coin.symbol} 價差`,
        value: formatPct(row.gapPct),
        tone: row.gapPct,
      })),
    ],
  });

  const coinChain = coins
    .map((coin) => {
      const chain = matchChain(coin, chains);
      return chain ? { coin, chain } : null;
    })
    .filter((row): row is NonNullable<typeof row> => row != null);

  findings.push({
    id: 'coin-chain',
    title: '前 20 大幣 × 鏈上 TVL',
    verdict: coinChain.length >= 4 ? 'joinable' : 'weak',
    verdictLabel: VERDICT_LABEL[coinChain.length >= 4 ? 'joinable' : 'weak'],
    score: coinChain.length >= 4 ? 72 : 30,
    why:
      coinChain.length >= 4
        ? '代幣代碼對得上鏈名時，價格漲跌可以對 TVL 看資金有沒有留在鏈上。對不上的幣就不要硬併。'
        : '代幣與鏈名重疊不足，TVL 表比較適合作為獨立板塊。',
    evidence: coinChain.slice(0, 4).map((row) => ({
      label: `${row.coin.symbol} / ${row.chain.name}`,
      value: `24h ${formatPct(row.coin.chg24h)} · TVL ${formatCompact(row.chain.tvl)}`,
      tone: row.coin.chg24h,
    })),
  });

  const usdt = stables.find((row) => row.symbol === 'USDT');
  const usdc = stables.find((row) => row.symbol === 'USDC');
  const stableUsd = stables.reduce((sum, row) => sum + (row.circulatingUsd ?? 0), 0);
  const btc = coins.find((row) => row.symbol === 'BTC');
  const topTwoShare =
    stableUsd && usdt && usdc
      ? (((usdt.circulatingUsd ?? 0) + (usdc.circulatingUsd ?? 0)) / stableUsd) * 100
      : null;

  findings.push({
    id: 'stables',
    title: '穩定幣供給 × 加密風險資產',
    verdict: usdt || usdc ? 'thematic' : 'weak',
    verdictLabel: VERDICT_LABEL[usdt || usdc ? 'thematic' : 'weak'],
    score: 64,
    why: 'USDT／USDC 的 1 日變化是美元穩定幣流動性；BTC 24h 與總成交量是風險偏好。方向可以對看，但沒有共同主鍵，不能加總成一張表。',
    evidence: [
      { label: '穩定幣流通量', value: formatCompact(stableUsd || null) },
      {
        label: 'USDT+USDC 占比',
        value: topTwoShare == null ? '—' : `${topTwoShare.toFixed(1)}%`,
      },
      { label: 'USDT 1日', value: formatPct(usdt?.change1dPct), tone: usdt?.change1dPct },
      { label: 'BTC 24h', value: formatPct(btc?.chg24h), tone: btc?.chg24h },
      { label: '總成交量 24h', value: formatPct(global?.volumeChange24h), tone: global?.volumeChange24h },
    ],
  });

  const taiex = tw
    ? pickIndex(tw.indices, (name) => name === '發行量加權股價指數')
    : undefined;
  const spy = us?.indices.find((row) => row.symbol === 'SPY');
  const twDate = tw?.date ?? null;
  const usDate = spy?.date ?? us?.megaCaps[0]?.date ?? null;
  const sameSession = Boolean(twDate && usDate && twDate === usDate);
  findings.push({
    id: 'risk-calendar',
    title: '加權 × SPY × BTC 風險偏好',
    verdict: sameSession ? 'thematic' : 'weak',
    verdictLabel: VERDICT_LABEL[sameSession ? 'thematic' : 'weak'],
    score: sameSession ? 58 : 28,
    why: sameSession
      ? '同一交易日可以把三市當成風險偏好的並排，而不是合併報酬。'
      : `${calendarNote(twDate, usDate)}。加密是近即時，台／美是收盤日K，週末或假期會對不上。`,
    evidence: [
      { label: '加權', value: formatPct(taiex?.changePct), tone: taiex?.changePct },
      { label: 'SPY', value: formatPct(spy?.changePct), tone: spy?.changePct },
      { label: 'BTC 24h', value: formatPct(btc?.chg24h), tone: btc?.chg24h },
      { label: '日曆', value: calendarNote(twDate, usDate) },
    ],
  });

  const listingEvidence = CROSS_LISTINGS.map((pair) => {
    const flow = tw?.foreignFlows.find((row) => row.symbol === pair.tw);
    const volume = tw?.volumeLeaders.find((row) => row.symbol === pair.tw);
    const adr = [...(us?.indices ?? []), ...(us?.megaCaps ?? [])].find(
      (row) => row.symbol === pair.us
    );
    return { pair, flow, volume, adr };
  });
  const hasBothSides = listingEvidence.some((row) => (row.volume || row.flow) && row.adr);
  findings.push({
    id: 'cross-list',
    title: '台股上市 × 美股 ADR',
    verdict: hasBothSides ? 'joinable' : 'weak',
    verdictLabel: VERDICT_LABEL[hasBothSides ? 'joinable' : 'weak'],
    score: hasBothSides ? 80 : 24,
    why: hasBothSides
      ? '同一公司兩邊報價，這是跨市最有意義的主鍵。'
      : '目前美股清單沒有 TSM，台積電只有台股端。不補這對映射，跨市就只剩主題感覺。',
    evidence: listingEvidence.flatMap((row) => [
      {
        label: `${row.pair.name} 外資`,
        value: formatShares(row.flow?.net),
        tone: row.flow?.net,
      },
      {
        label: `${row.pair.name} 台股漲跌`,
        value: row.volume ? formatNumber(row.volume.change) : '收盤行情沒有這檔',
        tone: row.volume?.change,
      },
      {
        label: `${row.pair.us} ADR`,
        value: row.adr ? formatPct(row.adr.changePct) : '美股清單未抓 TSM',
        tone: row.adr?.changePct,
      },
    ]),
  });

  const elec = tw
    ? pickIndex(
        tw.indices,
        (name) =>
          (name === '電子類指數' || name.includes('電子類發行量加權股價指數')) &&
          !name.includes('報酬')
      )
    : undefined;
  const financeIdx = tw
    ? pickIndex(
        tw.indices,
        (name) => name === '金融保險類指數' || name.includes('金融保險類發行量')
      )
    : undefined;
  const usSemi = themeChange(us?.megaCaps ?? [], US_SEMI);
  const usFinance = themeChange(us?.megaCaps ?? [], US_FINANCE);
  const twSemiFlow = tw ? themeFlowNet(tw.foreignFlows, TW_SEMI) : null;
  const twFinanceFlow = tw ? themeFlowNet(tw.foreignFlows, TW_FINANCE) : null;

  findings.push({
    id: 'themes',
    title: '半導體／金融主題籃',
    verdict: elec || financeIdx || usSemi != null ? 'thematic' : 'weak',
    verdictLabel: VERDICT_LABEL[elec || financeIdx || usSemi != null ? 'thematic' : 'weak'],
    score: 55,
    why: '指數與外資流向可以對美股同業均漲跌，用來回答「資金有沒有往同一主題跑」。不能把張數和美元成交量加在一起。',
    evidence: [
      { label: '電子指數', value: formatPct(elec?.changePct), tone: elec?.changePct },
      { label: '金融保險指數', value: formatPct(financeIdx?.changePct), tone: financeIdx?.changePct },
      { label: '半導體外資', value: formatShares(twSemiFlow), tone: twSemiFlow },
      { label: '金融外資', value: formatShares(twFinanceFlow), tone: twFinanceFlow },
      { label: 'NVDA+AVGO 均漲跌', value: formatPct(usSemi), tone: usSemi },
      { label: '美金融均漲跌', value: formatPct(usFinance), tone: usFinance },
    ],
  });

  const volumeSymbols = new Set((tw?.volumeLeaders ?? []).map((row) => row.symbol));
  const overlap = (tw?.foreignFlows ?? []).filter(
    (row) => row.inTw50 && volumeSymbols.has(row.symbol)
  );
  const topShare = tw ? flowAbsShare(tw.foreignFlows, 10) : null;
  const volumeLeaders: TwVolumeRow[] = tw?.volumeLeaders ?? [];
  findings.push({
    id: 'tw-internal',
    title: '外資明細 × 全日收盤行情 × 台灣 50',
    verdict: overlap.length >= 3 ? 'joinable' : 'weak',
    verdictLabel: VERDICT_LABEL[overlap.length >= 3 ? 'joinable' : 'weak'],
    score: overlap.length >= 3 ? 84 : 40,
    why: '這三張台股表共用股票代號，最適合講「誰被買、量排哪、是不是權值股」。全日收盤表適合查詢與對齊，不宜整表硬併成單一指標。',
    evidence: [
      { label: '三表重疊', value: `${overlap.length} 檔` },
      { label: '前 10 大外資占絕對買賣超', value: formatPct(topShare) },
      ...overlap.slice(0, 3).map((row) => {
        const volume = volumeLeaders.find((item) => item.symbol === row.symbol);
        return {
          label: `${row.symbol} ${row.name}`,
          value: `外資 ${formatShares(row.net)} · 量排名 ${volume?.rank ?? '—'}`,
          tone: row.net,
        };
      }),
    ],
  });

  findings.push({
    id: 'dump',
    title: '全量穩定幣／TVL／指數／外資明細',
    verdict: 'noise',
    verdictLabel: VERDICT_LABEL.noise,
    score: 18,
    why: '這些列幾乎沒有跨表主鍵。存進 IndexedDB 的價值是離線重看與覆寫最新快照，不是拿 300～1300 列去做笛卡爾整合。',
    evidence: [
      { label: '穩定幣列', value: formatNumber(stables.length, 0) },
      { label: 'TVL 鏈列', value: formatNumber(chains.length, 0) },
      { label: '台股指數列', value: formatNumber(tw?.indices.length, 0) },
      { label: '外資明細列', value: formatNumber(tw?.foreignFlows.length, 0) },
    ],
  });

  const joinable = findings.filter((item) => item.verdict === 'joinable').length;
  const headline =
    joinable >= 2
      ? `有 ${joinable} 組資料可以直接對齊；其餘只適合主題並排，不要把全表硬併。`
      : '跨市共同主鍵不足，先把同市場對齊做好，再談台／美／加密合併。';

  return {
    headline,
    summary:
      '整合有意義的條件是「同一資產或同一主題、時間窗對得上」。CoinGecko 對 Binance、台股三表互查值得做；台／美／加密只在同一交易日做風險並排。全量列應留在快照裡供查詢，不要當成分析維度。',
    stats: [
      {
        label: '可對齊組數',
        value: String(joinable),
        hint: '有共同主鍵、可直接並表',
      },
      {
        label: '快照覆蓋',
        value: [global, coins.length, tw, us].filter(Boolean).length + '／4',
        hint: '全球／幣／台／美',
      },
      {
        label: '跨市日曆',
        value: sameSession ? '同一日' : '錯開',
        hint: calendarNote(twDate, usDate),
      },
    ],
    findings,
  };
}

