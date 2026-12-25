/** 國字大寫金額：輸入清理與轉換規則。以字串運算，避免浮點誤差。 */

export const MAX_INTEGER_DIGITS = 15;

const DIGITS = ['零', '壹', '貳', '參', '肆', '伍', '陸', '柒', '捌', '玖'];
const UNITS = ['', '拾', '佰', '仟'];
const GROUP_UNITS = ['', '萬', '億', '兆'];

/** 清理輸入：接受全形數字、千分位與貨幣符號；限制 15 位整數、2 位小數。 */
export function sanitizeAmount(value: string | number | null): string {
  const text = String(value ?? '').normalize('NFKC').replace(/[^0-9.-]/g, '');
  const sign = text.startsWith('-') ? '-' : '';
  const [integer, ...fraction] = text.replace(/-/g, '').split('.');
  const digits = integer.replace(/^0+(?=\d)/, '').slice(0, MAX_INTEGER_DIGITS);
  return sign + digits + (fraction.length ? `.${fraction.join('').slice(0, 2)}` : '');
}

export function formatAmount(amount: string): string {
  if (!/\d/.test(amount)) return '';
  const [integer, fraction] = amount.split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

/** 轉換四位以內的一節，例如 1010 → 壹仟零壹拾。 */
function convertGroup(group: string): string {
  let result = '';
  let pendingZero = false;
  for (let i = 0; i < group.length; i++) {
    const digit = Number(group[i]);
    if (digit === 0) {
      pendingZero = result !== '';
      continue;
    }
    result += (pendingZero ? '零' : '') + DIGITS[digit] + UNITS[group.length - 1 - i];
    pendingZero = false;
  }
  return result;
}

function convertInteger(integer: string): string {
  let result = '';
  let skippedGroup = false;
  const groupCount = Math.ceil(integer.length / 4);
  for (let index = groupCount - 1; index >= 0; index--) {
    const end = integer.length - index * 4;
    const group = integer.slice(Math.max(0, end - 4), end);
    if (Number(group) === 0) {
      skippedGroup = true;
      continue;
    }
    const needsZero = result !== '' && (skippedGroup || group.startsWith('0'));
    result += (needsZero ? '零' : '') + convertGroup(group) + GROUP_UNITS[index];
    skippedGroup = false;
  }
  return result;
}

/** 轉為國字大寫；尚未輸入任何數字時回傳空字串。 */
export function toChineseAmount(value: string): string {
  const amount = sanitizeAmount(value);
  if (!/\d/.test(amount)) return '';

  const [integer, fraction = ''] = amount.replace('-', '').split('.');
  const integerText = convertInteger(integer);
  const jiao = Number(fraction[0] ?? 0);
  const fen = Number(fraction[1] ?? 0);
  if (!integerText && !jiao && !fen) return '零元整';

  let result = integerText ? `${integerText}元` : '';
  if (jiao) result += `${DIGITS[jiao]}角`;
  // 有元無角時補零：壹元零伍分，避免被竄改或誤讀。
  if (fen) result += `${integerText && !jiao ? '零' : ''}${DIGITS[fen]}分`;
  if (!jiao && !fen) result += '整';
  return (amount.startsWith('-') ? '負' : '') + result;
}
