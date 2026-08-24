import { Injectable, inject } from '@angular/core';
import { LocalDatabase, type BaseEntity } from '../../../libs/local-first';
import type { SourceResult } from './market-brief.models';

export const SNAPSHOT_KINDS = [
  'crypto-global',
  'crypto-coins',
  'crypto-stables',
  'crypto-tvl',
  'crypto-tickers',
  'tw-indices',
  'tw-flows',
  'tw-volume',
  'tw-bundle',
  'us-bundle',
] as const;

export type SnapshotKind = (typeof SNAPSHOT_KINDS)[number];

export interface MarketBriefSnapshot<T = unknown> extends BaseEntity {
  id: SnapshotKind;
  kind: SnapshotKind;
  result: SourceResult<T>;
}

export type SnapshotMap = Partial<{
  [K in SnapshotKind]: SourceResult<unknown>;
}>;

@Injectable({ providedIn: 'root' })
export class MarketBriefStore {
  private readonly collection = inject(LocalDatabase).collection<MarketBriefSnapshot>(
    'marketBriefSnapshots'
  );

  async readAll(): Promise<SnapshotMap> {
    const map: SnapshotMap = {};
    await Promise.all(
      SNAPSHOT_KINDS.map(async (kind) => {
        const row = await this.read(kind);
        if (row) map[kind] = row;
      })
    );
    return map;
  }

  async read<T>(kind: SnapshotKind): Promise<SourceResult<T> | null> {
    try {
      const row = await this.collection.get(kind);
      return (row?.result as SourceResult<T> | undefined) ?? null;
    } catch {
      return null;
    }
  }

  async write<T>(kind: SnapshotKind, result: SourceResult<T>): Promise<boolean> {
    if (!result.ok) return false;
    try {
      await this.collection.put({
        id: kind,
        kind,
        result,
      });
      return true;
    } catch {
      return false;
    }
  }

  async latestWriteAt(): Promise<string | null> {
    try {
      const rows = await Promise.all(SNAPSHOT_KINDS.map((kind) => this.collection.get(kind)));
      const stamps = rows
        .map((row) => row?.updatedAt)
        .filter((value): value is string => Boolean(value))
        .sort();
      return stamps.at(-1) ?? null;
    } catch {
      return null;
    }
  }
}
