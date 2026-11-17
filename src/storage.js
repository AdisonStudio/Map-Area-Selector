import { validateInput } from './geo.js';
export const STORAGE_KEY = 'rectangleV1';
export function decodeSaved(record) {
  if (record == null) return null;
  if (record.version !== 1) throw new Error('已儲存資料版本不支援，請重新產生矩形。');
  return validateInput(record.input);
}
export function encodeSaved(input) {
  return { version: 1, input: validateInput(input), updatedAt: new Date().toISOString() };
}
