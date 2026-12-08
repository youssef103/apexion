#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/7f003656d6b86afdb27c276c21934aed84d2bb74fc0060184f84f158eb8a6f91/contract';
import startContract from '../../snapshots/7f003656d6b86afdb27c276c21934aed84d2bb74fc0060184f84f158eb8a6f91/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/9226940c503ffcf4b30517e1d57c78f45ec813b5ff62ad65ec9ca8f844674c23/contract';
import endContract from '../../snapshots/9226940c503ffcf4b30517e1d57c78f45ec813b5ff62ad65ec9ca8f844674c23/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, rawSql, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.alterColumnType({
        schema: 'public',
        table: 'calendar_widgets',
        column: 'calendar_id',
        type: 'uuid',
        using: sql`CASE WHEN "calendar_id" ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN "calendar_id"::uuid ELSE NULL END`,
      }),
      this.createIndex({
        schema: 'public',
        table: 'calendar_widgets',
        index: 'calendar_widgets_calendar_id_idx_dd2de449',
        columns: ['calendar_id'],
      }),
      rawSql({
        id: 'data.workspace_calendar_duplicate_defaults',
        label: 'Keep only the oldest default calendar per workspace',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'workspace_calendars' },
        },
        precheck: [{ description: 'cleanup can run', sql: 'SELECT TRUE AS "result"' }],
        execute: [{ description: 'Keep only the oldest default calendar per workspace', sql: 'UPDATE "public"."workspace_calendars" c SET "is_default" = FALSE WHERE c."is_default" AND c."id" <> (SELECT d."id" FROM "public"."workspace_calendars" d WHERE d."workspace_id" = c."workspace_id" AND d."is_default" ORDER BY d."created_at", d."id" LIMIT 1)' }],
        postcheck: [{ description: 'cleanup done', sql: 'SELECT NOT EXISTS (SELECT 1 AS "one" FROM "public"."workspace_calendars" GROUP BY "workspace_id" HAVING count(*) FILTER (WHERE "is_default") > 1) AS "result"' }],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workspace_calendars',
        index: 'workspace_calendars_one_default_e7a02d0f',
        columns: ['workspace_id'],
        extras: { where: sql`(is_default)`, unique: true },
      }),
      rawSql({
        id: 'data.calendar_widget_dangling_calendar',
        label: 'Clear widget calendars that no longer exist',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'calendar_widgets' },
        },
        precheck: [{ description: 'cleanup can run', sql: 'SELECT TRUE AS "result"' }],
        execute: [{ description: 'Clear widget calendars that no longer exist', sql: 'UPDATE "public"."calendar_widgets" w SET "calendar_id" = NULL WHERE w."calendar_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."workspace_calendars" c WHERE c."id" = w."calendar_id")' }],
        postcheck: [{ description: 'cleanup done', sql: 'SELECT NOT EXISTS (SELECT 1 AS "one" FROM "public"."calendar_widgets" w WHERE w."calendar_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."workspace_calendars" c WHERE c."id" = w."calendar_id")) AS "result"' }],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'calendar_widgets',
        foreignKey: {
          name: 'calendar_widgets_calendar_id_fkey',
          columns: ['calendar_id'],
          references: { schema: 'public', table: 'workspace_calendars', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
