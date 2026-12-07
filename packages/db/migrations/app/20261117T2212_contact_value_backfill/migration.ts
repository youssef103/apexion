#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/ad2dc6a0642e58e005683b206db5b1697464bede023ff59323a80dd133449b7a/contract';
import endContract from '../../snapshots/ad2dc6a0642e58e005683b206db5b1697464bede023ff59323a80dd133449b7a/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/4ef1359d9f567f3422b3c81058382a173ce75d67ec1f5f1482f68caf6ce9d1b4/contract';
import startContract from '../../snapshots/4ef1359d9f567f3422b3c81058382a173ce75d67ec1f5f1482f68caf6ce9d1b4/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropColumn({ schema: 'public', table: 'crm_contacts', column: 'email' }),
      this.dropColumn({ schema: 'public', table: 'crm_contacts', column: 'phone' }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
