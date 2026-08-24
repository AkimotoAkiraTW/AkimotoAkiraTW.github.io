import { ApplicationConfig, provideZonelessChangeDetection } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideServiceWorker } from '@angular/service-worker';
import { isDevMode } from '@angular/core';
import { routes } from './app.routes';
import { provideLocalFirst } from './libs/local-first';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withFetch()),
    provideAnimationsAsync(),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000'
    }),
    provideLocalFirst({
      dbName: 'LocalToolkitDB',
      // v4: 新增 marketBriefSnapshots，金融快報把每次成功的 API 結果整包覆寫進 IndexedDB。
      dbVersion: 4,
      stores: {
        partners:
          'id, displayName, primaryPhone, primaryCity, partnerType, isCustomer, isSupplier, isActive, updatedAt, isDeleted',
        customerCategories: 'id, name, sortOrder, isDeleted',
        supplierCategories: 'id, name, sortOrder, isDeleted',
        marketBriefSnapshots: 'id, kind, updatedAt',
      },
      mode: 'local-only',
    }),
  ],
};

