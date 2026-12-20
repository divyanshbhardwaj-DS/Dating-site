export interface PaginationInput {
  page: number;
  limit: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
  totalPages: number;
}

function positiveInt(value: unknown, fallback: number, max: number): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

export function parsePagination(
  query: unknown,
  defaults: { page?: number; limit?: number; maxLimit?: number } = {}
): PaginationInput {
  const source = (query && typeof query === 'object' ? query : {}) as Record<string, unknown>;
  const fallbackPage = defaults.page ?? 1;
  const fallbackLimit = defaults.limit ?? 20;
  const maxLimit = defaults.maxLimit ?? 100;
  return {
    page: positiveInt(source.page, fallbackPage, 100000),
    limit: positiveInt(source.limit, fallbackLimit, maxLimit),
  };
}

export function buildPagination(total: number, input: PaginationInput): PaginationMeta {
  const totalPages = Math.ceil(total / input.limit);
  return {
    page: input.page,
    limit: input.limit,
    total,
    hasMore: input.page * input.limit < total,
    totalPages,
  };
}
