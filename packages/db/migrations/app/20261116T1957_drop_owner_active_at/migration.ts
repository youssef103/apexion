#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/af1fa977dba72f1514e000e5e16b5482da74f5e4cf271f0d8d130ef719da933e/contract';
import startContract from '../../snapshots/af1fa977dba72f1514e000e5e16b5482da74f5e4cf271f0d8d130ef719da933e/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/75f04bb72eea72bbe4241108624402860a7c2a11d008a37256e70768739c1086/contract';
import endContract from '../../snapshots/75f04bb72eea72bbe4241108624402860a7c2a11d008a37256e70768739c1086/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [this.dropColumn({ schema: 'public', table: 'workspaces', column: 'owner_active_at' })];
  }
}

MigrationCLI.run(import.meta.url, M);
