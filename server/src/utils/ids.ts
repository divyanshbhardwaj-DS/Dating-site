const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

/** Strict Mongo ObjectId string check (avoids Mongoose's loose 12-char acceptance). */
export function isObjectIdString(value: unknown): value is string {
  return typeof value === 'string' && OBJECT_ID_PATTERN.test(value.trim());
}
