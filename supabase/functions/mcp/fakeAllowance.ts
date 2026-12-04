/**
 * The two tables the free-save limit reads (memqTools.ts, withFreeSaves), for the
 * fake clients in these tests: whether the account is Pro, and its saves so far.
 * A test that does not care gets a free account with nothing used.
 */
export type Allowance = { pro: boolean; saves: Array<{ user_id: string; feature: string; created_at: string }>; unreadable?: boolean };

export function allowance(start: Partial<Allowance> = {}): Allowance {
  return { pro: false, saves: [], ...start };
}

export function allowanceTable(table: string, state: Allowance) {
  const filters: Array<[string, unknown]> = [];
  let since = '';
  let counting = false;
  const q = {
    select(_columns = '', options?: { count?: string }) { counting = options?.count === 'exact'; return q; },
    eq(key: string, wanted: unknown) { filters.push([key, wanted]); return q; },
    gte(_key: string, value: string) { since = value; return q; },
    async insert(row: { user_id: string; feature: string }) {
      state.saves.push({ ...row, created_at: new Date().toISOString() });
      return { data: null, error: null };
    },
    maybeSingle() {
      return Promise.resolve({ data: table === 'profiles' ? { is_pro: state.pro } : null, error: null });
    },
    then(resolve: (value: { data: unknown; count?: number | null; error: unknown }) => void) {
      if (state.unreadable) return resolve({ data: null, count: null, error: { message: 'unreadable' } });
      const rows = state.saves.filter((row) => filters.every(([key, wanted]) => (row as Record<string, unknown>)[key] === wanted) && (!since || row.created_at >= since));
      resolve({ data: counting ? null : rows, count: rows.length, error: null });
    },
  };
  return q;
}
