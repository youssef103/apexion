#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/28d0581989489806ab6b361f52edb85a276f3bdca06a79d3067313049be29703/contract';
import endContract from '../../snapshots/28d0581989489806ab6b361f52edb85a276f3bdca06a79d3067313049be29703/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c1250417c7b77ef7726441c859d634b6cef453ade074fe18d94e2a15c0e12467/contract';
import startContract from '../../snapshots/c1250417c7b77ef7726441c859d634b6cef453ade074fe18d94e2a15c0e12467/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [this.dropColumn({ schema: 'public', table: 'crm_contacts', column: 'notes' })];
  }
}

MigrationCLI.run(import.meta.url, M);
