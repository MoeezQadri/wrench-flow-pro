/**
 * The API returns at most 1000 rows per request, so a plain "select all" silently
 * drops everything past that. This reads page after page until the list is complete.
 *
 * `buildQuery` must return a NEW query each call (query builders are mutable).
 */
export const FETCH_PAGE_SIZE = 1000;

export async function fetchAllRows<T = any>(
  buildQuery: () => any,
  pageSize: number = FETCH_PAGE_SIZE,
): Promise<{ data: T[] | null; error: any }> {
  const rows: T[] = [];
  const seen = new Set<string>();

  for (let from = 0; ; ) {
    // A stable order is required, otherwise pages can overlap or skip rows.
    const { data, error } = await buildQuery()
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) return { data: null, error };

    const page: any[] = Array.isArray(data) ? data : [];
    for (const row of page) {
      const id = row?.id;
      if (id != null) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      rows.push(row as T);
    }

    if (page.length < pageSize) break;
    from += page.length;
  }

  return { data: rows, error: null };
}
