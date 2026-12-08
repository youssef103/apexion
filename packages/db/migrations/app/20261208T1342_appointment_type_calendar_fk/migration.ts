#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/14374a8b250c29e47b3959fe26255e1870ff0c809b1b7d4b2b85e4c056ed5513/contract';
import startContract from '../../snapshots/14374a8b250c29e47b3959fe26255e1870ff0c809b1b7d4b2b85e4c056ed5513/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/7f003656d6b86afdb27c276c21934aed84d2bb74fc0060184f84f158eb8a6f91/contract';
import endContract from '../../snapshots/7f003656d6b86afdb27c276c21934aed84d2bb74fc0060184f84f158eb8a6f91/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createIndex({
        schema: 'public',
        table: 'appointment_types',
        index: 'appointment_types_calendar_id_idx_dd2de449',
        columns: ['calendar_id'],
      }),
      rawSql({
        id: 'data.appointment_type_dangling_calendar',
        label: 'Clear appointment-type calendars that no longer exist',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'appointment_types' },
        },
        precheck: [{ description: 'cleanup can run', sql: 'SELECT TRUE AS "result"' }],
        execute: [
          {
            description: 'null out calendar ids with no matching calendar',
            sql: 'UPDATE "public"."appointment_types" SET "calendar_id" = NULL WHERE "calendar_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."workspace_calendars" c WHERE c."id" = "appointment_types"."calendar_id")',
          },
        ],
        postcheck: [
          {
            description: 'no dangling calendar ids remain',
            sql: 'SELECT NOT EXISTS (SELECT 1 AS "one" FROM "public"."appointment_types" t WHERE t."calendar_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."workspace_calendars" c WHERE c."id" = t."calendar_id")) AS "result"',
          },
        ],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'appointment_types',
        foreignKey: {
          name: 'appointment_types_calendar_id_fkey',
          columns: ['calendar_id'],
          references: { schema: 'public', table: 'workspace_calendars', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
