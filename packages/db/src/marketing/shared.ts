export type PageResult<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};

export function pageOf<T>(
  all: T[],
  page: number,
  pageSize: number,
): PageResult<T> {
  const start = (page - 1) * pageSize;
  return {
    items: all.slice(start, start + pageSize),
    total: all.length,
    page,
    pageSize,
  };
}

export function matchesSearch(
  search: string | undefined,
  ...values: (string | null)[]
): boolean {
  const needle = search?.trim().toLowerCase();
  if (!needle) return true;
  return values.some((value) => value?.toLowerCase().includes(needle));
}
