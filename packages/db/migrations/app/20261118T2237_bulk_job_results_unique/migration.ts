#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/5bc7eee32bd01430cfa042c0890123cdecb2dbd3e4d35a21824f1f1463eccfad/contract';
import endContract from '../../snapshots/5bc7eee32bd01430cfa042c0890123cdecb2dbd3e4d35a21824f1f1463eccfad/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/57aa45bfea379cdee57668b46677d27b815fb88f895824d9372cf6947e1df5a5/contract';
import startContract from '../../snapshots/57aa45bfea379cdee57668b46677d27b815fb88f895824d9372cf6947e1df5a5/contract.json' with { type: 'json' };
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
