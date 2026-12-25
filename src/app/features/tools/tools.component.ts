import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BackupService, parseBackup } from '../../core/services/backup.service';
import { DataService } from '../../core/services/data.service';
import { ToolPreferencesService } from '../../core/services/tool-preferences.service';
import { SITE_CONFIG } from '../../core/config/site.config';
import type { ToolEntry } from '../../core/models/tool.model';
import { filterTools, type CategoryFilter } from './tools.filter';

/**
 * ToolsComponent
 * 工具清單單一事實來源：assets/data/tools.json
 * 新增工具：
 *   npm run tool:create -- <tool-id>
 *   或手動：component + app.routes.ts + tools.json，再 npm run content
 */
@Component({
  selector: 'app-tools',
  standalone: true,
  host: { '(document:keydown)': 'onKeydown($event)' },
  imports: [RouterLink, MatCardModule, MatIconModule, MatButtonModule],
  template: `
    <!-- Header：維持 content-container 置中 -->
    <div class="content-container">
      <header class="page-header">
        <h1>{{ cfg.navLabels.tools }}</h1>
        <p>收集了一些日常開發中常用的小工具。</p>
      </header>
    </div>

    <!-- Grid：獨立寬容器，充分利用水平空間 -->
    <div class="tools-grid-wrapper">
      <div class="tools-toolbar">
        <div class="search-box">
          <mat-icon aria-hidden="true">search</mat-icon>
          <input
            #searchInput
            type="search"
            aria-label="搜尋工具"
            placeholder="搜尋工具（快速鍵 /）"
            [value]="query()"
            (input)="query.set(searchInput.value)"
            (keydown.enter)="openFirst($event)"
          />
        </div>
        <div class="category-group" role="group" aria-label="工具分類">
          @for (option of categories; track option.value) {
            <button
              type="button"
              class="category-chip"
              [class.active]="category() === option.value"
              [attr.aria-pressed]="category() === option.value"
              (click)="category.set(option.value)"
            >{{ option.label }}</button>
          }
        </div>
      </div>

      @if (recentTools().length > 0) {
        <nav class="recent-row" aria-label="最近使用">
          <span>最近使用</span>
          @for (tool of recentTools(); track tool.id) {
            <a class="recent-link" [routerLink]="['/tools', tool.route]">
              <mat-icon aria-hidden="true">{{ tool.icon }}</mat-icon>{{ tool.name }}
            </a>
          }
        </nav>
      }

      <div class="tools-grid">
        @for (tool of visibleTools(); track tool.id) {
          <mat-card class="tool-card" appearance="outlined">
            <mat-card-header>
              <div class="tool-icon-wrap" mat-card-avatar>
                <mat-icon>{{ tool.icon }}</mat-icon>
              </div>
              <mat-card-title>{{ tool.name }}</mat-card-title>
              <mat-card-subtitle>{{ tool.description }}</mat-card-subtitle>
            </mat-card-header>
            <mat-card-actions class="card-actions">
              <button
                mat-icon-button
                type="button"
                class="pin-btn"
                [class.pinned]="isPinned(tool.id)"
                [attr.aria-pressed]="isPinned(tool.id)"
                [attr.aria-label]="'釘選 ' + tool.name"
                [title]="isPinned(tool.id) ? '取消釘選' : '釘選到最前面'"
                (click)="preferences.togglePin(tool.id)"
              >
                <mat-icon>{{ isPinned(tool.id) ? 'star' : 'star_border' }}</mat-icon>
              </button>
              <a mat-button [routerLink]="['/tools', tool.route]">
                開啟 <mat-icon>arrow_forward</mat-icon>
              </a>
            </mat-card-actions>
          </mat-card>
        }

        @if (visibleTools().length === 0) {
          <p class="empty-state">{{ emptyMessage() }}</p>
        }
      </div>

      <section class="backup-row" aria-labelledby="backup-title">
        <div>
          <h2 id="backup-title">資料備份</h2>
          <p>客戶資料、筆記、掃描紀錄與監控端點只存在這個瀏覽器，清除瀏覽資料就會消失。備份檔未加密，請妥善保管。</p>
        </div>
        <div class="backup-actions">
          <button mat-stroked-button type="button" (click)="downloadBackup()">
            <mat-icon>download</mat-icon> 下載備份
          </button>
          <button mat-stroked-button type="button" (click)="backupInput.value = ''; backupInput.click()">
            <mat-icon>upload</mat-icon> 還原備份
          </button>
          <input #backupInput type="file" accept=".json,application/json" hidden
                 (change)="restoreBackup(backupInput.files?.[0])" />
        </div>
      </section>
    </div>
  `,
  styles: [`
    /* ── Grid wrapper：寬於 content-container，但仍置中 ── */
    .tools-grid-wrapper {
      max-width: 1280px;
      margin: 0 auto;
      padding: 0 24px 72px;
    }
    @media (min-width: 768px)  { .tools-grid-wrapper { padding: 0 40px 72px; } }
    @media (min-width: 1024px) { .tools-grid-wrapper { padding: 0 56px 72px; } }

    /* ── 搜尋、分類與最近使用 ── */
    .tools-toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 16px;
    }
    .search-box {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1 1 280px;
      min-width: 0;
      height: 44px;
      padding: 0 14px;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-md);
      background: var(--surface-color);
      color: var(--text-secondary);
    }
    .search-box:focus-within { border-color: var(--accent-color); }
    .search-box input {
      flex: 1;
      min-width: 0;
      border: 0;
      outline: 0;
      background: transparent;
      color: var(--text-primary);
      font: inherit;
    }
    .category-group { display: flex; gap: 8px; }
    .category-chip, .recent-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid var(--border-color);
      border-radius: var(--radius-pill);
      background: var(--surface-color);
      color: var(--text-secondary);
      font: inherit;
      font-size: 0.875rem;
      cursor: pointer;
    }
    .category-chip { min-height: 44px; padding: 0 18px; }
    .category-chip.active {
      border-color: var(--accent-color);
      background: var(--accent-soft);
      color: var(--text-primary);
      font-weight: 600;
    }
    .recent-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-bottom: 20px;
      color: var(--text-secondary);
      font-size: 0.875rem;
    }
    .recent-link { min-height: 36px; padding: 0 12px; }
    .recent-link:hover, .category-chip:hover { border-color: var(--accent-color); }
    .recent-link mat-icon { font-size: 16px; width: 16px; height: 16px; }

    /* ── RWD Grid：minmax(260px) → 1/2/3/4 欄自適應 ── */
    .tools-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 20px;
    }

    /* ── Card ── */
    .tool-card {
      display: flex;
      flex-direction: column;
      transition: transform 280ms cubic-bezier(0.4, 0, 0.2, 1),
                  box-shadow 280ms cubic-bezier(0.4, 0, 0.2, 1);
      border-color: var(--border-color);
      background-color: var(--surface-color);
    }
    .tool-card:hover {
      transform: translateY(-4px);
      border-color: var(--accent-color);
    }

    /* Icon 圓形背景 */
    .tool-icon-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      border-radius: 10px;
      background: var(--surface-alt);
      color: var(--accent-color);
      flex-shrink: 0;
      mat-icon { font-size: 22px; width: 22px; height: 22px; }
    }

    .card-actions { justify-content: space-between; margin-top: auto; }
    .pin-btn { color: var(--text-secondary); }
    .pin-btn.pinned { color: var(--state-warning); }

    .backup-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-top: 48px;
      padding-top: 24px;
      border-top: 1px solid var(--border-color);
    }
    .backup-row h2 { margin: 0 0 4px; font-size: 1rem; }
    .backup-row p { margin: 0; max-width: 60ch; color: var(--text-secondary); font-size: 0.875rem; }
    .backup-actions { display: flex; flex-wrap: wrap; gap: 8px; }

    .empty-state {
      color: var(--text-muted);
      padding: 48px 0;
    }
  `],
})
export class ToolsComponent {
  readonly cfg = SITE_CONFIG;
  readonly preferences = inject(ToolPreferencesService);
  private readonly backup = inject(BackupService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly searchInput = viewChild.required<ElementRef<HTMLInputElement>>('searchInput');

  /** undefined 表示仍在載入；載入失敗時 DataService 會給空陣列 */
  private readonly tools = toSignal(inject(DataService).getTools());

  readonly categories: { value: CategoryFilter; label: string }[] = [
    { value: 'all', label: '全部' },
    { value: 'work', label: '工作' },
    { value: 'life', label: '生活' },
  ];
  readonly query = signal('');
  readonly category = signal<CategoryFilter>('all');

  readonly visibleTools = computed(() =>
    filterTools(this.tools() ?? [], this.query(), this.category(), this.preferences.pinned()),
  );

  readonly recentTools = computed(() =>
    this.preferences
      .recent()
      .map((id) => this.tools()?.find((tool) => tool.id === id))
      .filter((tool): tool is ToolEntry => tool !== undefined),
  );

  readonly emptyMessage = computed(() => {
    const tools = this.tools();
    if (!tools) return '工具載入中...';
    return tools.length === 0 ? '工具清單載入失敗，請重新整理頁面。' : '找不到符合的工具，試試其他關鍵字或分類。';
  });

  isPinned(id: string): boolean {
    return this.preferences.pinned().includes(id);
  }

  onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    if (target?.closest?.('input, textarea, select, [contenteditable]')) return;
    event.preventDefault();
    this.searchInput().nativeElement.focus();
  }

  openFirst(event: Event): void {
    // 注音／拼音選字時的 Enter 不是送出
    if ((event as KeyboardEvent).isComposing) return;
    const first = this.visibleTools()[0];
    if (first && this.query().trim()) void this.router.navigate(['/tools', first.route]);
  }

  async downloadBackup(): Promise<void> {
    try {
      await this.backup.download();
      this.snackBar.open('備份檔已下載', '確定', { duration: 3000 });
    } catch {
      this.snackBar.open('備份失敗，瀏覽器可能停用了本機儲存。', '確定', { duration: 5000 });
    }
  }

  async restoreBackup(file: File | undefined): Promise<void> {
    if (!file) return;
    try {
      const backup = parseBackup(await file.text());
      const partners = backup.stores.partners.filter((partner) => !partner['isDeleted']).length;
      const date = new Date(backup.exportedAt).toLocaleString('zh-TW');
      if (!confirm(`備份時間：${date}\n客戶資料：${partners} 筆\n\n還原會取代這個瀏覽器目前的所有工具資料，確定要繼續嗎？`)) {
        return;
      }
      await this.backup.restore(backup);
      // 重新載入，讓已讀取舊資料的服務全部重新初始化
      location.reload();
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知錯誤';
      this.snackBar.open(`還原失敗，目前資料未變更：${message}`, '確定', { duration: 6000 });
    }
  }
}
