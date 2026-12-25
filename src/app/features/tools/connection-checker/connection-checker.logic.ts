/** 監控端點的設定驗證；與畫面、計時器無關。 */

export const DEFAULT_FREQUENCY_MS = 500;
export const MIN_FREQUENCY_MS = 50;

export interface EndpointConfig {
  url: string;
  frequencyMs: number;
}

export type EndpointUrlResult = { ok: true; url: string } | { ok: false; error: string };

const LOCAL_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i;

/**
 * 驗證並補齊網址。沒寫協定時內網補 http、其餘補 https；
 * 否則 fetch 會把 "example.com" 當成本站的相對路徑。
 */
export function normalizeEndpointUrl(raw: string): EndpointUrlResult {
  const text = raw.trim();
  if (!text) return { ok: false, error: '請輸入網址。' };
  // Chrome 會把主機名稱裡的空白編碼成 %20 而不報錯
  if (/\s/.test(text)) return { ok: false, error: '網址不可包含空白。' };

  const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(text);
  const candidate = hasScheme ? text : `${LOCAL_HOST.test(text) ? 'http' : 'https'}://${text}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return { ok: false, error: '網址格式不正確。' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, error: '僅支援 http 與 https。' };
  }
  return { ok: true, url: url.href };
}

export function normalizeFrequency(value: unknown): number {
  const ms = Math.round(Number(value));
  return Number.isFinite(ms) && ms > 0 ? Math.max(MIN_FREQUENCY_MS, ms) : DEFAULT_FREQUENCY_MS;
}

/** 還原儲存的端點清單，略過形狀不符的項目。 */
export function parseStoredEndpoints(value: unknown): EndpointConfig[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => typeof item?.url === 'string')
    .map((item) => ({ url: item.url, frequencyMs: normalizeFrequency(item.frequencyMs) }));
}
