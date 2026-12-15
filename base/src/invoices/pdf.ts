import { formatMinor } from '../lib/money.ts';
import type { Invoice, InvoiceLine } from './repo.ts';

function esc(s: string): string {
  return s.replace(/[\\()]/g, (c) => `\\${c}`);
}

/** Renders a minimal single-page PDF. Good enough for the portal; the accounting export uses the JSON. */
export function renderInvoicePdf(invoice: Invoice, lines: InvoiceLine[], customerName: string): Buffer {
  const text = [
    `Invoice ${invoice.number}`,
    `Customer: ${customerName}`,
    ...lines.map((l) => `${l.lineNo}. ${l.description}  ${formatMinor(l.amountMinor, invoice.currency)}`),
    `Subtotal ${formatMinor(invoice.subtotalMinor, invoice.currency)}`,
    `Discount -${formatMinor(invoice.discountMinor, invoice.currency)}`,
    `Tax ${formatMinor(invoice.taxMinor, invoice.currency)}`,
    `Total ${formatMinor(invoice.totalMinor, invoice.currency)} ${invoice.currency}`,
  ];
  const stream = ['BT', '/F1 11 Tf', '50 780 Td', '14 TL', ...text.map((t) => `(${esc(t)}) Tj T*`), 'ET'].join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
