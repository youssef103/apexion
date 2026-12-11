#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/0d27206297987824dde660177894dd3106865d192d7de021e37e80fa2c670b2d/contract';
import endContract from '../../snapshots/0d27206297987824dde660177894dd3106865d192d7de021e37e80fa2c670b2d/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/a803a3eb9c8afb131031425298e142a521b07a293ef0e37ccb4c68695ff1f334/contract';
import startContract from '../../snapshots/a803a3eb9c8afb131031425298e142a521b07a293ef0e37ccb4c68695ff1f334/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'notifications',
        constraint: 'notifications_entity_type_check_4cb47e8c',
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'notifications',
        constraint: 'notifications_type_check_1c3fa5c0',
      }),
      this.addColumn({
        schema: 'public',
        table: 'workflow_global_settings',
        column: col('autosave_intro_seen', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'notifications',
        constraint: 'notifications_entity_type_check_f5b28044',
        expression: sql`"entity_type" IN ('conversation', 'appointment', 'source', 'workflow')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'notifications',
        constraint: 'notifications_type_check_32b145ac',
        expression: sql`"type" IN ('handoff', 'visitor_message', 'appointment_created', 'appointment_cancelled', 'source_failed', 'conversation_closed', 'workflow_notification')`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
