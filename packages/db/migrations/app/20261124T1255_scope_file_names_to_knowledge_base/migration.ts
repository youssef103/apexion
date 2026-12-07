#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/f1ec7bb3bc488a390e88be012b4958d69d124662fa3033d0ea1429ae669dbfe8/contract';
import endContract from '../../snapshots/f1ec7bb3bc488a390e88be012b4958d69d124662fa3033d0ea1429ae669dbfe8/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ecf5cb8ad309a1dee0a6d987c8dca5b24c0b341944e7ca83321c7c40fbd012c6/contract';
import startContract from '../../snapshots/ecf5cb8ad309a1dee0a6d987c8dca5b24c0b341944e7ca83321c7c40fbd012c6/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropIndex({
        schema: 'public',
        table: 'sources',
        index: 'sources_one_file_per_name_53efca60',
      }),
      this.createIndex({
        schema: 'public',
        table: 'sources',
        index: 'sources_one_file_per_name_ce21df02',
        columns: ['workspace_id', 'knowledge_base_id', 'name'],
        extras: { where: "(kind = 'file')", unique: true },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
