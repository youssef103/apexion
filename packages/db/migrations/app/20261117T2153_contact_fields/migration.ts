#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/678319286ac2b79737620b3c37bba5761affc2696410025994bfada71e26f5cc/contract';
import startContract from '../../snapshots/678319286ac2b79737620b3c37bba5761affc2696410025994bfada71e26f5cc/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/4ef1359d9f567f3422b3c81058382a173ce75d67ec1f5f1482f68caf6ce9d1b4/contract';
import endContract from '../../snapshots/4ef1359d9f567f3422b3c81058382a173ce75d67ec1f5f1482f68caf6ce9d1b4/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'crm_contact_emails',
        columns: [
          col('contact_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('position', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('value', 'character varying(320)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 320 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_contact_phones',
        columns: [
          col('contact_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('position', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('value', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_contacts',
        column: col('avatar_key', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_contacts',
        column: col('dnd', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_contacts',
        column: col('dnd_calls', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_contacts',
        column: col('dnd_email', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_contacts',
        column: col('dnd_inbound', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_contacts',
        column: col('dnd_sms', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_contacts',
        column: col('time_zone', 'character varying(64)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 64 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_contacts',
        column: col('type', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_contact_emails',
        constraint: 'crm_contact_emails_contact_id_position_key',
        columns: ['contact_id', 'position'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_contact_phones',
        constraint: 'crm_contact_phones_contact_id_position_key',
        columns: ['contact_id', 'position'],
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'crm_contacts',
        constraint: 'crm_contacts_type_check_3615b892',
        expression: "\"type\" IN ('lead', 'customer', 'prospect', 'partner', 'vendor')",
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_contact_emails',
        index: 'crm_contact_emails_contact_id_idx_f6f6ad79',
        columns: ['contact_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_contact_phones',
        index: 'crm_contact_phones_contact_id_idx_f6f6ad79',
        columns: ['contact_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_contact_emails',
        foreignKey: {
          name: 'crm_contact_emails_contact_id_fkey',
          columns: ['contact_id'],
          references: { schema: 'public', table: 'crm_contacts', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_contact_phones',
        foreignKey: {
          name: 'crm_contact_phones_contact_id_fkey',
          columns: ['contact_id'],
          references: { schema: 'public', table: 'crm_contacts', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
