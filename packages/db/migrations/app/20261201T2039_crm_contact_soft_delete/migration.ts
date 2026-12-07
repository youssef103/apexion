#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/737e4e96e2302f9785aa7b3c17bef54122bb6cafb6f627e3289f0b07ef240631/contract';
import endContract from '../../snapshots/737e4e96e2302f9785aa7b3c17bef54122bb6cafb6f627e3289f0b07ef240631/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/339531364a81137d1bfc5f86b37d390c8951396287a58c0b716464b26dea67f7/contract';
import startContract from '../../snapshots/339531364a81137d1bfc5f86b37d390c8951396287a58c0b716464b26dea67f7/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'crm_audit_events',
        constraint: 'crm_audit_events_action_check_fe4e7e7c',
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_contacts',
        column: col('deleted_at', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'crm_audit_events',
        constraint: 'crm_audit_events_action_check_dfd4d8e4',
        expression: "\"action\" IN ('created', 'edited', 'deleted', 'merged', 'restored')",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
