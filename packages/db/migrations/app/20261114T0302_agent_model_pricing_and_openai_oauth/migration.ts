#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/03f4f16bea0c6e6220b754828f467ea30f33dff5525c05f99a0b88d96b093985/contract';
import endContract from '../../snapshots/03f4f16bea0c6e6220b754828f467ea30f33dff5525c05f99a0b88d96b093985/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/a88a3c414bdc3877939fc45bade8b587334e9033fe12ebeb80f02f52463a6f76/contract';
import startContract from '../../snapshots/a88a3c414bdc3877939fc45bade8b587334e9033fe12ebeb80f02f52463a6f76/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'agent_configs',
        column: col('encrypted_openai_tokens', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'agent_configs',
        column: col('openai_token_iv', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'agent_configs',
        column: col('openai_token_tag', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'agent_models',
        column: col('pricing_source', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
