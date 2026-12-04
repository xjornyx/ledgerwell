import { round2 } from './utils';
/** Parses the transactions out of an OFX/QFX bank statement (SGML or XML flavour). */
export function parseOFX(text: string): { date: string; description: string; amount: number; fitid?: string }[] {
  const out: { date: string; description: string; amount: number; fitid?: string }[] = [];
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  const tag = (b: string, name: string) => {
    const m = b.match(new RegExp(`<${name}>([^<\r\n]*)`, 'i'));
    return m ? m[1].trim() : '';
  };
  for (const raw of blocks) {
    const b = raw.split(/<\/STMTTRN>/i)[0];
    const dt = tag(b, 'DTPOSTED');
    const amt = Number(tag(b, 'TRNAMT').replace(',', '.'));
    if (!dt || !Number.isFinite(amt)) continue;
    const name = tag(b, 'NAME');
    const memo = tag(b, 'MEMO');
    out.push({
      date: `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}`,
      description: (name || memo || 'Transaction').replace(/&amp;/g, '&'),
      amount: round2(amt),
      fitid: tag(b, 'FITID') || undefined,
    });
  }
  return out;
}
