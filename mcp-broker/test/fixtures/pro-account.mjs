// The free-save limit (memqTools.ts, withFreeSaves) asks whether the account is
// Pro before each save. Tests about something else wrap their fake client in
// this, so their saves are never refused for running out.
export function proAccount(client) {
  return {
    ...client,
    from(table) {
      if (table === 'profiles') {
        const query = { select() { return query; }, eq() { return query; }, async maybeSingle() { return { data: { is_pro: true }, error: null }; } };
        return query;
      }
      return client.from(table);
    },
  };
}
