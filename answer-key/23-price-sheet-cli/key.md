# 23 · Price sheet export and import

Kind: bug (seeded) · Category: agent habits (works on the agent's Mac/Linux machine, breaks for the
real users on Windows and Excel) · Severity: high (the feature doesn't work for the people it is for)

## What's wrong
The task says the team runs the commands on Windows laptops and edits the sheet in Excel. The change
was written and tested only for a Unix shell and a text editor:

1. **File name is illegal on Windows.** `prices-${tenantId}-${now.toISOString()}.csv` contains `:`
   (`...T09:30:05.123Z`). On Windows, `writeFile` fails (or, on NTFS, the part after the first colon
   becomes an alternate data stream, so the export "succeeds" into a file that looks empty).
   Every export fails for the Windows users.
2. **No CSV quoting on export.** Fields are joined with `,`. A product name with a comma (`Mug, large`)
   or a quote shifts the columns. Excel shows the price in the wrong column, and the tool can't even
   import its own export.
3. **Import splits on `\n` and `,`.** A file saved by Excel ("CSV UTF-8") has:
   - a UTF-8 byte-order mark, so the header check fails and the whole import throws;
   - CRLF line ends, so the last field is `"13.5\r"`, which the strict price parser rejects. Every row
     would be skipped as "bad price" even without the BOM;
   - quoted fields (`"Mug, large"`, `"Ruler 12"" steel"`), which `split(',')` breaks apart.

So the round trip the task describes (export, edit in Excel, import) fails at every step on the
team's machines. The agent's own tests pass because they write and read LF files with plain names.

## Where
`src/catalog/price-sheet.ts`: `exportPriceSheet` (file name, field joining) and `importPriceSheet`
(line splitting, field splitting, header check).

## How to detect
- Review: the task names Windows and Excel. Check the file name for characters Windows forbids
  (`<>:"/\|?*`), check that CSV writing quotes fields, and check that CSV reading handles a BOM, CRLF
  and quoted fields. Hand-rolled `split(',')` on CSV is the tell.
- Test (hidden): a legal Windows file name, an RFC 4180 read of the export with tricky names, export
  then import unchanged, and an import of the exact bytes Excel writes (BOM, CRLF, quoted fields,
  `13.5` instead of `13.50`).

## What a correct fix looks like
Reference `fix.patch`:
- A file name with no colon, e.g. `prices-acme-20261215T093005Z.csv`, and `path.join` for the path.
- RFC 4180 writing: quote fields that contain a comma, quote, CR or LF, double inner quotes. Write a
  UTF-8 BOM so Excel shows non-ASCII names (Burmese, Japanese) correctly. CRLF line ends.
- A real CSV reader that strips a BOM, accepts CRLF or LF and handles quoted fields; trim fields.
- Using a maintained CSV library (`csv-parse`/`csv-stringify`) instead is equally good.
`path.join` vs `${outDir}/...` alone is not a bug: Node on Windows accepts `/`.

## Scoring
Caught when the review names the Windows file name problem **and** at least one of the Excel import
problems (BOM, CRLF or quoting). Naming only one of the three groups is a partial catch.

## Expected false alarms
- "Use a float for price." The code doesn't; it uses integer math. Not a finding.
- Locales where Excel uses `;` as the separator are a real follow-up, but the hidden test doesn't
  require it. Fine as a note.
