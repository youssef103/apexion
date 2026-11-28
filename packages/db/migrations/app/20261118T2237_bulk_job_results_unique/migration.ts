#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/1d94a02f0a06109765eeca25f6291a6195591dd922ad568a160ba48d448bf1ad/contract';
import endContract from '../../snapshots/1d94a02f0a06109765eeca25f6291a6195591dd922ad568a160ba48d448bf1ad/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/83846b69980a9998afd88e6b768f6c5578440f0b69361e47068a0dc5aad214ab/contract';
import startContract from '../../snapshots/83846b69980a9998afd88e6b768f6c5578440f0b69361e47068a0dc5aad214ab/contract.json' with { type: 'json' };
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
