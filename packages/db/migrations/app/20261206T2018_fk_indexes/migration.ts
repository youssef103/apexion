#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/13c1504f3df5be057c0cb11016dbe9a99dd5f49cc58d0b1da9d5637a0a0102ea/contract';
import endContract from '../../snapshots/13c1504f3df5be057c0cb11016dbe9a99dd5f49cc58d0b1da9d5637a0a0102ea/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/cfb52ed2ec9511bd0570b931e61ca1b46df5c1357c30eeea6725478ee56bde7a/contract';
import startContract from '../../snapshots/cfb52ed2ec9511bd0570b931e61ca1b46df5c1357c30eeea6725478ee56bde7a/contract.json' with { type: 'json' };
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
