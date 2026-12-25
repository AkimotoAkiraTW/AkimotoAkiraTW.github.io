import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { STORAGE_KEYS } from '../config/storage-keys';
import { LocalDatabase, provideLocalFirst } from '../../libs/local-first';
import type { BaseEntity } from '../../libs/local-first';
import { BackupService, parseBackup } from './backup.service';

interface Row extends BaseEntity {
  displayName: string;
}

describe('BackupService and local database', () => {
  let service: BackupService;
  let database: LocalDatabase;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideLocalFirst({
          dbName: `test-${crypto.randomUUID()}`,
          dbVersion: 1,
          stores: { partners: 'id, displayName', customerCategories: 'id', supplierCategories: 'id' },
          mode: 'local-only',
        }),
      ],
    });
    service = TestBed.inject(BackupService);
    database = TestBed.inject(LocalDatabase);
  });

  afterEach(async () => {
    localStorage.clear();
    await database.dexieDb.delete();
  });

  const names = async () =>
    (await database.collection<Row>('partners').query().orderBy('displayName').toPromise()).map((r) => r.displayName);

  it('restores a backup and replaces current data', async () => {
    const partners = database.collection<Row>('partners');
    await partners.add({ displayName: '甲' });
    localStorage.setItem(STORAGE_KEYS.note, 'old note');
    const backup = parseBackup(JSON.stringify(await service.create()));

    await partners.add({ displayName: '乙' });
    localStorage.setItem(STORAGE_KEYS.note, 'new note');
    localStorage.setItem(STORAGE_KEYS.endpoints, '[]');
    await service.restore(backup);

    expect(await names()).toEqual(['甲']);
    expect(localStorage.getItem(STORAGE_KEYS.note)).toBe('old note');
    expect(localStorage.getItem(STORAGE_KEYS.endpoints)).toBeNull();
  });

  it('leaves everything untouched when restoring fails', async () => {
    await database.collection<Row>('partners').add({ displayName: '甲' });
    localStorage.setItem(STORAGE_KEYS.note, 'keep');
    const backup = await service.create();
    backup.stores.partners = [];
    backup.storage = { [STORAGE_KEYS.note]: 'x'.repeat(20_000_000) };

    await expectAsync(service.restore(backup)).toBeRejected();
    expect(await names()).toEqual(['甲']);
    expect(localStorage.getItem(STORAGE_KEYS.note)).toBe('keep');
  });

  it('rejects foreign or damaged files', async () => {
    const valid = await service.create();
    expect(() => parseBackup('{')).toThrowError(/JSON/);
    expect(() => parseBackup('{}')).toThrowError(/備份檔/);
    expect(() => parseBackup(JSON.stringify({ ...valid, version: 99 }))).toThrowError(/版本/);
    expect(() => parseBackup(JSON.stringify({ ...valid, stores: { partners: [{}] } }))).toThrowError(/損壞/);
    expect(() => parseBackup(JSON.stringify({ ...valid, storage: { other: 'x' } }))).toThrowError(/損壞/);
  });

  it('applies every condition on the same indexed field', async () => {
    const partners = database.collection<Row>('partners');
    await partners.bulkAdd(['a', 'b', 'c', 'd'].map((displayName) => ({ displayName })));
    const rows = await partners.query().where('displayName').gte('b').where('displayName').lte('c').toPromise();
    expect(rows.map((r) => r.displayName).sort()).toEqual(['b', 'c']);
  });
});
