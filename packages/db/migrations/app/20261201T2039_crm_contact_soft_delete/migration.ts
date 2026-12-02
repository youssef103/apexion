#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/377c78b28070ed58769e35b22c7c9cedebcc35d8833d0510170e99b612c2332b/contract';
import endContract from '../../snapshots/377c78b28070ed58769e35b22c7c9cedebcc35d8833d0510170e99b612c2332b/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/9f452477fdd67e3aafab658d71975a8c8c92291b60e9d03dab8a5701823f8686/contract';
import startContract from '../../snapshots/9f452477fdd67e3aafab658d71975a8c8c92291b60e9d03dab8a5701823f8686/contract.json' with { type: 'json' };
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
