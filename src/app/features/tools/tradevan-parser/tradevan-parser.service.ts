import { Injectable } from '@angular/core';
import { parseCsv, toCsv } from '../../../shared/utils/csv';
import { downloadCsv, localDateStamp } from '../../../shared/utils/download';

// ─── 資料模型 ─────────────────────────────────────────────────────────────────

export interface TradevanRecord {
  invNo: string;
  isVoid: boolean;
  date: string;
  unit: string;
  buyerId: string;
  buyerName: string;
  taxableAmt: number;   // 應稅金額（B2C=含稅定價, B2B=未稅）
  zeroTaxAmt: number;   // 零稅率銷售金額
  exemptAmt: number;    // 免稅銷售金額
  taxAmt: number;       // 明細稅額（B2C 依法為 0，整期回推）
  totalAmt: number;     // 合計（參考用）
  isB2C: boolean;
  origTaxableAmt: number; // 原始含稅應稅金額（B2C 整期回推用）
}

export interface TradevanStats {
  invTotal: number;
  invValid: number;
  invVoid: number;
  invB2C: number;
  invB2B: number;
  // 一般應稅
  b2cGross: number;
  b2cSalesAgg: number;
  b2cTaxAgg: number;
  b2bSales: number;
  b2bTax: number;
  taxSalesTotal: number;
  taxAmountTotal: number;
  taxGrossTotal: number;
  // 零稅率/免稅
  zeroSales: number;
  exSales: number;
  // 總計
  totalSales: number;
  totalTax: number;
}

export interface TradevanParseResult {
  records: TradevanRecord[];
  /** 不符合發票格式而未納入的行數（不含標題列） */
  skipped: number;
}

/** 去除空白與 Excel 的 ="..." 文字包裝 */
function cleanCell(value: string | undefined): string {
  return (value ?? '').trim().replace(/^="(.*)"$/, '$1').trim();
}

/** 解析金額，接受千分位與貨幣符號；空白為 0，無法辨識時回傳 null */
function parseAmount(value: string | undefined): number | null {
  const text = cleanCell(value).replace(/[,$\s]/g, '');
  if (!text) return 0;
  const amount = Number(text);
  return Number.isFinite(amount) ? Math.round(amount) : null;
}

/** 找出重複出現的有效發票號碼（例如同一份檔案上傳兩次） */
export function findDuplicateInvoices(rows: readonly TradevanRecord[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const row of rows) {
    if (row.isVoid) continue;
    if (seen.has(row.invNo)) duplicates.add(row.invNo);
    seen.add(row.invNo);
  }
  return [...duplicates];
}

// ─── Service ──────────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class TradevanParserService {

  /**
   * 解析關貿 CSV 格式
   * 欄位: 發票號碼, 發票日期, 單位代碼, 買受人統編, 買受人名稱,
   *       應稅金額, 零稅金額, 免稅金額, 稅額, 合計
   */
  parseCSV(text: string): TradevanParseResult {
    const records: TradevanRecord[] = [];
    let skipped = 0;

    for (const cols of parseCsv(text)) {
      const rawInvNo = cleanCell(cols[0]);
      if (rawInvNo.includes('發票號碼')) continue;

      const amounts = cols.slice(5, 10).map(parseAmount);
      // 僅接受發票號碼格式（允許 * 開頭代表作廢）；金額壞掉的列寧可回報也不當成 0
      const isVoid = rawInvNo.startsWith('*');
      if (
        cols.length < 10 ||
        !/^\*?[A-Z0-9]{10}$/i.test(rawInvNo) ||
        (!isVoid && amounts.includes(null))
      ) {
        skipped++;
        continue;
      }
      const [taxableAmt, zeroTaxAmt, exemptAmt, rawTaxAmt, totalAmt] = amounts.map((amount) => amount ?? 0);

      const buyerId = cleanCell(cols[3]);
      // 自然人：統編全為 0 或空白
      const isB2C = /^0*$/.test(buyerId);
      // B2C 應稅：依第 32 條，定價即含稅，不逐筆拆稅額，整期彙總後逆算
      const taxAmt = !isVoid && isB2C && taxableAmt > 0 ? 0 : rawTaxAmt;

      records.push({
        invNo: rawInvNo.replace('*', ''),
        isVoid,
        date: cleanCell(cols[1]),
        unit: cleanCell(cols[2]),
        buyerId,
        buyerName: cleanCell(cols[4]),
        taxableAmt, zeroTaxAmt, exemptAmt, taxAmt, totalAmt,
        isB2C, origTaxableAmt: taxableAmt,
      });
    }

    return { records, skipped };
  }

  /**
   * 計算統計（依施行細則 32-1 條整期逆算 B2C 稅額）
   * @param rows 全部資料（統計永遠基於全部有效發票）
   * @param generalRate 一般稅率（小數）
   */
  calcStats(rows: TradevanRecord[], generalRate: number): TradevanStats {
    const invValid = rows.filter(r => !r.isVoid);
    const invVoid  = rows.filter(r => r.isVoid);
    const invB2C   = invValid.filter(r => r.isB2C);
    const invB2B   = invValid.filter(r => !r.isB2C);

    // B2C 整期一次逆算（法定標準）
    const b2cGross    = invB2C.reduce((s, r) => s + r.origTaxableAmt, 0);
    const b2cSalesAgg = Math.round(b2cGross / (1 + generalRate));
    const b2cTaxAgg   = b2cGross - b2cSalesAgg;

    // B2B 直接加總
    const b2bSales = invB2B.reduce((s, r) => s + r.taxableAmt, 0);
    const b2bTax   = invB2B.reduce((s, r) => s + r.taxAmt, 0);

    const taxSalesTotal  = b2cSalesAgg + b2bSales;
    const taxAmountTotal = b2cTaxAgg + b2bTax;
    const taxGrossTotal  = taxSalesTotal + taxAmountTotal;

    const zeroSales = invValid.reduce((s, r) => s + r.zeroTaxAmt, 0);
    const exSales   = invValid.reduce((s, r) => s + r.exemptAmt, 0);
    const totalSales = taxSalesTotal + zeroSales + exSales;

    return {
      invTotal: rows.length, invValid: invValid.length,
      invVoid: invVoid.length, invB2C: invB2C.length, invB2B: invB2B.length,
      b2cGross, b2cSalesAgg, b2cTaxAgg, b2bSales, b2bTax,
      taxSalesTotal, taxAmountTotal, taxGrossTotal,
      zeroSales, exSales, totalSales, totalTax: taxAmountTotal,
    };
  }

  /**
   * 產生 CSV（含法定申報期總表彙總列）
   */
  buildCsv(rows: TradevanRecord[], generalRate: number): string {
    const header = [
      '狀態','發票號碼','發票日期','單位代碼','買受人統編','買受人名稱',
      '銷售額(B2B未稅/B2C含稅)','零稅銷售金額','免稅銷售金額','明細稅額','合計(參考)'
    ];
    const dataRows = rows.map(r => [
      r.isVoid ? '作廢' : '正常',
      r.invNo, r.date, r.unit, r.buyerId, r.buyerName,
      r.taxableAmt, r.zeroTaxAmt, r.exemptAmt,
      (r.isB2C && r.taxableAmt > 0) ? '0(內含)' : r.taxAmt,
      r.totalAmt,
    ]);

    const s = this.calcStats(rows, generalRate);
    const totalRow = [
      '','','','','','【法定申報期總表】',
      s.taxSalesTotal, s.zeroSales, s.exSales, s.totalTax,
      s.taxGrossTotal + s.zeroSales + s.exSales,
    ];

    return toCsv([header, ...dataRows, [], totalRow]);
  }

  exportCsv(rows: TradevanRecord[], generalRate: number): void {
    downloadCsv(this.buildCsv(rows, generalRate), `關貿發票解析_${localDateStamp()}.csv`);
  }
}
