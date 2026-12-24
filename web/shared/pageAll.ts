/**
 * APP-06 (full fix 2026-12-23): every row of a table read. The API answers at most about 1,000 rows a call, so one plain
 * select of a long history was cut without a word. `make(from, to, first)` builds the same query for a range; its order must
 * end with a unique column (e.g. `.order('id')`); on the first page it should ask `{ count: 'exact' }`. A failed page, or a
 * total that is not the count, fails the whole read (the caller keeps what it had), never a short list.
 */
export type Page<T> = { data: T[] | null; error: { message: string } | null; count?: number | null };

export async function pageAll<T>(make: (from: number, to: number, first: boolean) => PromiseLike<Page<T>>, page = 1000): Promise<{ data: T[]; error: { message: string } | null }> {
  const out: T[] = [];
  let total: number | null = null;
  for (let from = 0; from < 1_000_000; from += page) {
    const { data, error, count } = await make(from, from + page - 1, from === 0);
    if (error) return { data: [], error };
    if (from === 0) total = typeof count === 'number' ? count : null;
    const rows = data || [];
    out.push(...rows);
    if (rows.length < page || (total !== null && out.length >= total)) break;
  }
  if (total !== null && out.length !== total) return { data: [], error: { message: `Read ${out.length} of ${total} rows; try again.` } };
  return { data: out, error: null };
}
