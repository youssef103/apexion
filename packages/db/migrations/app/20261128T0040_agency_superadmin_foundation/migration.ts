#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/c6345e6b745201467051308f1caca3daf5664937e5ad79c260a966f230bde1cc/contract';
import startContract from '../../snapshots/c6345e6b745201467051308f1caca3daf5664937e5ad79c260a966f230bde1cc/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/15e1d712b696fa3c54182ac76a6c50ed8c4dd6d4935f8b79008b158f9200dee1/contract';
import endContract from '../../snapshots/15e1d712b696fa3c54182ac76a6c50ed8c4dd6d4935f8b79008b158f9200dee1/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  rawSql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'admin_audit_events',
        columns: [
          col('action', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('actor_label', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('actor_user_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('summary', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('target_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('target_type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'agencies',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('neon_auth_org_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('owner_user_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'agency_members',
        columns: [
          col('agency_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('avatar_url', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('built_in_role', 'text', {
            notNull: true,
            default: lit('member'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('neon_auth_member_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('role_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('user_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'agency_members_built_in_role_check_84294ca1',
            "\"built_in_role\" IN ('owner', 'admin', 'member')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'custom_roles',
        columns: [
          col('agency_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('capabilities', 'text[]', {
            notNull: true,
            default: lit([]),
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'custom_roles_capabilities_elem_not_null_7648f0ee',
            'array_position("capabilities", NULL) IS NULL',
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'platform_admins',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('user_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['user_id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'tenant_sessions',
        columns: [
          col('agency_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('ended_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('expires_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('reason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('token_hash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('user_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('workspace_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['token_hash'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'members',
        column: col('role_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('agency_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      // One agency per existing workspace, owned by that workspace's owner
      // member. Every statement is guarded so a re-run cannot duplicate rows or
      // overwrite a link that already exists.
      rawSql({
        id: 'data.agencies_backfill',
        label: 'Backfill agencies and agency owners from workspaces',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'agencies' },
        },
        precheck: [
          {
            description: 'backfill can run',
            sql: 'SELECT TRUE AS "result"',
          },
        ],
        execute: [
          {
            description: 'create one agency per workspace that has an owner',
            sql: 'INSERT INTO "public"."agencies" ("id", "name", "owner_user_id", "created_at", "updated_at") SELECT gen_random_uuid(), "w"."name", "m"."user_id", now(), now() FROM "public"."workspaces" AS "w" INNER JOIN "public"."members" AS "m" ON "m"."workspace_id" = "w"."id" AND "m"."role" = \'owner\' WHERE "w"."agency_id" IS NULL AND NOT EXISTS (SELECT 1 FROM "public"."agencies" AS "a" WHERE "a"."owner_user_id" = "m"."user_id")',
          },
          {
            description: 'link each workspace to its owner\'s agency',
            sql: 'UPDATE "public"."workspaces" AS "w" SET "agency_id" = "a"."id" FROM "public"."members" AS "m", "public"."agencies" AS "a" WHERE "m"."workspace_id" = "w"."id" AND "m"."role" = \'owner\' AND "a"."owner_user_id" = "m"."user_id" AND "w"."agency_id" IS NULL',
          },
          {
            description: 'create owner agency memberships',
            sql: 'INSERT INTO "public"."agency_members" ("id", "agency_id", "user_id", "built_in_role", "name", "avatar_url", "neon_auth_member_id", "created_at", "updated_at") SELECT gen_random_uuid(), "w"."agency_id", "m"."user_id", \'owner\', "m"."name", "m"."avatar_url", "m"."neon_auth_member_id", now(), now() FROM "public"."workspaces" AS "w" INNER JOIN "public"."members" AS "m" ON "m"."workspace_id" = "w"."id" AND "m"."role" = \'owner\' WHERE "w"."agency_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."agency_members" AS "am" WHERE "am"."agency_id" = "w"."agency_id" AND "am"."user_id" = "m"."user_id")',
          },
        ],
        postcheck: [
          {
            description: 'every owned workspace is linked to an agency with an owner membership',
            sql: 'SELECT NOT EXISTS (SELECT 1 FROM "public"."workspaces" AS "w" INNER JOIN "public"."members" AS "m" ON "m"."workspace_id" = "w"."id" AND "m"."role" = \'owner\' WHERE "w"."agency_id" IS NULL OR NOT EXISTS (SELECT 1 FROM "public"."agency_members" AS "am" WHERE "am"."agency_id" = "w"."agency_id" AND "am"."user_id" = "m"."user_id" AND "am"."built_in_role" = \'owner\')) AS "result"',
          },
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'agencies',
        constraint: 'agencies_neon_auth_org_id_key',
        columns: ['neon_auth_org_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'agency_members',
        constraint: 'agency_members_neon_auth_member_id_key',
        columns: ['neon_auth_member_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'agency_members',
        constraint: 'agency_members_agency_id_user_id_key',
        columns: ['agency_id', 'user_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'custom_roles',
        constraint: 'custom_roles_agency_id_name_key',
        columns: ['agency_id', 'name'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'admin_audit_events',
        index: 'admin_audit_events_actor_user_id_idx_c46ca325',
        columns: ['actor_user_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'admin_audit_events',
        index: 'admin_audit_events_created_at_idx_225d8c0f',
        columns: ['created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'agencies',
        index: 'agencies_owner_user_id_idx_89229f56',
        columns: ['owner_user_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'agency_members',
        index: 'agency_members_agency_id_idx_2d866cfd',
        columns: ['agency_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'agency_members',
        index: 'agency_members_role_id_idx_d9467c50',
        columns: ['role_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'custom_roles',
        index: 'custom_roles_agency_id_idx_2d866cfd',
        columns: ['agency_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'members',
        index: 'members_role_id_idx_d9467c50',
        columns: ['role_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'tenant_sessions',
        index: 'tenant_sessions_user_id_idx_6c952402',
        columns: ['user_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workspaces',
        index: 'workspaces_agency_id_idx_2d866cfd',
        columns: ['agency_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'agency_members',
        foreignKey: {
          name: 'agency_members_agency_id_fkey',
          columns: ['agency_id'],
          references: { schema: 'public', table: 'agencies', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'agency_members',
        foreignKey: {
          name: 'agency_members_role_id_fkey',
          columns: ['role_id'],
          references: { schema: 'public', table: 'custom_roles', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'custom_roles',
        foreignKey: {
          name: 'custom_roles_agency_id_fkey',
          columns: ['agency_id'],
          references: { schema: 'public', table: 'agencies', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'members',
        foreignKey: {
          name: 'members_role_id_fkey',
          columns: ['role_id'],
          references: { schema: 'public', table: 'custom_roles', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workspaces',
        foreignKey: {
          name: 'workspaces_agency_id_fkey',
          columns: ['agency_id'],
          references: { schema: 'public', table: 'agencies', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
