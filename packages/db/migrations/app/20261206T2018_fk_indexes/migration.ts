#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/9fed5411de60ad40b010d94fec7cbd4a11c3048e46e2aa0eed2111179d0f8fe6/contract';
import endContract from '../../snapshots/9fed5411de60ad40b010d94fec7cbd4a11c3048e46e2aa0eed2111179d0f8fe6/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/e5910345016807b27209d581bdbe0bd6215a9bb945793b4de272291634d6cf82/contract';
import startContract from '../../snapshots/e5910345016807b27209d581bdbe0bd6215a9bb945793b4de272291634d6cf82/contract.json' with { type: 'json' };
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
