/** localStorage 鍵的單一來源；值不可更動，否則既有使用者資料會讀不到。 */
export const STORAGE_KEYS = {
  note: 'kc_smart_notepad_content',
  scanRecords: 'barcode-scanner-records',
  endpoints: 'connection-checker-endpoints',
  toolPreferences: 'tool-preferences',
} as const;
