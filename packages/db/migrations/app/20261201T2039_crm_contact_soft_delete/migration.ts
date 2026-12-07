#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/b34023476e041d72e383af8e428d6ffc7321dc0dc90c40eb36b3ef22cf797e54/contract';
import endContract from '../../snapshots/b34023476e041d72e383af8e428d6ffc7321dc0dc90c40eb36b3ef22cf797e54/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d88445953029354df75222d98cd7ed6725f190e07c8b3e77f7dad7416417b9c6/contract';
import startContract from '../../snapshots/d88445953029354df75222d98cd7ed6725f190e07c8b3e77f7dad7416417b9c6/contract.json' with { type: 'json' };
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
