#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/622b9aadba93320339aca9c4852c0fef1a64c625fdf478f466b0bd02503891df/contract';
import startContract from '../../snapshots/622b9aadba93320339aca9c4852c0fef1a64c625fdf478f466b0bd02503891df/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/5a63bf4beb6f2e3e6728f0b81ec2acb5e0f0f489d18d29d7c66ca9b53cc92266/contract';
import endContract from '../../snapshots/5a63bf4beb6f2e3e6728f0b81ec2acb5e0f0f489d18d29d7c66ca9b53cc92266/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'site_snapshots',
        constraint: 'site_snapshots_workspace_id_path_key',
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_snapshots',
        index: 'site_snapshots_workspace_id_path_idx_807a486d',
        columns: ['workspace_id', 'path'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
