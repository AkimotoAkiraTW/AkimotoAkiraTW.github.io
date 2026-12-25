import { Injectable, signal, effect, Injector, inject } from '@angular/core';
import { readStorage, writeStorage } from '../../shared/utils/storage';

export type Theme = 'light' | 'dark';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private static readonly STORAGE_KEY = 'app-theme';
  readonly theme = signal<Theme>(this.getInitialTheme());
  private injector = inject(Injector);

  constructor() {
    effect(() => {
      const current = this.theme();
      document.documentElement.classList.toggle('dark-theme', current === 'dark');
      writeStorage(ThemeService.STORAGE_KEY, current);
    }, { injector: this.injector });
  }

  toggle(): void {
    this.theme.update(t => t === 'light' ? 'dark' : 'light');
  }

  private getInitialTheme(): Theme {
    const stored = readStorage(ThemeService.STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
}
