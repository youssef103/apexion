#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/c0a98389308341cbd6c77b4a66278540aee0eb4596fce5d7028469984ade3db9/contract';
import startContract from '../../snapshots/c0a98389308341cbd6c77b4a66278540aee0eb4596fce5d7028469984ade3db9/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/898ca0eaa75801f2619820197a4a9c568a3619aaa0b62c57e73fee2a1f551395/contract';
import endContract from '../../snapshots/898ca0eaa75801f2619820197a4a9c568a3619aaa0b62c57e73fee2a1f551395/contract.json' with { type: 'json' };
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
