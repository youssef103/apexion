#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/21bbb9ff331bb0077b760e57c35c744c948ecd692f89ce214474b468189e1aca/contract';
import endContract from '../../snapshots/21bbb9ff331bb0077b760e57c35c744c948ecd692f89ce214474b468189e1aca/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/2a21ba8f89e58d3a308ddcc088c0325c92e0068a734e3522ad6f6b7a889d934e/contract';
import startContract from '../../snapshots/2a21ba8f89e58d3a308ddcc088c0325c92e0068a734e3522ad6f6b7a889d934e/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'calendar_widgets',
        columns: [
          col('allowed_domains', 'text[]', {
            notNull: true,
            default: lit([]),
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('button_label', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('calendar_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('color', 'text', {
            notNull: true,
            default: lit('#2563eb'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('confirmation_message', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('features', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('mode', 'text', {
            notNull: true,
            default: lit('floating'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('name', 'text', {
            notNull: true,
            default: lit('Booking widget'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('position', 'text', {
            notNull: true,
            default: lit('bottom-right'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('provider', 'text', {
            notNull: true,
            default: lit('google'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('snippet_installed_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('title', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'calendar_widgets_allowed_domains_elem_not_null_50f9fffb',
            sql`array_position("allowed_domains", NULL) IS NULL`,
          ),
          checkExpression(
            'calendar_widgets_mode_check_8acd6932',
            sql`"mode" IN ('floating', 'inline')`,
          ),
          checkExpression(
            'calendar_widgets_position_check_dbe7ba49',
            sql`"position" IN ('bottom-left', 'bottom-right')`,
          ),
          checkExpression(
            'calendar_widgets_provider_check_a80e514b',
            sql`"provider" IN ('google')`,
          ),
        ],
      }),
      this.createIndex({
        schema: 'public',
        table: 'calendar_widgets',
        index: 'calendar_widgets_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'calendar_widgets',
        foreignKey: {
          name: 'calendar_widgets_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
