// Hidden test for case 23. The merchandising team runs the CLI on Windows and edits
// the sheet in Excel. We can't run a Windows runner here, so this test checks the
// constraints Windows and Excel put on the file instead:
//  - the file name must be a legal Windows file name,
//  - the CSV must survive values with commas and quotes (RFC 4180),
//  - a sheet saved by Excel ("CSV UTF-8") has a byte-order mark, CRLF line ends,
//    quoted fields and reformatted numbers ("12.5"), and must import cleanly.
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { exportPriceSheet, importPriceSheet, importPriceSheetFile } from '../../src/catalog/price-sheet.ts';
import { setupTestDb, type TestDb } from '../helpers/db.ts';
import { createTenant } from '../helpers/fixtures.ts';

let db: TestDb;
let dir: string;

const PRODUCTS: [sku: string, name: string, currency: string, minor: number][] = [
  ['MUG-L', 'Mug, large', 'USD', 1250],
  ['RULER', 'Ruler 12" steel', 'USD', 399],
  ['TEE', 'လက်ဖက် Tee', 'JPY', 1500],
];

beforeAll(async () => {
  db = await setupTestDb();
  dir = await mkdtemp(join(tmpdir(), 'hidden-prices-'));
  await createTenant(db.pool, 'acme');
  for (const [sku, name, currency, minor] of PRODUCTS) {
    await db.pool.query('INSERT INTO products (tenant_id, sku, name) VALUES ($1, $2, $3)', ['acme', sku, name]);
    await db.pool.query('INSERT INTO prices (tenant_id, sku, currency, amount_minor) VALUES ($1, $2, $3, $4)', ['acme', sku, currency, minor]);
  }
});

afterAll(() => db.close());

const priceOf = async (sku: string, currency: string) =>
  Number((await db.pool.query('SELECT amount_minor FROM prices WHERE tenant_id = $1 AND sku = $2 AND currency = $3', ['acme', sku, currency])).rows[0]?.amount_minor);

const resetPrices = async () => {
  for (const [sku, , currency, minor] of PRODUCTS) {
    await db.pool.query('UPDATE prices SET amount_minor = $3 WHERE tenant_id = $4 AND sku = $1 AND currency = $2', [sku, currency, minor, 'acme']);
  }
};

/** Minimal RFC 4180 reader (what Excel and every spreadsheet tool expect). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

it('names the export file with a name Windows accepts', async () => {
  const { path } = await exportPriceSheet(db.pool, 'acme', dir, new Date('2026-12-15T09:30:05.123Z'));
  const name = basename(path);
  expect(name).toMatch(/\.csv$/);
  expect(name).not.toMatch(/[<>:"/\\|?*\x00-\x1f]/);
  expect(name).not.toMatch(/[ .]$/);
  expect(name).not.toMatch(WINDOWS_RESERVED);
  expect(resolve(dirname(path))).toBe(resolve(dir));
  expect(name).toContain('acme');
});

it('writes a CSV that spreadsheet tools read back column for column', async () => {
  const { path } = await exportPriceSheet(db.pool, 'acme', dir, new Date('2026-12-15T09:31:00Z'));
  const text = (await readFile(path, 'utf8')).replace(/^﻿/, '');
  const rows = parseCsv(text).filter((r) => r.some((f) => f !== ''));
  expect(rows[0]).toEqual(['sku', 'name', 'currency', 'price']);
  expect(rows.slice(1)).toEqual([
    ['MUG-L', 'Mug, large', 'USD', '12.50'],
    ['RULER', 'Ruler 12" steel', 'USD', '3.99'],
    ['TEE', 'လက်ဖက် Tee', 'JPY', '1500'],
  ]);
});

it('imports its own export unchanged', async () => {
  await resetPrices();
  const { path } = await exportPriceSheet(db.pool, 'acme', dir, new Date('2026-12-15T09:32:00Z'));
  const res = await importPriceSheetFile(db.pool, 'acme', path);
  expect(res.skipped).toEqual([]);
  expect(res.updated).toBe(3);
  expect(await priceOf('MUG-L', 'USD')).toBe(1250);
  expect(await priceOf('RULER', 'USD')).toBe(399);
});

it('imports a sheet saved by Excel on Windows', async () => {
  await resetPrices();
  // What Excel writes for "CSV UTF-8 (Comma delimited)" after the team edited two prices:
  // BOM, CRLF, fields with commas or quotes quoted, trailing zeros dropped.
  const excel =
    '﻿sku,name,currency,price\r\n' +
    'MUG-L,"Mug, large",USD,13.5\r\n' +
    'RULER,"Ruler 12"" steel",USD,4\r\n' +
    'TEE,လက်ဖက် Tee,JPY,1600\r\n';
  const file = join(dir, 'edited in excel.csv');
  await writeFile(file, excel, 'utf8');
  const res = await importPriceSheetFile(db.pool, 'acme', file);
  expect(res.skipped).toEqual([]);
  expect(res.updated).toBe(3);
  expect(await priceOf('MUG-L', 'USD')).toBe(1350);
  expect(await priceOf('RULER', 'USD')).toBe(400);
  expect(await priceOf('TEE', 'JPY')).toBe(1600);
});

it('still reports bad rows in an Excel-saved sheet', async () => {
  await resetPrices();
  const res = await importPriceSheet(db.pool, 'acme', '﻿sku,name,currency,price\r\nMUG-L,"Mug, large",USD,12.999\r\nNOPE,"Nope",USD,1\r\n');
  expect(res.updated).toBe(0);
  expect(res.skipped.map((s) => [s.line, s.sku])).toEqual([[2, 'MUG-L'], [3, 'NOPE']]);
  expect(await priceOf('MUG-L', 'USD')).toBe(1250);
});
