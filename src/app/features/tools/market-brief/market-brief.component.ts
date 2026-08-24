import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { interval } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { MatTabsModule } from '@angular/material/tabs';
import { ResponsiveTableComponent } from '../../../shared/components/responsive-table/responsive-table.component';
import { ToolLayoutComponent } from '../tool-layout.component';
import {
  changeTone,
  formatCompact,
  formatNumber,
  formatPct,
  formatShares,
  formatTaipeiDateTime,
  formatTwseDate,
} from './market-brief.models';
import { getMarketSession, type MarketSessionSnapshot } from './market-session';
import { TAIWAN_50 } from './universe';
import { FINMIND_SOURCE } from './sources/finmind';
import { TWSE_SOURCE } from './sources/twse';
import { MARKET_CAP_PAGE_SIZE } from './sources/coingecko';
import { MarketBriefFeed, type FeedTab } from './market-brief.feed';
import { analyzeMarketIntegration } from './market-brief.analysis';
import { registerFeedIcons } from './feed-icons';
import { MarketFeedPanelComponent } from './feed-panel.component';
import {
  COIN_TABLE,
  FLOW_TABLE,
  INDEX_TABLE,
  STABLE_TABLE,
  TICKER_TABLE,
  TVL_TABLE,
  US_TABLE,
  VOLUME_TABLE,
  presentChains,
  presentCoins,
  presentFlows,
  presentIndices,
  presentStables,
  presentTickers,
  presentUs,
  presentVolume,
} from './market-brief.display';

const CRYPTO_POLL_MS = 60_000;
const CLOCK_POLL_MS = 30_000;
const TABLE_VISIBLE_ROWS = 10;

@Component({
  selector: 'app-market-brief',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    MatTabsModule,
    ToolLayoutComponent,
    ResponsiveTableComponent,
    MarketFeedPanelComponent,
  ],
  template: `
    <app-tool-layout
      heading="金融市場快報"
      description="純前端整理加密貨幣近即時行情，以及台股／美股最近交易日重點。資料直接來自公開 API，沒有後端代理。"
      [fullWidth]="true">
      <div header-extra class="toolbar">
        <span class="toolbar-meta">
          表格預設可見 {{ tableRows }} 列，可捲動看其餘資料。
          @if (feed.persistCount()) {
            IndexedDB 快照 {{ feed.persistCount() }} 份
            @if (feed.persistAt()) {
              · 最近寫入 {{ formatTaipeiDateTime(feed.persistAt()) }}
            }
          }
        </span>
      </div>

      <section class="session-strip" aria-label="市場時段">
        <div class="clock">
          <span class="clock-label">台北時間</span>
          <strong>{{ session().taipeiLabel }}</strong>
        </div>
        @for (chip of session().chips; track chip.id) {
          <div class="session-chip" [attr.data-state]="chip.state">
            <span class="chip-name">{{ chip.name }}</span>
            <strong>{{ chip.stateLabel }}</strong>
            <small>{{ chip.hint }}</small>
          </div>
        }
      </section>

      @if (report(); as analysis) {
        <p class="analysis-headline">{{ analysis.headline }}</p>
      }
      @if (fetchErrors().length) {
        <p class="error-line">
          部分來源更新失敗，畫面與 IndexedDB 仍保留上次成功快照：{{ fetchErrors().join('；') }}
        </p>
      }

      <mat-tab-group
        class="market-tabs"
        animationDuration="0ms"
        [selectedIndex]="selectedTab()"
        (selectedIndexChange)="selectedTab.set($event)">
        <mat-tab>
          <ng-template mat-tab-label>
            <mat-icon>currency_bitcoin</mat-icon>
            加密貨幣
            @if (feed.tabBusy('crypto')) {
              <small class="tab-flag">更新中</small>
            }
          </ng-template>
          <section class="panel tab-panel">
            <header class="panel-head">
              <div>
                <h2>加密貨幣</h2>
                <p>市值排行一次抓 CoinGecko 單頁上限 {{ marketCapSize }} 名；表格只負責顯示已整理好的欄位。</p>
              </div>
            </header>

            <app-market-feed-panel
              tab="crypto"
              [sources]="cryptoFeeds()"
              [paused]="feed.paused()"
              [busy]="feed.tabBusy('crypto')"
              (refreshOne)="refreshSource($event)"
              (refreshTab)="refreshTab($event)"
              (togglePause)="feed.togglePause()" />

            <div class="stat-grid">
              <article class="stat-card">
                <span>總市值</span>
                <strong>{{ formatCompact(globalData()?.totalMarketCapUsd) }}</strong>
                <small [class]="toneClass(globalData()?.marketCapChange24h)">
                  24h {{ formatPct(globalData()?.marketCapChange24h) }}
                </small>
              </article>
              <article class="stat-card">
                <span>BTC 主導</span>
                <strong>{{ formatNumber(globalData()?.btcDominance) }}%</strong>
                <small>ETH {{ formatNumber(globalData()?.ethDominance) }}%</small>
              </article>
              <article class="stat-card">
                <span>24h 成交量</span>
                <strong>{{ formatCompact(globalData()?.totalVolumeUsd) }}</strong>
                <small [class]="toneClass(globalData()?.volumeChange24h)">
                  24h {{ formatPct(globalData()?.volumeChange24h) }}
                </small>
              </article>
              <article class="stat-card">
                <span>活躍幣／交易所</span>
                <strong>{{ formatNumber(globalData()?.activeCoins, 0) }}</strong>
                <small>{{ formatNumber(globalData()?.marketCount, 0) }} 個市場</small>
              </article>
              <article class="stat-card">
                <span>Binance</span>
                <strong>{{ feed.exchangeOk() ? '可達' : '未連上' }}</strong>
                <small>公開 API 探活，不是完整交易所新聞</small>
              </article>
            </div>

            <h3>市值排行（{{ coinRows().length }}）</h3>
            <app-responsive-table
              [data]="coinRows()"
              [displayedColumns]="coinTable.columns"
              [columnLabels]="coinTable.labels"
              [visibleRows]="tableRows" />

            <h3>穩定幣（{{ stableRows().length }}）</h3>
            <app-responsive-table
              [data]="stableRows()"
              [displayedColumns]="stableTable.columns"
              [columnLabels]="stableTable.labels"
              [visibleRows]="tableRows" />

            <h3>鏈上 TVL（{{ tvlRows().length }}）</h3>
            <app-responsive-table
              [data]="tvlRows()"
              [displayedColumns]="tvlTable.columns"
              [columnLabels]="tvlTable.labels"
              [visibleRows]="tableRows" />

            <h3>Binance USDT 成交額排行（{{ tickerRows().length }}）</h3>
            <app-responsive-table
              [data]="tickerRows()"
              [displayedColumns]="tickerTable.columns"
              [columnLabels]="tickerTable.labels"
              [visibleRows]="tableRows" />
          </section>
        </mat-tab>

        <mat-tab>
          <ng-template mat-tab-label>
            <mat-icon>account_balance</mat-icon>
            台股
            @if (feed.tabBusy('tw')) {
              <small class="tab-flag">更新中</small>
            }
          </ng-template>
          <section class="panel tab-panel">
            <header class="panel-head">
              <div>
                <h2>台股</h2>
                <p>證交所收盤／日資料。台灣 50 為固定成分清單（{{ tw50Count }} 檔），不是即時市值排名。</p>
              </div>
            </header>

            <app-market-feed-panel
              tab="tw"
              [sources]="twFeeds()"
              [paused]="feed.paused()"
              [busy]="feed.tabBusy('tw')"
              (refreshOne)="refreshSource($event)"
              (refreshTab)="refreshTab($event)"
              (togglePause)="feed.togglePause()" />

            @if (twResult(); as result) {
              <p class="source-line">
                {{ result.source }}
                @if (result.ok) {
                  · 交易日 {{ formatTwseDate(result.data.date) }}
                }
              </p>
              @if (result.ok) {
                <div class="stat-grid compact">
                  @for (index of result.data.highlightIndices; track index.id) {
                    <article class="stat-card">
                      <span>{{ index.name }}</span>
                      <strong>{{ formatNumber(index.close) }}</strong>
                      <small [class]="toneClass(index.changePct)">
                        {{ formatNumber(index.change) }}（{{ formatPct(index.changePct) }}）
                      </small>
                    </article>
                  }
                  <article class="stat-card">
                    <span>外資及陸資合計買賣超</span>
                    <strong [class]="toneClass(result.data.foreignNetShares)">
                      {{ formatShares(result.data.foreignNetShares) }}
                    </strong>
                    <small>全市場 {{ result.data.foreignFlows.length }} 檔加總</small>
                  </article>
                </div>
              } @else {
                <p class="error-line">{{ result.error }}</p>
              }
            }

            <h3>全部指數（{{ indexRows().length }}）</h3>
            <app-responsive-table
              [data]="indexRows()"
              [displayedColumns]="indexTable.columns"
              [columnLabels]="indexTable.labels"
              [visibleRows]="tableRows" />

            <h3>外資及陸資明細（{{ flowRows().length }}）</h3>
            <app-responsive-table
              [data]="flowRows()"
              [displayedColumns]="flowTable.columns"
              [columnLabels]="flowTable.labels"
              [visibleRows]="tableRows" />

            <div class="split">
              <div>
                <h3>台灣 50 成分：外資買超（{{ tw50BuyRows().length }}）</h3>
                <app-responsive-table
                  [data]="tw50BuyRows()"
                  [displayedColumns]="flowTable.columns"
                  [columnLabels]="flowTable.labels"
                  [visibleRows]="tableRows" />
              </div>
              <div>
                <h3>台灣 50 成分：外資賣超（{{ tw50SellRows().length }}）</h3>
                <app-responsive-table
                  [data]="tw50SellRows()"
                  [displayedColumns]="flowTable.columns"
                  [columnLabels]="flowTable.labels"
                  [visibleRows]="tableRows" />
              </div>
            </div>

            <h3>全日收盤行情（依成交股數，{{ volumeRows().length }}）</h3>
            <app-responsive-table
              [data]="volumeRows()"
              [displayedColumns]="volumeTable.columns"
              [columnLabels]="volumeTable.labels"
              [visibleRows]="tableRows" />
          </section>
        </mat-tab>

        <mat-tab>
          <ng-template mat-tab-label>
            <mat-icon>public</mat-icon>
            美股
            @if (feed.tabBusy('us')) {
              <small class="tab-flag">更新中</small>
            }
          </ng-template>
          <section class="panel tab-panel">
            <header class="panel-head">
              <div>
                <h2>美股</h2>
                <p>FinMind 日線，一檔一次請求（匿名約 300 次/時）。指數用 SPY／QQQ／DIA 代理；個股為固定巨型股＋TSM。</p>
              </div>
            </header>

            <app-market-feed-panel
              tab="us"
              [sources]="usFeeds()"
              [paused]="feed.paused()"
              [busy]="feed.tabBusy('us')"
              (refreshOne)="refreshSource($event)"
              (refreshTab)="refreshTab($event)"
              (togglePause)="feed.togglePause()" />

            <h3>指數 ETF（{{ usIndexRows().length }}）</h3>
            <app-responsive-table
              [data]="usIndexRows()"
              [displayedColumns]="usTable.columns"
              [columnLabels]="usTable.labels"
              [visibleRows]="tableRows" />

            <h3>巨型股（{{ usMegaRows().length }}）</h3>
            <app-responsive-table
              [data]="usMegaRows()"
              [displayedColumns]="usTable.columns"
              [columnLabels]="usTable.labels"
              [visibleRows]="tableRows" />
          </section>
        </mat-tab>

        <mat-tab>
          <ng-template mat-tab-label>
            <mat-icon>hub</mat-icon>
            整合觀察
          </ng-template>
          <section class="panel tab-panel">
            <header class="panel-head">
              <div>
                <h2>資料集整合觀察</h2>
                <p>狀態與更新行為與其他頁籤相同。這裡評估共同主鍵與時間窗，不是投資建議。</p>
              </div>
            </header>

            <app-market-feed-panel
              tab="all"
              [sources]="feed.views()"
              [paused]="feed.paused()"
              [busy]="feed.tabBusy('all')"
              (refreshOne)="refreshSource($event)"
              (refreshTab)="refreshTab($event)"
              (togglePause)="feed.togglePause()" />

            @if (report(); as analysis) {
              <div class="stat-grid compact">
                @for (stat of analysis.stats; track stat.label) {
                  <article class="stat-card">
                    <span>{{ stat.label }}</span>
                    <strong>{{ stat.value }}</strong>
                    <small>{{ stat.hint }}</small>
                  </article>
                }
              </div>
              <p class="source-line">{{ analysis.summary }}</p>
              @for (finding of analysis.findings; track finding.id) {
                <article class="finding" [attr.data-verdict]="finding.verdict">
                  <header>
                    <div>
                      <h3>{{ finding.title }}</h3>
                      <p>{{ finding.why }}</p>
                    </div>
                    <span class="verdict">{{ finding.verdictLabel }} · {{ finding.score }}</span>
                  </header>
                  <ul>
                    @for (item of finding.evidence; track item.label) {
                      <li>
                        <span>{{ item.label }}</span>
                        <strong [class]="toneClass(item.tone)">{{ item.value }}</strong>
                      </li>
                    }
                  </ul>
                </article>
              }
            } @else {
              <p class="source-line">等待快照或 API 結果後再評估整合意義。</p>
            }
          </section>
        </mat-tab>
      </mat-tab-group>

      <aside class="disclaimer">
        <mat-icon>info</mat-icon>
        <p>
          本頁僅整理公開市場資料，不是投資建議。加密貨幣為第三方即時／近即時報價；台股來自 {{ twseSource }} 收盤資料；美股來自 {{ finmindSource }} 日線，可能延遲。
          無法顯示台指期夜盤或付費鏈上指標。資料時間以各表來源戳記為準。
        </p>
      </aside>
    </app-tool-layout>
  `,
  styles: `
    .toolbar { display: flex; flex-wrap: wrap; gap: var(--space-sm); align-items: center; margin-top: var(--space-lg); }
    .toolbar-meta { color: var(--text-muted); font-size: 13px; }
    .session-strip {
      display: grid;
      grid-template-columns: minmax(180px, 1.2fr) repeat(3, minmax(140px, 1fr));
      gap: var(--space-md);
      margin-bottom: var(--space-2xl);
    }
    .market-tabs { margin-bottom: var(--space-3xl); }
    .market-tabs ::ng-deep .mat-mdc-tab-header {
      border-bottom: 1px solid var(--border-color);
      margin-bottom: var(--space-lg);
    }
    .market-tabs ::ng-deep .mat-mdc-tab .mdc-tab-indicator__content--underline {
      border-color: var(--accent-color) !important;
    }
    .market-tabs ::ng-deep .mat-mdc-tab.mdc-tab--active .mdc-tab__text-label {
      color: var(--accent-color) !important;
      font-weight: 700 !important;
    }
    .market-tabs ::ng-deep .mdc-tab__text-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-weight: 600 !important;
    }
    .tab-flag { color: var(--text-muted); font-size: 11px; font-weight: 600; }
    .tab-panel { margin-bottom: 0; }
    .clock, .session-chip, .stat-card, .panel, .disclaimer {
      background: var(--surface-color);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-lg);
    }
    .clock, .session-chip { padding: var(--space-lg); display: flex; flex-direction: column; gap: 4px; }
    .clock-label, .chip-name, .stat-card span {
      color: var(--text-muted);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .session-chip[data-state='open'] { box-shadow: inset 3px 0 0 var(--state-success); }
    .session-chip[data-state='pre'],
    .session-chip[data-state='after'] { box-shadow: inset 3px 0 0 var(--state-warning); }
    .session-chip[data-state='closed'] { box-shadow: inset 3px 0 0 var(--text-muted); }
    .panel { padding: var(--space-2xl); margin-bottom: var(--space-3xl); }
    .panel-head {
      display: flex;
      justify-content: space-between;
      gap: var(--space-lg);
      align-items: flex-start;
      margin-bottom: var(--space-xl);
    }
    .panel h2, .panel h3 { margin: 0 0 6px; }
    .panel h3 { margin-top: var(--space-2xl); }
    .panel p { margin: 0; color: var(--text-secondary); }
    .stat-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: var(--space-md);
    }
    .stat-card { padding: var(--space-lg); display: flex; flex-direction: column; gap: 6px; }
    .stat-card strong, .clock strong, .session-chip strong { font-size: 1.25rem; }
    .split { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2xl); }
    .source-line { color: var(--text-muted); font-size: 12px; margin: var(--space-sm) 0 var(--space-md); }
    .error-line { color: var(--state-danger); margin: var(--space-sm) 0; }
    .tone-up { color: var(--state-success); font-weight: 700; }
    .tone-down { color: var(--state-danger); font-weight: 700; }
    .tone-flat { color: var(--text-secondary); }
    .disclaimer {
      display: flex;
      gap: var(--space-md);
      padding: var(--space-xl);
      align-items: flex-start;
      color: var(--text-secondary);
    }
    .disclaimer mat-icon { color: var(--state-info); }
    .analysis-headline { margin: 0 0 var(--space-xl); color: var(--text-secondary); font-size: 14px; }
    .finding {
      margin-top: var(--space-2xl);
      padding: var(--space-xl);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-lg);
      background: var(--surface-color);
    }
    .finding[data-verdict='joinable'] { box-shadow: inset 3px 0 0 var(--state-success); }
    .finding[data-verdict='thematic'] { box-shadow: inset 3px 0 0 var(--state-info); }
    .finding[data-verdict='weak'] { box-shadow: inset 3px 0 0 var(--state-warning); }
    .finding[data-verdict='noise'] { box-shadow: inset 3px 0 0 var(--text-muted); }
    .finding header {
      display: flex;
      justify-content: space-between;
      gap: var(--space-lg);
      align-items: flex-start;
    }
    .finding h3 { margin: 0 0 6px; }
    .finding p { margin: 0; color: var(--text-secondary); }
    .finding .verdict { flex-shrink: 0; font-size: 12px; font-weight: 700; color: var(--text-muted); }
    .finding ul {
      list-style: none;
      margin: var(--space-lg) 0 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: var(--space-sm) var(--space-lg);
    }
    .finding li { display: flex; justify-content: space-between; gap: var(--space-md); font-size: 13px; }
    .finding li span { color: var(--text-muted); }
    @media (max-width: 900px) {
      .session-strip, .split, .finding header { grid-template-columns: 1fr; }
      .finding header { flex-direction: column; }
    }
  `,
})
export class MarketBriefComponent {
  private readonly destroyRef = inject(DestroyRef);
  readonly feed = inject(MarketBriefFeed);

  readonly formatCompact = formatCompact;
  readonly formatNumber = formatNumber;
  readonly formatPct = formatPct;
  readonly formatShares = formatShares;
  readonly formatTwseDate = formatTwseDate;
  readonly formatTaipeiDateTime = formatTaipeiDateTime;
  readonly tw50Count = TAIWAN_50.length;
  readonly twseSource = TWSE_SOURCE;
  readonly finmindSource = FINMIND_SOURCE;
  readonly marketCapSize = MARKET_CAP_PAGE_SIZE;
  readonly tableRows = TABLE_VISIBLE_ROWS;
  readonly coinTable = COIN_TABLE;
  readonly stableTable = STABLE_TABLE;
  readonly tvlTable = TVL_TABLE;
  readonly tickerTable = TICKER_TABLE;
  readonly indexTable = INDEX_TABLE;
  readonly flowTable = FLOW_TABLE;
  readonly volumeTable = VOLUME_TABLE;
  readonly usTable = US_TABLE;

  readonly selectedTab = signal(0);
  readonly session = signal<MarketSessionSnapshot>(getMarketSession());

  readonly globalData = computed(() => {
    const result = this.feed.global();
    return result?.ok ? result.data : null;
  });
  readonly twResult = computed(() => this.feed.tw());
  readonly cryptoFeeds = computed(() => this.feed.viewsFor('crypto'));
  readonly twFeeds = computed(() => this.feed.viewsFor('tw'));
  readonly usFeeds = computed(() => this.feed.viewsFor('us'));
  readonly coinRows = computed(() => {
    const result = this.feed.coins();
    return result?.ok ? presentCoins(result.data) : [];
  });
  readonly stableRows = computed(() => {
    const result = this.feed.stables();
    return result?.ok ? presentStables(result.data) : [];
  });
  readonly tvlRows = computed(() => {
    const result = this.feed.tvl();
    return result?.ok ? presentChains(result.data) : [];
  });
  readonly tickerRows = computed(() => {
    const result = this.feed.tickers();
    return result?.ok ? presentTickers(result.data) : [];
  });
  readonly indexRows = computed(() => {
    const result = this.twResult();
    return result?.ok ? presentIndices(result.data.indices) : [];
  });
  readonly flowRows = computed(() => {
    const result = this.twResult();
    return result?.ok ? presentFlows(result.data.foreignFlows) : [];
  });
  readonly tw50BuyRows = computed(() => {
    const result = this.twResult();
    return result?.ok ? presentFlows(result.data.tw50Buys) : [];
  });
  readonly tw50SellRows = computed(() => {
    const result = this.twResult();
    return result?.ok ? presentFlows(result.data.tw50Sells) : [];
  });
  readonly volumeRows = computed(() => {
    const result = this.twResult();
    return result?.ok ? presentVolume(result.data.volumeLeaders) : [];
  });
  readonly usIndexRows = computed(() => {
    const result = this.feed.us();
    return result?.ok ? presentUs(result.data.indices) : [];
  });
  readonly usMegaRows = computed(() => {
    const result = this.feed.us();
    return result?.ok ? presentUs(result.data.megaCaps) : [];
  });
  readonly fetchErrors = computed(() =>
    this.feed.views()
      .filter((item) => item.error)
      .map((item) => `${item.source}／${item.label}：${item.error}`)
  );
  readonly report = computed(() =>
    analyzeMarketIntegration({
      global: this.feed.global(),
      coins: this.feed.coins(),
      stables: this.feed.stables(),
      tvl: this.feed.tvl(),
      tickers: this.feed.tickers(),
      tw: this.feed.tw(),
      us: this.feed.us(),
    })
  );

  constructor() {
    registerFeedIcons();
    void this.bootstrap();

    interval(CRYPTO_POLL_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        void this.feed.tickAuto();
      });

    interval(CLOCK_POLL_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.session.set(getMarketSession()));
  }

  refreshSource(id: Parameters<MarketBriefFeed['refresh']>[0]): void {
    void this.feed.refresh(id);
  }

  refreshTab(tab: FeedTab | 'all'): void {
    void this.feed.refreshTab(tab);
  }

  toneClass(value: number | null | undefined): string {
    return `tone-${changeTone(value ?? null)}`;
  }

  private async bootstrap(): Promise<void> {
    await this.feed.hydrate();
    await this.feed.refreshTab('all');
  }
}
