#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/f970907c3a7a1026d432778c9f354d3e874859f89f3c29d90a913049aa8f2ee7/contract';
import endContract from '../../snapshots/f970907c3a7a1026d432778c9f354d3e874859f89f3c29d90a913049aa8f2ee7/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/91f0f3d72bd54a8bd085203978d9791a20f5134d19ba9f41d8eb5a372305d420/contract';
import startContract from '../../snapshots/91f0f3d72bd54a8bd085203978d9791a20f5134d19ba9f41d8eb5a372305d420/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('branded_domain', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('logo_url', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('platform_language', 'text', {
          notNull: true,
          default: lit('en-US'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('registration_number', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
