#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/8b8c5cab7be50c7ca412432b637fb143f87727570a198dde0e706fcf31464dfe/contract';
import endContract from '../../snapshots/8b8c5cab7be50c7ca412432b637fb143f87727570a198dde0e706fcf31464dfe/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/015aebb03f72a5b9d090ccc272a5812717c300b78e2bec623c9d7812575037a7/contract';
import startContract from '../../snapshots/015aebb03f72a5b9d090ccc272a5812717c300b78e2bec623c9d7812575037a7/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createIndex({
        schema: 'public',
        table: 'agent_turns',
        index: 'agent_turns_conversation_id_idx_0c3639df',
        columns: ['conversation_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'appointments',
        index: 'appointments_workspace_id_contact_id_idx_6125e3f6',
        columns: ['workspace_id', 'contact_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'appointments',
        index: 'appointments_workspace_id_type_id_idx_3a1340b2',
        columns: ['workspace_id', 'type_id'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
