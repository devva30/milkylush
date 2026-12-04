// Reading as little as possible. The free Firestore plan allows 50,000 reads a day,
// and the senders run all day: reading every customer on each run used the whole
// allowance by itself and took the panel down with it.

/** How far back the senders look for something new. Wide enough to survive a few days' outage. */
export const LOOKBACK_DAYS = 7;

export const recentSince = () => new Date(Date.now() - LOOKBACK_DAYS * 86_400_000);

/**
 * Every hub, for reading its own subcollections. A query across all hubs at once
 * would need an extra index in Firebase; one query per hub does not.
 */
export const hubRefs = (db) => db.collection('hubs').listDocuments();

/** The customer records for just these ids, as a map of id to data. */
export async function usersById(db, ids) {
  const wanted = [...new Set(ids.filter(Boolean))];
  const found = new Map();
  if (wanted.length === 0) return found;
  const snaps = await db.getAll(...wanted.map((id) => db.collection('users').doc(id)));
  snaps.forEach((snap) => { if (snap.exists) found.set(snap.id, snap.data()); });
  return found;
}

/** Whose subscription this is. Records carry customerUid; very old ones userId. */
export const customerIdOf = (sub) => sub.customerUid || sub.userId;
