/** 以使用者當地日期產生 YYYY-MM-DD（toISOString 是 UTC，台灣早上 8 點前會變成前一天）。 */
export function localDateStamp(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  // 部分瀏覽器在 click 後才開始讀取 blob，延後釋放避免下載到空檔。
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** 加上 BOM，Excel 直接開啟才不會亂碼。 */
export function downloadCsv(csv: string, filename: string): void {
  downloadBlob(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }), filename);
}
