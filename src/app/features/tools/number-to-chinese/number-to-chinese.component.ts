import { Component, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UiTextFieldComponent } from '../../../shared/components/form-primitives';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { Clipboard } from '@angular/cdk/clipboard';
import { inject } from '@angular/core';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { ToolLayoutComponent } from '../tool-layout.component';
import { formatAmount, sanitizeAmount, toChineseAmount } from './number-to-chinese.logic';

@Component({
  selector: 'app-number-to-chinese',
  standalone: true,
  imports: [
    FormsModule,
    UiTextFieldComponent,
    MatButtonModule, 
    MatIconModule, 
    MatCardModule,
    MatSnackBarModule,
    ToolLayoutComponent
  ],
  template: `
    <app-tool-layout 
      heading="數字轉中文大寫" 
      description="報帳與出差費用的好幫手，將阿拉伯數字轉換為國字大寫金額。">
      
      <div class="tool-card-container">
        <mat-card class="converter-card">
          <mat-card-content class="tool-form-shell">
            <div class="input-row">
              <ui-text-field
                class="full-width"
                label="輸入阿拉伯數字"
                [ngModel]="inputNumber()"
                (ngModelChange)="handleInput($event)"
                placeholder="例如: 12345"
                hint="上限 15 位整數與 2 位小數，支援負數"
              />
              <button
                mat-icon-button
                type="button"
                class="clear-btn"
                (click)="inputNumber.set('')"
                [disabled]="!inputNumber()"
                aria-label="清除"
              >
                <mat-icon>close</mat-icon>
              </button>
            </div>

            @if (formattedInput()) {
              <div class="formatted-preview">
                核對金額: <span>{{ formattedInput() }}</span>
              </div>
            }

            <div class="result-area">
              <div class="result-label">轉換結果 (國字大寫)</div>
              <div class="result-display" [class.has-value]="chineseResult()">
                {{ chineseResult() || '等待輸入...' }}
              </div>
              <div class="action-buttons">
                <button mat-flat-button color="primary" 
                        [disabled]="!chineseResult()"
                        (click)="copyResult()">
                  <mat-icon>content_copy</mat-icon> 複製結果
                </button>
              </div>
            </div>
          </mat-card-content>
        </mat-card>

        <section class="reference-section">
          <h3>對照表</h3>
          <div class="reference-grid">
            <div class="ref-item"><span>0</span> 零</div>
            <div class="ref-item"><span>1</span> 壹</div>
            <div class="ref-item"><span>2</span> 貳</div>
            <div class="ref-item"><span>3</span> 參</div>
            <div class="ref-item"><span>4</span> 肆</div>
            <div class="ref-item"><span>5</span> 伍</div>
            <div class="ref-item"><span>6</span> 陸</div>
            <div class="ref-item"><span>7</span> 柒</div>
            <div class="ref-item"><span>8</span> 捌</div>
            <div class="ref-item"><span>9</span> 玖</div>
            <div class="ref-item"><span>10</span> 拾</div>
            <div class="ref-item"><span>百</span> 佰</div>
            <div class="ref-item"><span>千</span> 仟</div>
          </div>
        </section>
      </div>
    </app-tool-layout>
  `,
  styles: [`
    .tool-card-container {
      max-width: 600px;
      margin: 0 auto;
    }
    .converter-card {
      padding: 24px;
      margin-bottom: 32px;
      border-radius: 16px;
      background: color-mix(in srgb, currentColor 2%, transparent);
      border: 1px solid color-mix(in srgb, currentColor 8%, transparent);
    }
    .full-width { width: 100%; }

    .input-row {
      display: flex;
      align-items: flex-start;
      gap: 4px;
    }

    .input-row ui-text-field {
      flex: 1 1 auto;
      min-width: 0;
    }

    .clear-btn {
      margin-top: 8px;
      flex-shrink: 0;
    }
    .formatted-preview {
      font-size: 1.15rem;
      font-weight: 500;
      color: color-mix(in srgb, currentColor 60%, transparent);
      margin-bottom: 24px;
      padding-left: 4px;
      font-family: 'Fira Code', 'Cascadia Code', monospace;
    }
    .formatted-preview span {
      color: var(--mat-sys-primary);
      margin-left: 8px;
    }
    .result-area {
      margin-top: 16px;
      padding-top: 24px;
      border-top: 1px dashed color-mix(in srgb, currentColor 20%, transparent);
    }
    .result-label {
      font-size: 0.85rem;
      opacity: 0.6;
      margin-bottom: 12px;
    }
    .result-display {
      font-size: 1.8rem;
      font-weight: 700;
      color: var(--mat-sys-primary);
      min-height: 2.5rem;
      word-break: break-all;
      margin-bottom: 24px;
      opacity: 0.3;
      transition: all 300ms ease;
    }
    .result-display.has-value {
      opacity: 1;
    }
    .action-buttons {
      display: flex;
      justify-content: flex-end;
    }

    .reference-section {
      margin-top: 48px;
      padding: 24px;
      background: color-mix(in srgb, currentColor 3%, transparent);
      border-radius: 12px;
    }
    .reference-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(80px, 1fr));
      gap: 12px;
      margin-top: 16px;
    }
    .ref-item {
      font-size: 0.9rem;
      opacity: 0.8;
    }
    .ref-item span {
      font-family: 'Fira Code', monospace;
      font-weight: 700;
      color: var(--mat-sys-primary);
      margin-right: 4px;
    }
  `]
})
export class NumberToChineseComponent {
  inputNumber = signal<string>('');
  
  readonly chineseResult = computed(() => toChineseAmount(this.inputNumber()));
  readonly formattedInput = computed(() => formatAmount(this.inputNumber()));

  private clipboard = inject(Clipboard);
  private snackBar = inject(MatSnackBar);

  handleInput(value: string | number | null) {
    this.inputNumber.set(sanitizeAmount(value));
  }

  copyResult() {
    const result = this.chineseResult();
    if (result) {
      this.clipboard.copy(result);
      this.snackBar.open('已複製到剪貼簿', '確定', { duration: 2000 });
    }
  }
}
