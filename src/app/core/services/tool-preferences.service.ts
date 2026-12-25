import { Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { STORAGE_KEYS } from '../config/storage-keys';
import { readJson, writeJson } from '../../shared/utils/storage';

const MAX_RECENT = 4;

interface ToolPreferences {
  pinned: string[];
  recent: string[];
}

function toIdList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
}

/** 工具箱個人化：釘選與最近使用，只存在這台裝置。 */
@Injectable({ providedIn: 'root' })
export class ToolPreferencesService {
  private readonly state = signal<ToolPreferences>(this.load());

  readonly pinned = computed(() => this.state().pinned);
  readonly recent = computed(() => this.state().recent);

  constructor() {
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (!(event instanceof NavigationEnd)) return;
        const id = event.urlAfterRedirects.match(/^\/tools\/([\w-]+)/)?.[1];
        if (id) this.recordVisit(id);
      });
  }

  togglePin(id: string): void {
    const { pinned } = this.state();
    this.save({
      pinned: pinned.includes(id) ? pinned.filter((item) => item !== id) : [...pinned, id],
    });
  }

  private recordVisit(id: string): void {
    const others = this.state().recent.filter((item) => item !== id);
    this.save({ recent: [id, ...others].slice(0, MAX_RECENT) });
  }

  private save(changes: Partial<ToolPreferences>): void {
    this.state.update((current) => ({ ...current, ...changes }));
    writeJson(STORAGE_KEYS.toolPreferences, this.state());
  }

  private load(): ToolPreferences {
    const stored = readJson(STORAGE_KEYS.toolPreferences) as Partial<ToolPreferences> | null;
    return { pinned: toIdList(stored?.pinned), recent: toIdList(stored?.recent) };
  }
}
