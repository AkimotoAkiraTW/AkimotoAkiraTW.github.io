import { MediaParserService, countDuplicateRecords } from './media-parser.service';

function line(invNo: string, amount: number, taxType: string, opts: { buyer?: string; tax?: number; special?: string } = {}) {
  return (
    '35'.padEnd(18, '0') + '11501' + (opts.buyer ?? '').padEnd(8) + '87654321' + 'AB' + invNo +
    String(amount).padStart(12, '0') + taxType + String(opts.tax ?? 0).padStart(10, '0') +
    ' '.repeat(6) + (opts.special ?? ' ') + '  '
  );
}

describe('MediaParserService', () => {
  const service = new MediaParserService();
  const parse = (...lines: string[]) => service.parseFile(lines.join('\r\n'), 'a.txt');

  it('separates taxable, zero-rated, exempt and void sales', () => {
    const { records, skipped } = parse(
      line('00000001', 1050, '1'),
      line('00000002', 1000, '1', { buyer: '12345678', tax: 50 }),
      line('00000003', 300, '2'),
      line('00000004', 200, '3'),
      line('00000005', 9999, 'F'),
      'short',
      '',
    );
    const stats = service.calcStats(records, 0.05, 0.25);
    expect(skipped).toBe(1);
    expect(stats.taxSales).toBe(2000);
    expect(stats.totalTax).toBe(100);
    expect(stats.exSales).toBe(200);
    expect(stats.totalSales).toBe(2500);
    expect(stats.unclassifiedCount).toBe(0);
  });

  it('does not count a zero-rated special row twice', () => {
    const stats = service.calcStats(parse(line('00000001', 300, '2', { special: '1' })).records, 0.05, 0.25);
    expect(stats.totalSales).toBe(300);
  });

  it('treats a 0% special rate as no tax', () => {
    const stats = service.calcStats(parse(line('00000001', 300, '1', { special: '1' })).records, 0.05, 0);
    expect([stats.specialTaxSales, stats.specialTaxAmount]).toEqual([300, 0]);
  });

  it('flags unknown tax types and identical rows', () => {
    const { records } = parse(line('00000001', 300, 'X'), line('00000001', 300, 'X'), line('00000001', 5, '1'));
    expect(service.calcStats(records, 0.05, 0.25).unclassifiedCount).toBe(2);
    expect(countDuplicateRecords(records)).toBe(1);
  });
});
