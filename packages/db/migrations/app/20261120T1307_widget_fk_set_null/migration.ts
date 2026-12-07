#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/eba5ec3b7fccac6985c819357217dde29e46f6dcc69a0ef950f35526f88c8ca0/contract';
import startContract from '../../snapshots/eba5ec3b7fccac6985c819357217dde29e46f6dcc69a0ef950f35526f88c8ca0/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/fe037a5380b12b6e3704a9e977b4cc8922ef2b1aaf2fb1918112c3044af93fae/contract';
import endContract from '../../snapshots/fe037a5380b12b6e3704a9e977b4cc8922ef2b1aaf2fb1918112c3044af93fae/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'conversations',
        constraint: 'conversations_widget_id_fkey',
        kind: 'foreignKey',
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'conversations',
        foreignKey: {
          name: 'conversations_widget_id_fkey',
          columns: ['widget_id'],
          references: { schema: 'public', table: 'widgets', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'visitors',
        constraint: 'visitors_widget_id_fkey',
        kind: 'foreignKey',
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'visitors',
        foreignKey: {
          name: 'visitors_widget_id_fkey',
          columns: ['widget_id'],
          references: { schema: 'public', table: 'widgets', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
