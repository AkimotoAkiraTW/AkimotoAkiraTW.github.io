import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { FeedTab, FeedView } from './market-brief.feed';

@Component({
  selector: 'app-market-feed-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule],
  template: `
    <section class="feed-panel" [attr.data-paused]="paused()">
      <header>
        <div>
          <strong>資料來源</strong>
          <p>
            @if (paused()) { 自動更新已暫停，手動重整仍可用。 }
            @else if (hasAuto()) { 有自動更新的來源每 60 秒重抓一次。 }
            @else { 此頁沒有自動輪詢，只在手動重整時訪問 API。 }
          </p>
        </div>
        <div class="feed-actions">
          <button mat-stroked-button type="button" (click)="refreshTab.emit(tab())" [disabled]="busy()">
            <mat-icon svgIcon="feed-refresh" [class.spin]="busy()"></mat-icon>
            {{ tab() === 'all' ? '更新全部資料集' : '更新本頁' }}
          </button>
          <button mat-stroked-button type="button" (click)="togglePause.emit()">
            <mat-icon [svgIcon]="paused() ? 'feed-play' : 'feed-pause'"></mat-icon>
            {{ paused() ? '繼續自動更新' : '暫停自動更新' }}
          </button>
        </div>
      </header>

      <div class="feed-scroller" tabindex="0" role="region" aria-label="資料集更新狀態">
        <div class="feed-track">
          @for (item of sources(); track item.id) {
            <article class="feed-card" [attr.data-status]="item.status">
              <div class="feed-card-head">
                <span class="feed-name">{{ item.label }}</span>
                <button
                  mat-icon-button
                  type="button"
                  [disabled]="item.status === 'loading'"
                  (click)="refreshOne.emit(item.id)"
                  [attr.aria-label]="'更新 ' + item.label">
                  <mat-icon svgIcon="feed-refresh" [class.spin]="item.status === 'loading'"></mat-icon>
                </button>
              </div>
              <small>{{ item.source }}</small>
              <small>{{ item.fetchedLabel }}</small>
              @if (item.detail) {
                <small>{{ item.detail }}</small>
              }
              @if (item.error) {
                <small class="feed-error">{{ item.error }}</small>
              }
              <span class="feed-state">{{ statusLabel(item) }}</span>
            </article>
          }
        </div>
      </div>
    </section>
  `,
  styles: `
    .feed-panel {
      margin-bottom: var(--space-2xl);
      padding: var(--space-lg) var(--space-xl);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-lg);
      background: var(--surface-color);
    }
    .feed-panel[data-paused='true'] {
      box-shadow: inset 3px 0 0 var(--state-warning);
    }
    header {
      display: flex;
      justify-content: space-between;
      gap: var(--space-lg);
      align-items: flex-start;
      margin-bottom: var(--space-md);
    }
    header p, small {
      margin: 4px 0 0;
      color: var(--text-muted);
      font-size: 12px;
    }
    .feed-actions { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
    .feed-scroller {
      overflow-x: scroll;
      overflow-y: hidden;
      padding-bottom: 8px;
      scrollbar-gutter: stable;
    }
    .feed-scroller::-webkit-scrollbar { height: 10px; }
    .feed-scroller::-webkit-scrollbar-thumb {
      background: color-mix(in srgb, var(--text-muted) 55%, transparent);
      border-radius: 999px;
    }
    .feed-track {
      display: flex;
      flex-wrap: nowrap;
      gap: var(--space-md);
      min-width: min-content;
    }
    .feed-card {
      flex: 0 0 220px;
      width: 220px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: var(--space-md) var(--space-lg);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-lg);
      background: var(--surface-alt);
      min-height: 132px;
    }
    .feed-card[data-status='ok'] { box-shadow: inset 3px 0 0 var(--state-success); }
    .feed-card[data-status='loading'] { box-shadow: inset 3px 0 0 var(--state-info); }
    .feed-card[data-status='error'] { box-shadow: inset 3px 0 0 var(--state-danger); }
    .feed-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      margin: 0 -8px 0 0;
    }
    .feed-name { font-weight: 700; line-height: 1.3; }
    .feed-state { margin-top: auto; padding-top: 6px; font-size: 12px; font-weight: 700; color: var(--text-muted); }
    .feed-card[data-status='ok'] .feed-state { color: var(--state-success); }
    .feed-card[data-status='loading'] .feed-state { color: var(--state-info); }
    .feed-card[data-status='error'] .feed-state { color: var(--state-danger); }
    .feed-error { color: var(--state-danger); }
    .spin { animation: feed-spin 1s linear infinite; }
    @keyframes feed-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
    @media (max-width: 700px) {
      header { flex-direction: column; align-items: stretch; }
    }
  `,
})
export class MarketFeedPanelComponent {
  readonly tab = input.required<FeedTab | 'all'>();
  readonly sources = input<FeedView[]>([]);
  readonly paused = input(false);
  readonly busy = input(false);

  readonly refreshOne = output<FeedView['id']>();
  readonly refreshTab = output<FeedTab | 'all'>();
  readonly togglePause = output<void>();

  hasAuto(): boolean {
    return this.sources().some((item) => item.auto);
  }

  statusLabel(item: FeedView): string {
    if (item.status === 'loading') return '更新中';
    if (item.status === 'error') return '失敗';
    if (item.status === 'ok') return this.paused() && item.auto ? '已暫停' : '已更新';
    return '未載入';
  }
}
