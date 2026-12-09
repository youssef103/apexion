#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/47ac792996aaf340a1968012d8848a1a822216cfa699cb219900e63d8f538520/contract';
import endContract from '../../snapshots/47ac792996aaf340a1968012d8848a1a822216cfa699cb219900e63d8f538520/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/65b7eb1e1bff4e3d08e6ef88a59dbc5c2765be40ff0913255818915f750280d1/contract';
import startContract from '../../snapshots/65b7eb1e1bff4e3d08e6ef88a59dbc5c2765be40ff0913255818915f750280d1/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'mailboxes',
        constraint: 'mailboxes_provider_check_941f575d',
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'mailboxes',
        constraint: 'mailboxes_provider_check_98de6307',
        expression: sql`"provider" IN ('outlook', 'google', 'yahoo', 'imap', 'smtp', 'resend')`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
