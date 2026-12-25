import { Injectable, inject } from '@angular/core';
import { STORAGE_KEYS } from '../config/storage-keys';
import { LocalDatabase } from '../../libs/local-first';
import { downloadBlob, localDateStamp } from '../../shared/utils/download';
import { readStorage } from '../../shared/utils/storage';

const BACKUP_FORMAT = 'kc-toolkit-backup';
const BACKUP_VERSION = 1;

/** 需要備份的資料表；marketBriefSnapshots 是可重新抓取的快取，不備份。 */
const BACKUP_STORES = ['partners', 'customerCategories', 'supplierCategories'] as const;
const BACKUP_KEYS: readonly string[] = Object.values(STORAGE_KEYS);

type StoreName = (typeof BACKUP_STORES)[number];
type StoredRecord = { id: string } & Record<string, unknown>;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  stores: Record<StoreName, StoredRecord[]>;
  storage: Record<string, string>;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 驗證備份檔；任何一處不符就整份拒絕，避免還原到一半的資料。 */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('檔案不是有效的 JSON。');
  }
  if (!isObject(data) || data['format'] !== BACKUP_FORMAT) {
    throw new Error('這不是工具箱的備份檔。');
  }
  if (data['version'] !== BACKUP_VERSION) {
    throw new Error('備份檔版本不支援，請先更新網站。');
  }
  const { stores, storage } = data;
  const storesValid =
    isObject(stores) &&
    BACKUP_STORES.every((name) => {
      const records = stores[name];
      return (
        Array.isArray(records) &&
        records.every((record) => isObject(record) && typeof record['id'] === 'string' && record['id'])
      );
    });
  const storageValid =
    isObject(storage) &&
    Object.entries(storage).every(
      ([key, value]) => BACKUP_KEYS.includes(key) && typeof value === 'string',
    );
  if (!storesValid || !storageValid) {
    throw new Error('備份檔內容不完整或已損壞。');
  }
  return data as unknown as Backup;
}

/** 備份／還原只存在瀏覽器裡的資料（CRM、筆記、掃描紀錄、監控端點與工具偏好）。 */
@Injectable({ providedIn: 'root' })
export class BackupService {
  private readonly db = inject(LocalDatabase).dexieDb;

  async create(): Promise<Backup> {
    const stores = await this.db.transaction('r', [...BACKUP_STORES], async () => {
      const tables = await Promise.all(BACKUP_STORES.map((name) => this.db.table(name).toArray()));
      return Object.fromEntries(BACKUP_STORES.map((name, i) => [name, tables[i]]));
    });
    const storage: Record<string, string> = {};
    for (const key of BACKUP_KEYS) {
      const value = readStorage(key);
      if (value !== null) storage[key] = value;
    }
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      stores: stores as Backup['stores'],
      storage,
    };
  }

  async download(): Promise<void> {
    const json = JSON.stringify(await this.create(), null, 2);
    downloadBlob(new Blob([json], { type: 'application/json' }), `kc-toolkit-備份-${localDateStamp()}.json`);
  }

  /** 以備份內容取代目前資料；任一步失敗就全部維持原狀。 */
  async restore(backup: Backup): Promise<void> {
    const previous = new Map(BACKUP_KEYS.map((key) => [key, readStorage(key)]));
    const apply = (key: string, value: string | null | undefined) =>
      value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value);
    try {
      await this.db.transaction('rw', [...BACKUP_STORES], async () => {
        for (const name of BACKUP_STORES) {
          await this.db.table(name).clear();
          await this.db.table(name).bulkPut(backup.stores[name]);
        }
        // 放在交易內：localStorage 寫入失敗時資料庫也會一併回復
        BACKUP_KEYS.forEach((key) => apply(key, backup.storage[key]));
      });
    } catch (error) {
      BACKUP_KEYS.forEach((key) => localStorage.removeItem(key));
      previous.forEach((value, key) => apply(key, value));
      throw error;
    }
  }
}
