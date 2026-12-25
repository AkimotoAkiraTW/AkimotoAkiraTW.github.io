import { formatAmount, sanitizeAmount, toChineseAmount } from './number-to-chinese.logic';

describe('number-to-chinese.logic', () => {
  const cases: [string, string][] = [
    ['0', '零元整'],
    ['-0', '零元整'],
    ['0.5', '伍角'],
    ['0.05', '伍分'],
    ['1.05', '壹元零伍分'],
    ['10.50', '壹拾元伍角'],
    ['12345', '壹萬貳仟參佰肆拾伍元整'],
    ['10010000', '壹仟零壹萬元整'],
    ['100000001', '壹億零壹元整'],
    ['100005000', '壹億零伍仟元整'],
    ['1000050000', '壹拾億零伍萬元整'],
    ['1000000000000', '壹兆元整'],
    ['999999999999999', '玖佰玖拾玖兆玖仟玖佰玖拾玖億玖仟玖佰玖拾玖萬玖仟玖佰玖拾玖元整'],
    ['-3', '負參元整'],
    ['', ''],
    ['-', ''],
    ['.', ''],
  ];
  for (const [input, expected] of cases) {
    it(`converts "${input}"`, () => expect(toChineseAmount(input)).toBe(expected));
  }

  it('cleans pasted amounts', () => {
    expect(sanitizeAmount('NT$ 1,234.567')).toBe('1234.56');
    expect(sanitizeAmount('１２３')).toBe('123');
    expect(sanitizeAmount('007')).toBe('7');
    expect(sanitizeAmount('1.')).toBe('1.');
    expect(formatAmount('-1234567.8')).toBe('-1,234,567.8');
  });
});
