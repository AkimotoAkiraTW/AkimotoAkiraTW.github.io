import { parseCsv, toCsv } from './csv';
import { localDateStamp } from './download';
import { decodeText } from './text-file';

describe('csv', () => {
  it('parses quoted commas, newlines, escaped quotes, BOM and CRLF', () => {
    expect(parseCsv('\uFEFFa,"1,234"\r\n"x ""y""","line1\nline2"\r\n\r\n')).toEqual([
      ['a', '1,234'],
      ['x "y"', 'line1\nline2'],
    ]);
  });

  it('round-trips special characters', () => {
    const rows = [['a,b', 'say "hi"', 'x\ny', '']];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});

describe('text and dates', () => {
  it('falls back to Big5 when the file is not UTF-8', () => {
    expect(decodeText(new Uint8Array([0xa4, 0xa4, 0xa4, 0xe5]).buffer)).toBe('中文');
    expect(decodeText(new TextEncoder().encode('中文').buffer as ArrayBuffer)).toBe('中文');
  });

  it('uses the local calendar date', () => {
    expect(localDateStamp(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
  });
});
