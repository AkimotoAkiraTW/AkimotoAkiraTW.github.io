import { normalizeEndpointUrl, normalizeFrequency, parseStoredEndpoints } from './connection-checker.logic';

describe('connection-checker.logic', () => {
  it('completes bare hosts instead of treating them as relative paths', () => {
    expect(normalizeEndpointUrl(' example.com/a ')).toEqual({ ok: true, url: 'https://example.com/a' });
    expect(normalizeEndpointUrl('localhost:3000')).toEqual({ ok: true, url: 'http://localhost:3000/' });
    expect(normalizeEndpointUrl('192.168.1.5')).toEqual({ ok: true, url: 'http://192.168.1.5/' });
  });

  it('rejects empty, malformed and unsupported URLs', () => {
    for (const url of ['', 'https://', 'ftp://example.com', 'a b']) {
      expect(normalizeEndpointUrl(url).ok).withContext(url).toBeFalse();
    }
  });

  it('normalizes frequencies and stored data', () => {
    expect([10, '800', null, NaN, -5].map(normalizeFrequency)).toEqual([50, 800, 500, 500, 500]);
    expect(parseStoredEndpoints({})).toEqual([]);
    expect(parseStoredEndpoints([null, { url: 1 }, { url: 'a' }])).toEqual([{ url: 'a', frequencyMs: 500 }]);
  });
});
