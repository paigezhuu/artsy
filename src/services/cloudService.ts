import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { MediaEntry, UserProfile } from '../types';

export interface PublicProfileRecord extends UserProfile {
  uid: string;
  entryCount?: number;
  updatedAt?: number;
}

export const HANDLE_REGEX = /^[a-z0-9._-]{3,40}$/;

export function normalizeHandle(raw: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 40);
}

export function validateHandleFormat(raw: string): string | null {
  const clean = normalizeHandle(raw);
  if (clean.length < 3) return 'Username must be at least 3 characters.';
  if (clean.length > 40) return 'Username must be 40 characters or fewer.';
  if (!HANDLE_REGEX.test(clean)) {
    return 'Username can only contain letters, numbers, periods, underscores, and hyphens.';
  }
  return null;
}

function isSafeImageUrl(val?: string): boolean {
  if (!val) return false;
  return (
    val.startsWith('https://') ||
    val.startsWith('http://') ||
    val.startsWith('data:image/')
  );
}

function sanitizeProfileDoc(uid: string, profile: UserProfile, entryCount?: number) {
  const cleanName = (profile.name || 'Listener').trim().slice(0, 80);
  const cleanHandle = normalizeHandle(profile.handle || cleanName) || `user${uid.slice(0, 6)}`;

  const payload: Record<string, unknown> = {
    uid,
    name: cleanName,
    nameLower: cleanName.toLowerCase(),
    handle: cleanHandle,
    handleLower: cleanHandle.toLowerCase(),
    bio: (profile.bio || '').slice(0, 300),
    avatarColor: (profile.avatarColor || '#2B50A1').slice(0, 24),
    shelfIds: Array.isArray(profile.shelfIds) ? profile.shelfIds.slice(0, 50) : [],
    updatedAt: Date.now(),
  };

  if (isSafeImageUrl(profile.avatarUrl)) {
    payload.avatarUrl = profile.avatarUrl!.slice(0, 300000);
  } else {
    payload.avatarUrl = null;
  }

  if (typeof entryCount === 'number') {
    payload.entryCount = Math.max(0, Math.floor(entryCount));
  }

  return payload;
}

function sanitizeEntryDoc(entry: MediaEntry) {
  const payload: Record<string, unknown> = {
    id: entry.id,
    type: entry.type,
    title: (entry.title || 'Untitled').slice(0, 200),
    creator: (entry.creator || 'Unknown').slice(0, 200),
    year: typeof entry.year === 'number' ? entry.year : null,
    rating:
      typeof entry.rating === 'number'
        ? Math.max(0.5, Math.min(5, entry.rating))
        : null,
    favorite: Boolean(entry.favorite),
    addedAt: typeof entry.addedAt === 'number' ? entry.addedAt : Date.now(),
    coverSeed: typeof entry.coverSeed === 'number' ? entry.coverSeed : 17,
    notes: (entry.notes || '').slice(0, 5000),
  };

  if (isSafeImageUrl(entry.coverUrl)) {
    payload.coverUrl = entry.coverUrl!.slice(0, 300000);
  }
  if (entry.type === 'music' && Array.isArray(entry.tracks)) {
    payload.tracks = entry.tracks.slice(0, 200).map((t) => {
      const cleanTrack: Record<string, unknown> = {
        id: t.id,
        number: t.number,
        title: t.title,
        rating: typeof t.rating === 'number' ? t.rating : null,
        favorite: Boolean(t.favorite),
      };
      if (typeof t.durationSec === 'number') {
        cleanTrack.durationSec = t.durationSec;
      }
      return cleanTrack;
    });
  }
  if (typeof entry.deezerAlbumId === 'number') {
    payload.deezerAlbumId = entry.deezerAlbumId;
  }
  if (typeof entry.itunesCollectionId === 'number') {
    payload.itunesCollectionId = entry.itunesCollectionId;
  }
  if (entry.subtitleMeta) {
    payload.subtitleMeta = entry.subtitleMeta.slice(0, 160);
  }

  return payload;
}

function docToPublicProfile(uid: string, data: Record<string, any>): PublicProfileRecord {
  return {
    uid,
    name: typeof data.name === 'string' ? data.name : 'Listener',
    handle: typeof data.handle === 'string' ? data.handle : `user${uid.slice(0, 5)}`,
    bio: typeof data.bio === 'string' ? data.bio : '',
    avatarUrl: typeof data.avatarUrl === 'string' && data.avatarUrl ? data.avatarUrl : undefined,
    avatarColor: typeof data.avatarColor === 'string' ? data.avatarColor : '#2B50A1',
    shelfIds: Array.isArray(data.shelfIds) ? data.shelfIds : [],
    entryCount: typeof data.entryCount === 'number' ? data.entryCount : undefined,
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
  };
}

function docToEntry(id: string, data: Record<string, any>): MediaEntry {
  return {
    id,
    type: data.type,
    title: data.title || 'Untitled',
    creator: data.creator || 'Unknown',
    year: typeof data.year === 'number' ? data.year : null,
    rating: typeof data.rating === 'number' ? data.rating : null,
    favorite: Boolean(data.favorite),
    addedAt: typeof data.addedAt === 'number' ? data.addedAt : Date.now(),
    coverUrl: typeof data.coverUrl === 'string' && data.coverUrl ? data.coverUrl : undefined,
    coverSeed: typeof data.coverSeed === 'number' ? data.coverSeed : 17,
    notes: typeof data.notes === 'string' ? data.notes : '',
    tracks: Array.isArray(data.tracks) ? data.tracks : undefined,
    deezerAlbumId: typeof data.deezerAlbumId === 'number' ? data.deezerAlbumId : undefined,
    itunesCollectionId:
      typeof data.itunesCollectionId === 'number' ? data.itunesCollectionId : undefined,
    subtitleMeta: typeof data.subtitleMeta === 'string' ? data.subtitleMeta : undefined,
  };
}

// ============================================================================
// UNIQUE USERNAME RESERVATION & PROFILE OPERATIONS
// ============================================================================

/**
 * Checks whether a username is available (or already owned by `currentUid`).
 * Also checks legacy profiles in `users` in case a pre-reservation profile holds it.
 */
export async function isHandleAvailable(
  rawHandle: string,
  currentUid?: string | null
): Promise<boolean> {
  const clean = normalizeHandle(rawHandle);
  if (validateHandleFormat(clean)) return false;

  const usernameSnap = await getDoc(doc(db, 'usernames', clean));
  if (usernameSnap.exists()) {
    const ownerUid = usernameSnap.data()?.uid;
    return Boolean(currentUid && ownerUid === currentUid);
  }

  // Also guard against any legacy user doc that hasn't migrated to `usernames/{handle}` yet
  const legacySnap = await getDocs(
    query(collection(db, 'users'), where('handleLower', '==', clean), limit(1))
  );
  if (!legacySnap.empty) {
    const ownerUid = legacySnap.docs[0].id;
    return Boolean(currentUid && ownerUid === currentUid);
  }

  return true;
}

/**
 * Finds an available unique handle starting from a preferred base (used for Google Sign-In
 * new accounts so they never collide with an existing username).
 */
export async function pickAvailableHandle(
  preferred: string,
  uid: string
): Promise<string> {
  let base = normalizeHandle(preferred);
  if (base.length < 3) {
    base = `user${uid.slice(0, 6).toLowerCase()}`;
  }
  base = base.slice(0, 32);

  if (await isHandleAvailable(base, uid)) return base;

  for (let i = 2; i <= 25; i++) {
    const candidate = `${base}${i}`;
    if (await isHandleAvailable(candidate, uid)) return candidate;
  }

  return `${base.slice(0, 24)}_${uid.slice(0, 6).toLowerCase()}`;
}

/**
 * Ensures an existing signed-in user's handle is registered in `usernames/{handle}`.
 */
export async function ensureUsernameReserved(uid: string, handle: string): Promise<void> {
  const clean = normalizeHandle(handle);
  if (validateHandleFormat(clean)) return;
  const ref = doc(db, 'usernames', clean);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    try {
      await setDoc(ref, { uid, updatedAt: Date.now() });
    } catch {
      // ignore if raced
    }
  }
}

/**
 * Atomically claims/updates a user's unique handle and saves their profile document.
 * Throws an Error with message `'HANDLE_TAKEN'` if another user already owns the handle.
 */
export async function saveCloudProfileWithUniqueHandle(
  uid: string,
  profile: UserProfile,
  entryCount?: number,
  previousHandle?: string
): Promise<UserProfile> {
  const cleanHandle = normalizeHandle(profile.handle);
  const formatErr = validateHandleFormat(cleanHandle);
  if (formatErr) {
    throw new Error(formatErr);
  }

  const prevClean = previousHandle ? normalizeHandle(previousHandle) : undefined;
  const userRef = doc(db, 'users', uid);
  const newHandleRef = doc(db, 'usernames', cleanHandle);
  const oldHandleRef =
    prevClean && prevClean !== cleanHandle ? doc(db, 'usernames', prevClean) : null;

  // Guard against legacy profile collision outside the transaction first
  if (cleanHandle !== prevClean) {
    const legacySnap = await getDocs(
      query(collection(db, 'users'), where('handleLower', '==', cleanHandle), limit(1))
    );
    if (!legacySnap.empty && legacySnap.docs[0].id !== uid) {
      throw new Error('HANDLE_TAKEN');
    }
  }

  const updatedProfile: UserProfile = {
    ...profile,
    handle: cleanHandle,
  };

  await runTransaction(db, async (tx) => {
    const handleSnap = await tx.get(newHandleRef);
    if (handleSnap.exists() && handleSnap.data()?.uid !== uid) {
      throw new Error('HANDLE_TAKEN');
    }

    let canDeleteOld = false;
    if (oldHandleRef) {
      const oldSnap = await tx.get(oldHandleRef);
      if (oldSnap.exists() && oldSnap.data()?.uid === uid) {
        canDeleteOld = true;
      }
    }

    if (!handleSnap.exists()) {
      tx.set(newHandleRef, { uid, updatedAt: Date.now() });
    }
    if (canDeleteOld && oldHandleRef) {
      tx.delete(oldHandleRef);
    }

    tx.set(userRef, sanitizeProfileDoc(uid, updatedProfile, entryCount), { merge: true });
  });

  return updatedProfile;
}

export async function saveCloudProfile(
  uid: string,
  profile: UserProfile,
  entryCount?: number
): Promise<void> {
  const ref = doc(db, 'users', uid);
  await setDoc(ref, sanitizeProfileDoc(uid, profile, entryCount), { merge: true });
}

export async function getCloudProfile(uid: string): Promise<PublicProfileRecord | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  return docToPublicProfile(snap.id, snap.data());
}

/**
 * Deletes ALL cloud data for a user (entries subcollection, profile doc, and username reservation).
 * Call right before `deleteUser(auth.currentUser)`.
 */
export async function deleteAllCloudUserData(uid: string, handle?: string): Promise<void> {
  // 1. Delete all entry docs in batches
  const entriesSnap = await getDocs(collection(db, 'users', uid, 'entries'));
  let batch = writeBatch(db);
  let opCount = 0;

  for (const entryDoc of entriesSnap.docs) {
    batch.delete(entryDoc.ref);
    opCount++;
    if (opCount >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  }

  // 2. Delete user profile document
  const profileSnap = await getDoc(doc(db, 'users', uid));
  const resolvedHandle =
    normalizeHandle(handle || profileSnap.data()?.handleLower || profileSnap.data()?.handle || '');

  if (profileSnap.exists()) {
    batch.delete(doc(db, 'users', uid));
    opCount++;
  }

  // 3. Release unique username reservation if owned by this user
  if (resolvedHandle && !validateHandleFormat(resolvedHandle)) {
    const unameRef = doc(db, 'usernames', resolvedHandle);
    const unameSnap = await getDoc(unameRef);
    if (unameSnap.exists() && unameSnap.data()?.uid === uid) {
      batch.delete(unameRef);
      opCount++;
    }
  }

  if (opCount > 0) {
    await batch.commit();
  }
}

// ============================================================================
// ENTRY CRUD & REALTIME SUBSCRIPTIONS
// ============================================================================

export async function saveCloudEntry(uid: string, entry: MediaEntry): Promise<void> {
  const ref = doc(db, 'users', uid, 'entries', entry.id);
  await setDoc(ref, sanitizeEntryDoc(entry));
}

export async function deleteCloudEntry(uid: string, entryId: string): Promise<void> {
  const ref = doc(db, 'users', uid, 'entries', entryId);
  await deleteDoc(ref);
}

export async function replaceCloudEntries(
  uid: string,
  nextEntries: MediaEntry[]
): Promise<void> {
  const colRef = collection(db, 'users', uid, 'entries');
  const existing = await getDocs(colRef);
  const nextIds = new Set(nextEntries.map((e) => e.id));

  let batch = writeBatch(db);
  let opCount = 0;

  const flushIfNeeded = async () => {
    if (opCount >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  };

  for (const existingDoc of existing.docs) {
    if (!nextIds.has(existingDoc.id)) {
      batch.delete(existingDoc.ref);
      opCount++;
      await flushIfNeeded();
    }
  }

  for (const entry of nextEntries) {
    batch.set(doc(db, 'users', uid, 'entries', entry.id), sanitizeEntryDoc(entry));
    opCount++;
    await flushIfNeeded();
  }

  if (opCount > 0) {
    await batch.commit();
  }
}

export function subscribeToCloudProfile(
  uid: string,
  onUpdate: (profile: PublicProfileRecord | null) => void,
  onError?: (err: Error) => void
): () => void {
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
      } else {
        onUpdate(docToPublicProfile(snap.id, snap.data()));
      }
    },
    (err) => onError?.(err)
  );
}

export function subscribeToCloudEntries(
  uid: string,
  onUpdate: (entries: MediaEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'users', uid, 'entries'), orderBy('addedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => docToEntry(d.id, d.data()));
      onUpdate(items);
    },
    (err) => onError?.(err)
  );
}

// ============================================================================
// PUBLIC PROFILE DISCOVERY & VIEWING
// ============================================================================

export async function searchPublicProfiles(searchText: string): Promise<PublicProfileRecord[]> {
  const clean = searchText.trim().toLowerCase().replace(/^@+/, '');
  const usersCol = collection(db, 'users');

  if (!clean) {
    const recentQ = query(usersCol, orderBy('updatedAt', 'desc'), limit(20));
    const snap = await getDocs(recentQ);
    return snap.docs.map((d) => docToPublicProfile(d.id, d.data()));
  }

  const end = `${clean}\uf8ff`;
  const [byHandle, byName] = await Promise.all([
    getDocs(
      query(
        usersCol,
        where('handleLower', '>=', clean),
        where('handleLower', '<=', end),
        limit(12)
      )
    ),
    getDocs(
      query(
        usersCol,
        where('nameLower', '>=', clean),
        where('nameLower', '<=', end),
        limit(12)
      )
    ),
  ]);

  const map = new Map<string, PublicProfileRecord>();
  for (const d of byHandle.docs) {
    map.set(d.id, docToPublicProfile(d.id, d.data()));
  }
  for (const d of byName.docs) {
    if (!map.has(d.id)) {
      map.set(d.id, docToPublicProfile(d.id, d.data()));
    }
  }
  return Array.from(map.values());
}

export async function fetchPublicProfileByHandle(
  handle: string
): Promise<PublicProfileRecord | null> {
  const clean = normalizeHandle(handle);
  if (!clean) return null;
  const snap = await getDocs(
    query(collection(db, 'users'), where('handleLower', '==', clean), limit(1))
  );
  if (snap.empty) return null;
  const first = snap.docs[0];
  return docToPublicProfile(first.id, first.data());
}

export async function fetchPublicEntries(uid: string): Promise<MediaEntry[]> {
  const snap = await getDocs(
    query(collection(db, 'users', uid, 'entries'), orderBy('addedAt', 'desc'))
  );
  return snap.docs.map((d) => docToEntry(d.id, d.data()));
}
