/** Run durable denial first. A failed cleanup is safe to retry. */
export async function revokeConnection(
  grant: string,
  owner: string,
  providerRevoke: (grant: string, owner: string) => Promise<void>,
  coordinateRevoke?: (grant: string, owner: string) => Promise<boolean>,
): Promise<boolean> {
  if (coordinateRevoke && !await coordinateRevoke(grant, owner)) return false;
  await providerRevoke(grant, owner);
  return true;
}

/** Durable denial is authoritative; index cleanup may be retried by listing. */
export async function revokeCoordinated(
  grant: string,
  owner: string,
  deny: (grant: string, owner: string) => Promise<boolean>,
  markIndex?: (grant: string, owner: string) => Promise<boolean>,
): Promise<boolean> {
  if (!await deny(grant, owner)) return false;
  if (markIndex) {
    try { await markIndex(grant, owner); } catch { /* A later listing will reconcile the index. */ }
  }
  return true;
}
