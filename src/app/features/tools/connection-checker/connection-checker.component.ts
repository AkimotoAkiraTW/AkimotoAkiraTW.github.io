import {
  Component,
  signal,
  inject,
  DestroyRef,
  ChangeDetectionStrategy,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { UiTextFieldComponent } from '../../../shared/components/form-primitives';
import { MatTooltipModule } from '@angular/material/tooltip';
import { STORAGE_KEYS } from '../../../core/config/storage-keys';
import { readJson, writeJson } from '../../../shared/utils/storage';
import { ToolLayoutComponent } from '../tool-layout.component';
import {
  DEFAULT_FREQUENCY_MS,
  normalizeEndpointUrl,
  normalizeFrequency,
  parseStoredEndpoints,
  type EndpointConfig,
} from './connection-checker.logic';

// ─── 資料模型 ────────────────────────────────────────────────────────────────

type StatusLight = 'idle' | 'checking' | 'success' | 'error';

interface LogEntry {
  time: string;
  message: string;
  type: 'info' | 'success' | 'error';
}

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_LOGS = 100;

interface EndpointCard extends EndpointConfig {
  id: number;
  isRunning: boolean;
  isFailing: boolean;
  status: StatusLight;
  logs: LogEntry[];
  /** 設定錯誤訊息，顯示在卡片內 */
  error: string;
}

// ─── Component ───────────────────────────────────────────────────────────────

@Component({
  selector: 'app-connection-checker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    UiTextFieldComponent,
    MatTooltipModule,
    ToolLayoutComponent,
  ],
  template: `
    <app-tool-layout 
      heading="Connection Checker" 
      description="監控多個端點的連線狀態，失敗時發送桌面通知。">
      
      <div class="tool-actions-bar">
        <button mat-raised-button color="primary" (click)="addCard()">
          <mat-icon>add</mat-icon> Add Endpoint
        </button>
      </div>

      <!-- 卡片網格 -->
      @if (cards().length === 0) {
        <mat-card appearance="outlined" class="empty-state">
          <mat-card-content>
            <mat-icon class="empty-icon">wifi_off</mat-icon>
            <p>尚未設定任何監控端點</p>
            <p class="empty-hint">點擊上方「Add Endpoint」開始新增。</p>
          </mat-card-content>
        </mat-card>
      }

      <div class="cards-grid">
        @for (card of cards(); track card.id) {
          <mat-card appearance="outlined" class="endpoint-card" [class.running]="card.isRunning">
            <mat-card-header>
              <div mat-card-avatar class="status-avatar">
                <span
                  class="status-dot"
                  [class]="'status-dot--' + card.status"
                  [matTooltip]="statusLabel(card.status)"
                ></span>
              </div>
              <mat-card-title>Endpoint Monitor</mat-card-title>
              <mat-card-subtitle>#{{ card.id }}</mat-card-subtitle>
              <button
                mat-icon-button
                class="remove-btn"
                (click)="removeCard(card.id)"
                [disabled]="card.isRunning"
                matTooltip="移除此監控（需先停止）"
              >
                <mat-icon>close</mat-icon>
              </button>
            </mat-card-header>

            <mat-card-content class="tool-form-shell">
              <ui-text-field
                class="full-width"
                label="Target URL"
                [ngModel]="card.url"
                (ngModelChange)="updateConfig(card.id, { url: $event ?? '' })"
                placeholder="https://example.com/"
              />

              <ui-text-field
                class="freq-field"
                label="頻率 (ms)"
                type="number"
                [ngModel]="card.frequencyMs"
                (ngModelChange)="updateConfig(card.id, { frequencyMs: $event })"
              />

              @if (card.error) {
                <p class="config-error" role="alert">{{ card.error }}</p>
              }

              <div class="endpoint-actions">
                <button
                  mat-raised-button
                  [color]="card.isRunning ? 'warn' : 'primary'"
                  (click)="toggleCard(card.id)"
                >
                  <mat-icon>{{ card.isRunning ? 'stop' : 'play_arrow' }}</mat-icon>
                  {{ card.isRunning ? 'Stop' : 'Start' }}
                </button>
                <button
                  mat-stroked-button
                  (click)="clearLog(card.id)"
                  [disabled]="card.logs.length === 0"
                >
                  <mat-icon>delete_sweep</mat-icon>
                  Clear
                </button>
              </div>

              <!-- 日誌區 -->
              <div class="log-box" [id]="'log-' + card.id">
                @for (entry of card.logs; track $index) {
                  <div class="log-entry" [class]="'log-entry--' + entry.type">
                    <span class="log-time">{{ entry.time }}</span>
                    <span class="log-msg">{{ entry.message }}</span>
                  </div>
                }
                @if (card.logs.length === 0) {
                  <div class="log-entry log-entry--info log-empty">Waiting to start...</div>
                }
              </div>
            </mat-card-content>
          </mat-card>
        }
      </div>
    </app-tool-layout>
  `,
  styles: [`
    .config-error { margin: 0 0 12px; color: var(--state-danger); }

    .tool-actions-bar {
      display: flex;
      justify-content: flex-end;
      margin-bottom: 24px;
    }

    /* 空狀態 */
    .empty-state {
      text-align: center;
      padding: 32px;
      margin-bottom: 24px;
    }

    .empty-icon {
      font-size: 3rem;
      width: 3rem;
      height: 3rem;
      opacity: 0.3;
      margin-bottom: 12px;
    }

    .empty-hint {
      font-size: 0.85rem;
      opacity: 0.5;
      margin-top: 4px;
    }

    /* 卡片網格 */
    .cards-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
      gap: 20px;
    }

    .endpoint-card {
      position: relative;
      transition: transform 200ms ease, box-shadow 200ms ease;
    }

    .endpoint-card:hover {
      transform: translateY(-2px);
    }

    .endpoint-card.running {
      border-color: var(--mat-sys-primary, #1976d2) !important;
    }

    /* 狀態頭像區 */
    .status-avatar {
      display: flex;
      align-items: center;
      justify-content: center;
      background: transparent !important;
    }

    /* 狀態燈 */
    .status-dot {
      display: inline-block;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #9ca3af;
      box-shadow: 0 0 0 0 transparent;
      transition: background 0.3s, box-shadow 0.3s;
    }

    .status-dot--idle      { background: #9ca3af; }
    .status-dot--checking  { background: #f59e0b; box-shadow: 0 0 6px #f59e0b; }
    .status-dot--success   { background: #10b981; box-shadow: 0 0 6px #10b981; }
    .status-dot--error {
      background: #ef4444;
      box-shadow: 0 0 6px #ef4444;
      animation: pulse-error 1.5s infinite;
    }

    @keyframes pulse-error {
      0%   { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.7); }
      70%  { box-shadow: 0 0 0 8px rgba(239, 68, 68, 0); }
      100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
    }

    /* Remove 按鈕 */
    .remove-btn {
      position: absolute !important;
      top: 8px;
      right: 8px;
    }

    .tool-form-shell {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .freq-field {
      max-width: 200px;
    }

    .endpoint-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      padding-top: 4px;
      border-top: 1px solid color-mix(in srgb, currentColor 10%, transparent);
      margin-top: 4px;
    }

    .full-width { width: 100%; }

    /* 日誌區 */
    .log-box {
      background: color-mix(in srgb, currentColor 4%, transparent);
      border: 1px solid color-mix(in srgb, currentColor 10%, transparent);
      border-radius: 8px;
      height: 180px;
      overflow-y: auto;
      padding: 8px;
      margin-top: 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .log-entry {
      display: flex;
      gap: 8px;
      font-family: 'Roboto Mono', 'Consolas', monospace;
      font-size: 0.78rem;
      padding: 3px 6px;
      border-radius: 4px;
    }

    .log-entry--info    { opacity: 0.6; }
    .log-entry--success {
      color: #059669;
      background: color-mix(in srgb, #10b981 10%, transparent);
    }
    .log-entry--error {
      color: #dc2626;
      background: color-mix(in srgb, #ef4444 10%, transparent);
    }

    .log-time { opacity: 0.7; flex-shrink: 0; }
    .log-msg  { word-break: break-all; }
    .log-empty { opacity: 0.4; font-style: italic; }

    /* 滾動條 */
    .log-box::-webkit-scrollbar { width: 6px; }
    .log-box::-webkit-scrollbar-thumb {
      background: color-mix(in srgb, currentColor 20%, transparent);
      border-radius: 3px;
    }
  `],
})
export class ConnectionCheckerComponent {
  private idCounter = 0;
  /** 每張執行中卡片的計時器與進行中請求；停止時一併中止 */
  private readonly runs = new Map<number, { timer: ReturnType<typeof setInterval>; request?: AbortController }>();

  readonly cards = signal<EndpointCard[]>(
    parseStoredEndpoints(readJson(STORAGE_KEYS.endpoints)).map(config => this.createCard(config)),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => [...this.runs.keys()].forEach(id => this.stopRun(id)));
  }

  // ─── 卡片管理 ─────────────────────────────────────────────────────────────

  addCard(): void {
    this.cards.update(list => [...list, this.createCard({ url: '', frequencyMs: DEFAULT_FREQUENCY_MS })]);
    this.persist();
  }

  removeCard(id: number): void {
    this.stopRun(id);
    this.cards.update(list => list.filter(c => c.id !== id));
    this.persist();
  }

  updateConfig(id: number, changes: Partial<EndpointConfig>): void {
    this.patchCard(id, () => ({ ...changes, error: '' }));
    this.persist();
  }

  private createCard(config: EndpointConfig): EndpointCard {
    return {
      ...config,
      id: ++this.idCounter,
      isRunning: false,
      isFailing: false,
      status: 'idle',
      error: '',
      logs: [this.log('Set up ready.', 'info')],
    };
  }

  private patchCard(id: number, change: (card: EndpointCard) => Partial<EndpointCard>): void {
    this.cards.update(list => list.map(card => (card.id === id ? { ...card, ...change(card) } : card)));
  }

  private persist(): void {
    writeJson(STORAGE_KEYS.endpoints, this.cards().map(({ url, frequencyMs }) => ({ url, frequencyMs })));
  }

  // ─── 監控切換 ─────────────────────────────────────────────────────────────

  toggleCard(id: number): void {
    const card = this.cards().find(c => c.id === id);
    if (!card) return;

    if (card.isRunning) {
      this.stopRun(id);
      this.patchCard(id, c => ({
        isRunning: false,
        isFailing: false,
        status: 'idle',
        logs: this.appendLog(c.logs, 'Monitoring stopped.', 'info'),
      }));
      return;
    }

    const target = normalizeEndpointUrl(card.url);
    if (!target.ok) {
      this.patchCard(id, () => ({ error: target.error }));
      return;
    }

    this.requestNotificationPermission();
    const frequencyMs = normalizeFrequency(card.frequencyMs);
    this.patchCard(id, c => ({
      url: target.url,
      frequencyMs,
      error: '',
      isRunning: true,
      status: 'checking',
      logs: this.appendLog(c.logs, `Monitoring started... (Every ${frequencyMs}ms)`, 'info'),
    }));
    this.persist();
    this.runs.set(id, { timer: setInterval(() => void this.performCheck(id, target.url), frequencyMs) });
    void this.performCheck(id, target.url);
  }

  private stopRun(id: number): void {
    const run = this.runs.get(id);
    if (!run) return;
    this.runs.delete(id);
    clearInterval(run.timer);
    run.request?.abort();
  }

  // ─── 連線檢查 ─────────────────────────────────────────────────────────────

  private async performCheck(id: number, url: string): Promise<void> {
    const run = this.runs.get(id);
    // 上一次還沒回應就略過，避免慢速端點堆積請求
    if (!run || run.request) return;

    const request = new AbortController();
    run.request = request;
    const timeout = setTimeout(() => request.abort(), REQUEST_TIMEOUT_MS);
    let ok = false;
    let failure = 'Connection failed!';
    try {
      const response = await fetch(url, { mode: 'no-cors', cache: 'no-store', signal: request.signal });
      // no-cors 回傳 opaque（status 0）讀不到狀態碼，能連上即視為成功
      ok = response.ok || response.type === 'opaque';
      if (!ok) failure = `Connection failed! (HTTP ${response.status})`;
    } catch {
      if (request.signal.aborted) failure = `Connection timed out (${REQUEST_TIMEOUT_MS / 1000}s)`;
    } finally {
      clearTimeout(timeout);
      run.request = undefined;
    }

    // 等待期間已停止或重新啟動，結果作廢
    if (this.runs.get(id) !== run) return;

    const wasFailing = this.cards().find(c => c.id === id)?.isFailing ?? false;
    const message = ok ? (wasFailing ? 'Connection recovered.' : 'Connection OK') : failure;
    this.patchCard(id, c => ({
      status: ok ? 'success' : 'error',
      isFailing: !ok,
      logs: this.appendLog(c.logs, message, ok ? 'success' : 'error'),
    }));

    if (ok && wasFailing) this.sendNotification('✅ Connection Recovered', `Successfully reconnected to ${url}`);
    if (!ok && !wasFailing) this.sendNotification('❌ Connection Failed', `Unable to connect to ${url}`);
  }

  // ─── 日誌管理 ─────────────────────────────────────────────────────────────

  clearLog(id: number): void {
    this.patchCard(id, () => ({ logs: [] }));
  }

  private log(message: string, type: LogEntry['type']): LogEntry {
    return { time: this.now(), message, type };
  }

  private appendLog(logs: LogEntry[], message: string, type: LogEntry['type']): LogEntry[] {
    return [...logs, this.log(message, type)].slice(-MAX_LOGS);
  }

  // ─── 工具方法 ─────────────────────────────────────────────────────────────

  statusLabel(status: StatusLight): string {
    const map: Record<StatusLight, string> = {
      idle: '未啟動',
      checking: '監控中...',
      success: '連線正常',
      error: '連線失敗',
    };
    return map[status];
  }

  private now(): string {
    const d = new Date();
    return [d.getHours(), d.getMinutes(), d.getSeconds()]
      .map(n => String(n).padStart(2, '0'))
      .join(':');
  }

  /** 必須由使用者操作觸發，Safari／Firefox 會直接擋掉載入時的請求 */
  private requestNotificationPermission(): void {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
  }

  private sendNotification(title: string, body: string): void {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  }
}
