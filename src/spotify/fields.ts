/** Helpers for reading answers whose contents cannot be trusted. */
type Fields = Record<string, unknown>;

export const asFields = (value: unknown): Fields =>
  typeof value === "object" && value !== null ? (value as Fields) : {};
export const asList = (value: unknown): Fields[] =>
  Array.isArray(value) ? value.map(asFields) : [];
export const asText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null;
