import { TradevanParserService, findDuplicateInvoices } from './tradevan-parser.service';

describe('TradevanParserService', () => {
  const service = new TradevanParserService();
  const header = '發票號碼,發票日期,單位代碼,買受人統編,買受人名稱,應稅金額,零稅金額,免稅金額,稅額,合計';

  it('keeps columns aligned for quoted names and thousands separators', () => {
    const { records, skipped } = service.parseCSV(
      `${header}\nAB12345678,20260101,001,12345678,"甲, 乙公司","1,000",0,0,50,"1,050"`,
    );
    expect(skipped).toBe(0);
    expect(records[0]).toEqual(
      jasmine.objectContaining({ buyerName: '甲, 乙公司', taxableAmt: 1000, taxAmt: 50, totalAmt: 1050, isB2C: false }),
    );
  });

  it('reports malformed rows instead of counting them as zero', () => {
    const { records, skipped } = service.parseCSV(
      'AB12345678,d,u,,甲,乙公司,1000,0,0,50,1050\n合計,1\n*AB12345679,d,u,,,-,-,-,-,-',
    );
    expect(skipped).toBe(2);
    expect(records.map((r) => [r.invNo, r.isVoid])).toEqual([['AB12345679', true]]);
  });

  it('back-calculates B2C tax on the period total and ignores voids', () => {
    const { records } = service.parseCSV(
      ['AB00000001,d,u,0000000000,,10,0,0,0,10', 'AB00000002,d,u,,,11,0,0,0,11', '*AB00000003,d,u,,,99,0,0,0,99'].join('\n'),
    );
    const stats = service.calcStats(records, 0.05);
    expect([stats.b2cGross, stats.b2cSalesAgg, stats.b2cTaxAgg, stats.invVoid]).toEqual([21, 20, 1, 1]);
    expect(service.buildCsv(records, 0.05)).toContain('【法定申報期總表】,20,0,0,1,21');
  });

  it('finds duplicated invoice numbers', () => {
    const { records } = service.parseCSV('AB00000001,d,u,,,10,0,0,0,10');
    expect(findDuplicateInvoices([...records, ...records])).toEqual(['AB00000001']);
  });
});
