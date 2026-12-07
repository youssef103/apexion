#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/5b6df3d4f103b6887b028f209dc8a00f55df719ed2ba83820e83d227d7f1f329/contract';
import endContract from '../../snapshots/5b6df3d4f103b6887b028f209dc8a00f55df719ed2ba83820e83d227d7f1f329/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/a974ebe7956ef5d12d8061e6838756c5ee64cb51ddf33ab5831f012054675692/contract';
import startContract from '../../snapshots/a974ebe7956ef5d12d8061e6838756c5ee64cb51ddf33ab5831f012054675692/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addUnique({
        schema: 'public',
        table: 'crm_bulk_job_results',
        constraint: 'crm_bulk_job_results_job_id_target_id_key',
        columns: ['job_id', 'target_id'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
