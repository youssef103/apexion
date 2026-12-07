#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/0413e6c426078c70cd00bd35171e3ed083ded85ae53385f00e20655e48cddde1/contract';
import startContract from '../../snapshots/0413e6c426078c70cd00bd35171e3ed083ded85ae53385f00e20655e48cddde1/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a2f4bca1de2c3ab75975aff1250f1dc05fde95c5fa503b9b0a4b60f6d931eaff/contract';
import endContract from '../../snapshots/a2f4bca1de2c3ab75975aff1250f1dc05fde95c5fa503b9b0a4b60f6d931eaff/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'media_drive_connections',
        columns: [
          col('account_email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('connected_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('encrypted_tokens', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('needs_reconsent', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('scopes', 'text[]', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('token_expires_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('token_iv', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('token_tag', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'media_drive_connections_scopes_elem_not_null_de6fcc8e',
            'array_position("scopes", NULL) IS NULL',
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'media_drive_connections',
        constraint: 'media_drive_connections_workspace_id_key',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'media_drive_connections',
        foreignKey: {
          name: 'media_drive_connections_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
