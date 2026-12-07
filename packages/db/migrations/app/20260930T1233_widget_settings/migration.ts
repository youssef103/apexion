#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/8676ad3d79349c2d32c5074ccd6ac1bdec43f22f1cd2be46f392f4b5525d9a48/contract';
import startContract from '../../snapshots/8676ad3d79349c2d32c5074ccd6ac1bdec43f22f1cd2be46f392f4b5525d9a48/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/b533338cb3a1c158df3b6dc8c179490a72ec31a8d922a6b98b4b89857b6a034c/contract';
import endContract from '../../snapshots/b533338cb3a1c158df3b6dc8c179490a72ec31a8d922a6b98b4b89857b6a034c/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('agent_avatar_key', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('agent_enabled', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('agent_name', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('allowed_domains', 'text[]', {
          notNull: true,
          default: lit([]),
          codecRef: { codecId: 'pg/text@1', many: true },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('color', 'text', {
          notNull: true,
          default: lit('blue'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('greeting', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('position', 'text', {
          notNull: true,
          default: lit('bottom-right'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'workspaces',
        constraint: 'workspaces_allowed_domains_elem_not_null_50f9fffb',
        expression: 'array_position("allowed_domains", NULL) IS NULL',
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'workspaces',
        constraint: 'workspaces_color_check_5299eb4e',
        expression: "\"color\" IN ('blue', 'indigo', 'violet', 'pink', 'red', 'orange', 'green')",
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'workspaces',
        constraint: 'workspaces_position_check_dbe7ba49',
        expression: "\"position\" IN ('bottom-left', 'bottom-right')",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
