#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/f0e238b0e6d8d80b1b8fb0eae0203115951790b1feed635d122414ec4937ade7/contract';
import startContract from '../../snapshots/f0e238b0e6d8d80b1b8fb0eae0203115951790b1feed635d122414ec4937ade7/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/6af36955d126ab16418bf2e715ec0d5821743fc537b4e1f500a91eec0532759d/contract';
import endContract from '../../snapshots/6af36955d126ab16418bf2e715ec0d5821743fc537b4e1f500a91eec0532759d/contract.json' with { type: 'json' };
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
        table: 'media_files',
        columns: [
          col('alt_text', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('deleted_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('description', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('folder_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('height', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('mime', 'character varying(150)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 150 } },
          }),
          col('name', 'character varying(255)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 255 } },
          }),
          col('share_token_hash', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('size', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('storage_key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('tags', 'text[]', {
            notNull: true,
            default: lit([]),
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('trash_batch_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('uploaded_by_name', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('width', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'media_files_tags_elem_not_null_aecbe9e2',
            'array_position("tags", NULL) IS NULL',
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'media_folders',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('deleted_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('parent_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('trash_batch_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('media_storage', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'media_files',
        constraint: 'media_files_share_token_hash_key',
        columns: ['share_token_hash'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'media_folders',
        constraint: 'media_folders_workspace_id_parent_id_name_key',
        columns: ['workspace_id', 'parent_id', 'name'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'media_files',
        index: 'media_files_folder_id_idx_61252c35',
        columns: ['folder_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'media_files',
        index: 'media_files_workspace_id_deleted_at_idx_5999ffe6',
        columns: ['workspace_id', 'deleted_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'media_files',
        index: 'media_files_workspace_id_folder_id_created_at_idx_e8a8db9b',
        columns: ['workspace_id', 'folder_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'media_files',
        index: 'media_files_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'media_folders',
        index: 'media_folders_parent_id_idx_ab33b399',
        columns: ['parent_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'media_folders',
        index: 'media_folders_workspace_id_deleted_at_idx_5999ffe6',
        columns: ['workspace_id', 'deleted_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'media_folders',
        index: 'media_folders_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'media_folders',
        index: 'media_folders_workspace_id_parent_id_idx_b98f6419',
        columns: ['workspace_id', 'parent_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'media_files',
        foreignKey: {
          name: 'media_files_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'media_files',
        foreignKey: {
          name: 'media_files_folder_id_fkey',
          columns: ['folder_id'],
          references: { schema: 'public', table: 'media_folders', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'media_folders',
        foreignKey: {
          name: 'media_folders_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'media_folders',
        foreignKey: {
          name: 'media_folders_parent_id_fkey',
          columns: ['parent_id'],
          references: { schema: 'public', table: 'media_folders', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
