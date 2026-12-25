/** 解碼文字檔：先嚴格試 UTF-8，失敗改用 Big5（台灣舊系統匯出檔常見）。 */
export function decodeText(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('big5').decode(buffer);
  }
}

export async function readTextFile(file: Blob): Promise<string> {
  return decodeText(await file.arrayBuffer());
}
