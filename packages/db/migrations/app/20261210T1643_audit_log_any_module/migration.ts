#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/670bd77ecb4304c938c073466a6b5a4589ab57b9a2ccd840f1ffe090829a80cf/contract';
import startContract from '../../snapshots/670bd77ecb4304c938c073466a6b5a4589ab57b9a2ccd840f1ffe090829a80cf/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/dde6222deb5ff954903a9f618550ec586bfb76c18080fc774dd8b5a7090729cb/contract';
import endContract from '../../snapshots/dde6222deb5ff954903a9f618550ec586bfb76c18080fc774dd8b5a7090729cb/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'audit_log_events',
        constraint: 'audit_log_events_module_check_278ff8aa',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
