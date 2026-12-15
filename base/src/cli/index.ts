import { loadConfig } from '../lib/config.ts';
import { createPool } from '../lib/db.ts';
import { migrate } from '../lib/migrate.ts';
import { dailySales } from '../reports/daily.ts';

type Command = (args: string[]) => Promise<void>;

const commands: Record<string, Command> = {
  async migrate() {
    const pool = createPool(loadConfig().databaseUrl);
    try {
      const applied = await migrate(pool);
      console.log(applied.length ? `applied: ${applied.join(', ')}` : 'up to date');
    } finally {
      await pool.end();
    }
  },

  async report([tenantId, day]) {
    if (!tenantId || !day) throw new Error('usage: report <tenantId> <YYYY-MM-DD>');
    const pool = createPool(loadConfig().databaseUrl);
    try {
      console.log(JSON.stringify(await dailySales(pool, tenantId, day), null, 2));
    } finally {
      await pool.end();
    }
  },
};

export async function main(argv: string[]): Promise<number> {
  const [name, ...rest] = argv;
  const cmd = name ? commands[name] : undefined;
  if (!cmd) {
    console.error(`commands: ${Object.keys(commands).join(', ')}`);
    return 2;
  }
  try {
    await cmd(rest);
    return 0;
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
