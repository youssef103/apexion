#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/d117ce15c8bc34c50a967322bd351f2849c1a36b39f9904f3525dbee0962f984/contract';
import endContract from '../../snapshots/d117ce15c8bc34c50a967322bd351f2849c1a36b39f9904f3525dbee0962f984/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/4410eac8f0eedaefd85ece978045dd3d454591bc27621a581f961e67218eae21/contract';
import startContract from '../../snapshots/4410eac8f0eedaefd85ece978045dd3d454591bc27621a581f961e67218eae21/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'marketing_snippets',
        constraint: 'marketing_snippets_type_check_50680266',
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_snippets',
        column: col('subject', 'character varying(160)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 160 } },
        }),
      }),
      rawSql({
        id: 'data.marketing_snippet_type_email',
        label: 'Rename html snippets to email',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'marketing_snippets' },
        },
        precheck: [{ description: 'backfill can run', sql: 'SELECT TRUE AS "result"' }],
        execute: [
          {
            description: "rename 'html' snippet type to 'email'",
            sql: 'UPDATE "public"."marketing_snippets" SET "type" = \'email\' WHERE "type" = \'html\'',
          },
        ],
        postcheck: [
          {
            description: "no 'html' snippet types remain",
            sql: 'SELECT NOT EXISTS (SELECT 1 AS "one" FROM "public"."marketing_snippets" WHERE "type" = \'html\') AS "result"',
          },
        ],
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'marketing_snippets',
        constraint: 'marketing_snippets_type_check_c46dacdb',
        expression: "\"type\" IN ('text', 'email')",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
