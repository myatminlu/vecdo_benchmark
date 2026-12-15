import pg from 'pg';

export default async function setup() {
  const url = process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5432/shopcore';
  const client = new pg.Client({ connectionString: url });
  try {
    await client.connect();
  } catch (err) {
    throw new Error(`tests need Postgres at ${url} (docker compose up -d): ${(err as Error).message}`);
  }
  await client.end();
}
