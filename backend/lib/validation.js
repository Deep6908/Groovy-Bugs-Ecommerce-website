import { parsePhoneNumberFromString } from 'libphonenumber-js';
export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
export const fail = (message, status = 400) => { throw new HttpError(status, message); };
export function safeKeys(value) {
  if (!value || typeof value !== 'object') return;
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.') || ['__proto__', 'prototype', 'constructor'].includes(key)) fail('Unsupported field');
    safeKeys(value[key]);
  }
}
export function fields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Expected an object');
  safeKeys(value);
  if (Object.keys(value).some(key => !allowed.includes(key))) fail('Unsupported field');
  return value;
}
export function text(value, label, max = 200, required = true) {
  if (!required && (value === undefined || value === null || value === '')) return '';
  if (typeof value !== 'string' || !value.isWellFormed() || !value.trim() || value.trim().length > max || [...value].some(c => c.charCodeAt(0) < 32 && ![9, 10, 13].includes(c.charCodeAt(0)))) fail(`Invalid ${label}`);
  return value.trim().normalize('NFC');
}
export function integer(value, label, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(`Invalid ${label}`);
  return value;
}
export function phone(value) {
  const parsed = parsePhoneNumberFromString(text(value, 'phone', 30), 'IN');
  if (!parsed?.isValid()) fail('Enter a valid phone number including country code');
  return parsed.number;
}
export const objectId = value => {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) fail('Invalid resource ID');
  return value;
};
export const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const literalRegex = value => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
export function pageQuery(query, extra = []) {
  fields(query, ['page', 'limit', ...extra]);
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  integer(page, 'page', 1, 100000); integer(limit, 'limit', 1, 100);
  return { page, limit, skip: (page - 1) * limit };
}
