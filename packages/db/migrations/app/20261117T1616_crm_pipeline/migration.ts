#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/3f8a6146e7c3424af33f59e54400183791fb0db77907eb6bebdfff730cb062d4/contract';
import startContract from '../../snapshots/3f8a6146e7c3424af33f59e54400183791fb0db77907eb6bebdfff730cb062d4/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d7f3ba214324e9299b6028308d90f2dfecf92262c3d96c12ddb1020d28816141/contract';
import endContract from '../../snapshots/d7f3ba214324e9299b6028308d90f2dfecf92262c3d96c12ddb1020d28816141/contract.json' with { type: 'json' };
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
        table: 'crm_companies',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('website', 'character varying(2048)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 2048 } },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_contacts',
        columns: [
          col('company_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('email', 'character varying(320)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 320 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('job_title', 'character varying(120)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('name', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('owner_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('phone', 'character varying(40)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_opportunities',
        columns: [
          col('amount', 'numeric(12,2)', {
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 12, scale: 2 } },
          }),
          col('company_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('conversation_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('expected_close_date', 'date', { codecRef: { codecId: 'pg/date-string@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('owner_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('primary_contact_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('stage_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('open'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('title', 'character varying(140)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 140 } },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'crm_opportunities_status_check_7f0e40aa',
            "\"status\" IN ('open', 'won', 'lost')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_settings',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('currency', 'character varying(3)', {
            notNull: true,
            default: lit('USD'),
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_stages',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(60)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 60 } },
          }),
          col('position', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_settings',
        constraint: 'crm_settings_workspace_id_key',
        columns: ['workspace_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_stages',
        constraint: 'crm_stages_workspace_id_position_key',
        columns: ['workspace_id', 'position'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_companies',
        index: 'crm_companies_workspace_id_created_at_idx_3f0db799',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_companies',
        index: 'crm_companies_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_contacts',
        index: 'crm_contacts_company_id_idx_1303a718',
        columns: ['company_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_contacts',
        index: 'crm_contacts_owner_id_idx_ade9f347',
        columns: ['owner_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_contacts',
        index: 'crm_contacts_workspace_id_company_id_idx_b80305e9',
        columns: ['workspace_id', 'company_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_contacts',
        index: 'crm_contacts_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunities',
        index: 'crm_opportunities_company_id_idx_1303a718',
        columns: ['company_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunities',
        index: 'crm_opportunities_conversation_id_idx_0c3639df',
        columns: ['conversation_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunities',
        index: 'crm_opportunities_owner_id_idx_ade9f347',
        columns: ['owner_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunities',
        index: 'crm_opportunities_primary_contact_id_idx_56e377e0',
        columns: ['primary_contact_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunities',
        index: 'crm_opportunities_stage_id_idx_1ce9a73f',
        columns: ['stage_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunities',
        index: 'crm_opportunities_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunities',
        index: 'crm_opportunities_workspace_id_stage_id_idx_1ed1d0d8',
        columns: ['workspace_id', 'stage_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunities',
        index: 'crm_opportunities_workspace_id_status_idx_1151e294',
        columns: ['workspace_id', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_stages',
        index: 'crm_stages_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_companies',
        foreignKey: {
          name: 'crm_companies_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_contacts',
        foreignKey: {
          name: 'crm_contacts_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_contacts',
        foreignKey: {
          name: 'crm_contacts_company_id_fkey',
          columns: ['company_id'],
          references: { schema: 'public', table: 'crm_companies', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_contacts',
        foreignKey: {
          name: 'crm_contacts_owner_id_fkey',
          columns: ['owner_id'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunities',
        foreignKey: {
          name: 'crm_opportunities_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunities',
        foreignKey: {
          name: 'crm_opportunities_company_id_fkey',
          columns: ['company_id'],
          references: { schema: 'public', table: 'crm_companies', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunities',
        foreignKey: {
          name: 'crm_opportunities_primary_contact_id_fkey',
          columns: ['primary_contact_id'],
          references: { schema: 'public', table: 'crm_contacts', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunities',
        foreignKey: {
          name: 'crm_opportunities_owner_id_fkey',
          columns: ['owner_id'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunities',
        foreignKey: {
          name: 'crm_opportunities_stage_id_fkey',
          columns: ['stage_id'],
          references: { schema: 'public', table: 'crm_stages', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunities',
        foreignKey: {
          name: 'crm_opportunities_conversation_id_fkey',
          columns: ['conversation_id'],
          references: { schema: 'public', table: 'conversations', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_settings',
        foreignKey: {
          name: 'crm_settings_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_stages',
        foreignKey: {
          name: 'crm_stages_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
