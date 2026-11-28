#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/56e24b1a6443e529612b711891479e67c94c2cc1594c5703d4c3717fb3928b14/contract';
import endContract from '../../snapshots/56e24b1a6443e529612b711891479e67c94c2cc1594c5703d4c3717fb3928b14/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/cfae2a646b6077d1c80a4fc427c18ec32aa8802a155099347cc582e03d7744be/contract';
import startContract from '../../snapshots/cfae2a646b6077d1c80a4fc427c18ec32aa8802a155099347cc582e03d7744be/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'portal_files',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('mime', 'character varying(100)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 100 } },
          }),
          col('name', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('object_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('size', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('storage_key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'portal_invites',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('email', 'character varying(320)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 320 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('label', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('last_used_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('object_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('revoked_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('token_hash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'portal_sessions',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('expires_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('invite_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('token_hash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'site_domains',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('host', 'character varying(253)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 253 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('object_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('verification_token', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('verified_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'portal_invites',
        constraint: 'portal_invites_token_hash_key',
        columns: ['token_hash'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'portal_sessions',
        constraint: 'portal_sessions_token_hash_key',
        columns: ['token_hash'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'site_domains',
        constraint: 'site_domains_host_key',
        columns: ['host'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'portal_files',
        index: 'portal_files_object_id_idx_ec2dc84e',
        columns: ['object_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'portal_files',
        index: 'portal_files_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'portal_files',
        index: 'portal_files_workspace_id_object_id_created_at_idx_741f9945',
        columns: ['workspace_id', 'object_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'portal_invites',
        index: 'portal_invites_object_id_idx_ec2dc84e',
        columns: ['object_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'portal_invites',
        index: 'portal_invites_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'portal_invites',
        index: 'portal_invites_workspace_id_object_id_idx_c053d691',
        columns: ['workspace_id', 'object_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'portal_sessions',
        index: 'portal_sessions_invite_id_idx_0463dbec',
        columns: ['invite_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'portal_sessions',
        index: 'portal_sessions_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'portal_sessions',
        index: 'portal_sessions_workspace_id_invite_id_idx_8e0ee266',
        columns: ['workspace_id', 'invite_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_domains',
        index: 'site_domains_object_id_idx_ec2dc84e',
        columns: ['object_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_domains',
        index: 'site_domains_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'portal_files',
        foreignKey: {
          name: 'portal_files_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'portal_files',
        foreignKey: {
          name: 'portal_files_object_id_fkey',
          columns: ['object_id'],
          references: { schema: 'public', table: 'site_objects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'portal_invites',
        foreignKey: {
          name: 'portal_invites_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'portal_invites',
        foreignKey: {
          name: 'portal_invites_object_id_fkey',
          columns: ['object_id'],
          references: { schema: 'public', table: 'site_objects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'portal_sessions',
        foreignKey: {
          name: 'portal_sessions_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'portal_sessions',
        foreignKey: {
          name: 'portal_sessions_invite_id_fkey',
          columns: ['invite_id'],
          references: { schema: 'public', table: 'portal_invites', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_domains',
        foreignKey: {
          name: 'site_domains_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_domains',
        foreignKey: {
          name: 'site_domains_object_id_fkey',
          columns: ['object_id'],
          references: { schema: 'public', table: 'site_objects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
