import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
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

export type FriendshipStatus = 'pending' | 'accepted';

export interface FriendshipRecord {
  id: string;
  users: [string, string];
  requesterUid: string;
  recipientUid: string;
  status: FriendshipStatus;
  createdAt: number;
  updatedAt: number;
}

export interface RecommendationPayload {
  mediaType: MediaEntry['type'];
  isSong: boolean;
  title: string;
  creator: string;
  albumTitle?: string | null;
  year: number | null;
  coverUrl?: string | null;
  coverSeed: number;
  deezerAlbumId?: number | null;
  itunesCollectionId?: number | null;
}

export interface RecommendationRecord extends RecommendationPayload {
  id: string;
  fromUid: string;
  toUid: string;
  note: string;
  read: boolean;
  createdAt: number;
}

export type FeedPostKind = 'post' | 'rec_request';
export type FeedMediaFocus = 'any' | MediaEntry['type'];

export interface AttachedPostMedia {
  type: MediaEntry['type'];
  isSong?: boolean;
  title: string;
  creator: string;
  albumTitle?: string | null;
  year: number | null;
  rating: number | null;
  coverUrl?: string | null;
  coverSeed: number;
  deezerAlbumId?: number | null;
  itunesCollectionId?: number | null;
}

export interface FeedPostRecord {
  id: string;
  authorUid: string;
  kind: FeedPostKind;
  mediaFocus: FeedMediaFocus;
  text: string;
  attachedMedia: AttachedPostMedia | null;
  linkedMedia: AttachedPostMedia[];
  likedBy: string[];
  commentCount: number;
  createdAt: number;
}

export interface PostCommentRecord {
  id: string;
  postId: string;
  authorUid: string;
  text: string;
  createdAt: number;
}

export interface ActivityNotificationRecord {
  id: string;
  toUid: string;
  fromUid: string;
  type: 'like' | 'comment';
  postId: string;
  postExcerpt: string;
  commentText?: string | null;
  read: boolean;
  createdAt: number;
}

export function makeFriendshipPairId(uidA: string, uidB: string): {
  pairId: string;
  users: [string, string];
} {
  const sorted: [string, string] = uidA < uidB ? [uidA, uidB] : [uidB, uidA];
  return { pairId: `${sorted[0]}_${sorted[1]}`, users: sorted };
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

  // 4. Delete all friendship / friend request documents involving this user
  const friendshipsSnap = await getDocs(
    query(collection(db, 'friendships'), where('users', 'array-contains', uid))
  );
  for (const fDoc of friendshipsSnap.docs) {
    batch.delete(fDoc.ref);
    opCount++;
    if (opCount >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  }

  // 5. Delete all sent and received recommendations involving this user
  const [sentRecs, recvRecs] = await Promise.all([
    getDocs(query(collection(db, 'recommendations'), where('fromUid', '==', uid))),
    getDocs(query(collection(db, 'recommendations'), where('toUid', '==', uid))),
  ]);
  const seenRecIds = new Set<string>();
  for (const rDoc of [...sentRecs.docs, ...recvRecs.docs]) {
    if (seenRecIds.has(rDoc.id)) continue;
    seenRecIds.add(rDoc.id);
    batch.delete(rDoc.ref);
    opCount++;
    if (opCount >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  }

  // 6. Delete user's community feed posts and activity notifications
  const [myPosts, sentNotifs, recvNotifs] = await Promise.all([
    getDocs(query(collection(db, 'posts'), where('authorUid', '==', uid))),
    getDocs(query(collection(db, 'notifications'), where('fromUid', '==', uid))),
    getDocs(query(collection(db, 'notifications'), where('toUid', '==', uid))),
  ]);
  for (const pDoc of myPosts.docs) {
    const commentsSnap = await getDocs(collection(db, 'posts', pDoc.id, 'comments'));
    for (const cDoc of commentsSnap.docs) {
      batch.delete(cDoc.ref);
      opCount++;
      if (opCount >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
    }
    batch.delete(pDoc.ref);
    opCount++;
    if (opCount >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  }
  const seenNotifIds = new Set<string>();
  for (const nDoc of [...sentNotifs.docs, ...recvNotifs.docs]) {
    if (seenNotifIds.has(nDoc.id)) continue;
    seenNotifIds.add(nDoc.id);
    batch.delete(nDoc.ref);
    opCount++;
    if (opCount >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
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

// ============================================================================
// FRIEND REQUESTS & MUTUAL FRIENDSHIPS
// ============================================================================

function docToFriendship(id: string, data: Record<string, any>): FriendshipRecord {
  return {
    id,
    users: [String(data.users?.[0] || ''), String(data.users?.[1] || '')],
    requesterUid: String(data.requesterUid || ''),
    recipientUid: String(data.recipientUid || ''),
    status: data.status === 'accepted' ? 'accepted' : 'pending',
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
  };
}

export function subscribeToMyFriendships(
  uid: string,
  onUpdate: (records: FriendshipRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'friendships'), where('users', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => docToFriendship(d.id, d.data()))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      onUpdate(list);
    },
    (err) => onError?.(err)
  );
}

export async function sendFriendRequest(
  myUid: string,
  targetUid: string
): Promise<void> {
  if (!myUid || !targetUid || myUid === targetUid) return;
  const { pairId, users } = makeFriendshipPairId(myUid, targetUid);
  const ref = doc(db, 'friendships', pairId);
  const now = Date.now();

  await runTransaction(db, async (tx) => {
    const existing = await tx.get(ref);
    if (existing.exists()) {
      const data = existing.data();
      // If the other person ALREADY sent us a pending request, accept it immediately!
      if (data.status === 'pending' && data.recipientUid === myUid) {
        tx.update(ref, { status: 'accepted', updatedAt: now });
      }
      return;
    }

    tx.set(ref, {
      users,
      requesterUid: myUid,
      recipientUid: targetUid,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
  });
}

export async function acceptFriendRequest(
  myUid: string,
  requesterUid: string
): Promise<void> {
  const { pairId } = makeFriendshipPairId(myUid, requesterUid);
  const ref = doc(db, 'friendships', pairId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const data = snap.data();
  if (data.status === 'pending' && data.recipientUid === myUid) {
    await setDoc(ref, { ...data, status: 'accepted', updatedAt: Date.now() });
  }
}

export async function removeFriendshipOrRequest(
  myUid: string,
  otherUid: string
): Promise<void> {
  const { pairId } = makeFriendshipPairId(myUid, otherUid);
  await deleteDoc(doc(db, 'friendships', pairId));
}

export async function fetchProfilesByUids(
  uids: string[]
): Promise<Map<string, PublicProfileRecord>> {
  const unique = Array.from(new Set(uids.filter(Boolean)));
  const map = new Map<string, PublicProfileRecord>();
  await Promise.all(
    unique.map(async (uid) => {
      try {
        const prof = await getCloudProfile(uid);
        if (prof) map.set(uid, prof);
      } catch {
        // ignore missing profile
      }
    })
  );
  return map;
}

export async function fetchPublicFriendsForUser(
  uid: string
): Promise<PublicProfileRecord[]> {
  const snap = await getDocs(
    query(
      collection(db, 'friendships'),
      where('users', 'array-contains', uid),
      where('status', '==', 'accepted')
    )
  );
  const otherUids = snap.docs
    .map((d) => {
      const users: string[] = d.data()?.users || [];
      return users.find((u) => u !== uid) || '';
    })
    .filter(Boolean);
  const profMap = await fetchProfilesByUids(otherUids);
  return otherUids
    .map((id) => profMap.get(id))
    .filter((p): p is PublicProfileRecord => Boolean(p));
}

// ============================================================================
// MEDIA RECOMMENDATIONS BETWEEN FRIENDS
// ============================================================================

function docToRecommendation(id: string, data: Record<string, any>): RecommendationRecord {
  return {
    id,
    fromUid: String(data.fromUid || ''),
    toUid: String(data.toUid || ''),
    mediaType: data.mediaType,
    isSong: Boolean(data.isSong),
    title: String(data.title || 'Untitled'),
    creator: String(data.creator || 'Unknown'),
    albumTitle: typeof data.albumTitle === 'string' && data.albumTitle ? data.albumTitle : null,
    year: typeof data.year === 'number' ? data.year : null,
    coverUrl: typeof data.coverUrl === 'string' && data.coverUrl ? data.coverUrl : null,
    coverSeed: typeof data.coverSeed === 'number' ? data.coverSeed : 17,
    deezerAlbumId: typeof data.deezerAlbumId === 'number' ? data.deezerAlbumId : null,
    itunesCollectionId:
      typeof data.itunesCollectionId === 'number' ? data.itunesCollectionId : null,
    note: typeof data.note === 'string' ? data.note : '',
    read: Boolean(data.read),
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
  };
}

export function subscribeToIncomingRecommendations(
  uid: string,
  onUpdate: (recs: RecommendationRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'recommendations'), where('toUid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => docToRecommendation(d.id, d.data()))
        .sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(list);
    },
    (err) => onError?.(err)
  );
}

export async function sendRecommendation(
  fromUid: string,
  toUid: string,
  item: RecommendationPayload,
  note: string
): Promise<void> {
  const recId = `rec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const payload: Record<string, unknown> = {
    id: recId,
    fromUid,
    toUid,
    mediaType: item.mediaType,
    isSong: Boolean(item.isSong),
    title: (item.title || 'Untitled').slice(0, 200),
    creator: (item.creator || 'Unknown').slice(0, 200),
    year: typeof item.year === 'number' ? item.year : null,
    coverSeed: typeof item.coverSeed === 'number' ? item.coverSeed : 17,
    note: (note || '').trim().slice(0, 1000),
    read: false,
    createdAt: Date.now(),
  };

  if (item.albumTitle) {
    payload.albumTitle = item.albumTitle.slice(0, 200);
  }
  if (isSafeImageUrl(item.coverUrl || undefined)) {
    payload.coverUrl = item.coverUrl!.slice(0, 300000);
  }
  if (typeof item.deezerAlbumId === 'number') {
    payload.deezerAlbumId = item.deezerAlbumId;
  }
  if (typeof item.itunesCollectionId === 'number') {
    payload.itunesCollectionId = item.itunesCollectionId;
  }

  await setDoc(doc(db, 'recommendations', recId), payload);
}

export async function markRecommendationsRead(recIds: string[]): Promise<void> {
  if (recIds.length === 0) return;
  const batch = writeBatch(db);
  for (const id of recIds) {
    batch.update(doc(db, 'recommendations', id), { read: true });
  }
  await batch.commit();
}

export async function deleteRecommendation(recId: string): Promise<void> {
  await deleteDoc(doc(db, 'recommendations', recId));
}

// ============================================================================
// COMMUNITY FEED POSTS, LIKES, COMMENTS & ACTIVITY NOTIFICATIONS
// ============================================================================

function parseAttachedMedia(raw: any): AttachedPostMedia | null {
  if (!raw || typeof raw !== 'object') return null;
  if (!['book', 'music', 'movie', 'tv'].includes(raw.type)) return null;
  return {
    type: raw.type,
    isSong: Boolean(raw.isSong),
    title: String(raw.title || ''),
    creator: String(raw.creator || ''),
    albumTitle:
      typeof raw.albumTitle === 'string' && raw.albumTitle ? raw.albumTitle : null,
    year: typeof raw.year === 'number' ? raw.year : null,
    rating: typeof raw.rating === 'number' ? raw.rating : null,
    coverUrl:
      typeof raw.coverUrl === 'string' && raw.coverUrl ? raw.coverUrl : null,
    coverSeed: typeof raw.coverSeed === 'number' ? raw.coverSeed : 17,
    deezerAlbumId:
      typeof raw.deezerAlbumId === 'number' ? raw.deezerAlbumId : null,
    itunesCollectionId:
      typeof raw.itunesCollectionId === 'number' ? raw.itunesCollectionId : null,
  };
}

function sanitizeAttachedMedia(item: AttachedPostMedia): Record<string, unknown> {
  const clean: Record<string, unknown> = {
    type: item.type,
    title: (item.title || 'Untitled').slice(0, 200),
    creator: (item.creator || 'Unknown').slice(0, 200),
    year: typeof item.year === 'number' ? item.year : null,
    rating: typeof item.rating === 'number' ? item.rating : null,
    coverSeed: typeof item.coverSeed === 'number' ? item.coverSeed : 17,
  };
  if (item.isSong) {
    clean.isSong = true;
  }
  if (item.albumTitle) {
    clean.albumTitle = item.albumTitle.slice(0, 200);
  }
  if (isSafeImageUrl(item.coverUrl || undefined)) {
    clean.coverUrl = item.coverUrl!.slice(0, 300000);
  }
  if (typeof item.deezerAlbumId === 'number' && item.deezerAlbumId >= 0) {
    clean.deezerAlbumId = item.deezerAlbumId;
  }
  if (typeof item.itunesCollectionId === 'number' && item.itunesCollectionId >= 0) {
    clean.itunesCollectionId = item.itunesCollectionId;
  }
  return clean;
}

function docToFeedPost(id: string, data: Record<string, any>): FeedPostRecord {
  const parsedList: AttachedPostMedia[] = Array.isArray(data.linkedMedia)
    ? data.linkedMedia
        .map(parseAttachedMedia)
        .filter((x): x is AttachedPostMedia => Boolean(x))
    : [];

  const singleAttached = parseAttachedMedia(data.attachedMedia);
  const linkedMedia =
    parsedList.length > 0
      ? parsedList
      : singleAttached
        ? [singleAttached]
        : [];

  return {
    id,
    authorUid: String(data.authorUid || ''),
    kind: data.kind === 'rec_request' ? 'rec_request' : 'post',
    mediaFocus: data.mediaFocus || 'any',
    text: String(data.text || ''),
    attachedMedia: linkedMedia[0] ?? null,
    linkedMedia,
    likedBy: Array.isArray(data.likedBy) ? data.likedBy.map(String) : [],
    commentCount: typeof data.commentCount === 'number' ? data.commentCount : 0,
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
  };
}

function docToComment(id: string, data: Record<string, any>): PostCommentRecord {
  return {
    id,
    postId: String(data.postId || ''),
    authorUid: String(data.authorUid || ''),
    text: String(data.text || ''),
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
  };
}

function docToActivityNotification(
  id: string,
  data: Record<string, any>
): ActivityNotificationRecord {
  return {
    id,
    toUid: String(data.toUid || ''),
    fromUid: String(data.fromUid || ''),
    type: data.type === 'comment' ? 'comment' : 'like',
    postId: String(data.postId || ''),
    postExcerpt: String(data.postExcerpt || ''),
    commentText:
      typeof data.commentText === 'string' && data.commentText ? data.commentText : null,
    read: Boolean(data.read),
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
  };
}

export function subscribeToFeedPosts(
  onUpdate: (posts: FeedPostRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(snap.docs.map((d) => docToFeedPost(d.id, d.data())));
    },
    (err) => onError?.(err)
  );
}

export async function createFeedPost(opts: {
  authorUid: string;
  kind: FeedPostKind;
  mediaFocus: FeedMediaFocus;
  text: string;
  attachedMedia?: AttachedPostMedia | null;
  linkedMedia?: AttachedPostMedia[];
}): Promise<string> {
  const postId = `post-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const payload: Record<string, unknown> = {
    id: postId,
    authorUid: opts.authorUid,
    kind: opts.kind,
    mediaFocus: opts.mediaFocus,
    text: opts.text.trim().slice(0, 1500),
    likedBy: [],
    commentCount: 0,
    createdAt: Date.now(),
  };

  const mediaList = (
    opts.linkedMedia && opts.linkedMedia.length > 0
      ? opts.linkedMedia
      : opts.attachedMedia
        ? [opts.attachedMedia]
        : []
  ).slice(0, 4);

  if (mediaList.length > 0) {
    const cleanList = mediaList.map(sanitizeAttachedMedia);
    payload.linkedMedia = cleanList;
    payload.attachedMedia = cleanList[0];
  }

  await setDoc(doc(db, 'posts', postId), payload);
  return postId;
}

export async function deleteFeedPost(postId: string): Promise<void> {
  const commentsSnap = await getDocs(collection(db, 'posts', postId, 'comments'));
  const batch = writeBatch(db);
  for (const c of commentsSnap.docs) {
    batch.delete(c.ref);
  }
  batch.delete(doc(db, 'posts', postId));
  await batch.commit();
}

export async function togglePostLike(
  post: FeedPostRecord,
  myUid: string
): Promise<void> {
  const postRef = doc(db, 'posts', post.id);
  const alreadyLiked = post.likedBy.includes(myUid);

  if (alreadyLiked) {
    await updateDoc(postRef, { likedBy: arrayRemove(myUid) });
    if (post.authorUid && post.authorUid !== myUid) {
      deleteDoc(doc(db, 'notifications', `like-${post.id}-${myUid}`)).catch(() => {});
    }
  } else {
    await updateDoc(postRef, { likedBy: arrayUnion(myUid) });
    // Notify the post author (if liking someone else's post)
    if (post.authorUid && post.authorUid !== myUid) {
      const notifId = `like-${post.id}-${myUid}`;
      setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        toUid: post.authorUid,
        fromUid: myUid,
        type: 'like',
        postId: post.id,
        postExcerpt: post.text.slice(0, 140),
        read: false,
        createdAt: Date.now(),
      }).catch(console.error);
    }
  }
}

export function subscribeToPostComments(
  postId: string,
  onUpdate: (comments: PostCommentRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, 'posts', postId, 'comments'),
    orderBy('createdAt', 'asc')
  );
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(snap.docs.map((d) => docToComment(d.id, d.data())));
    },
    (err) => onError?.(err)
  );
}

export async function addPostComment(
  post: FeedPostRecord,
  authorUid: string,
  text: string
): Promise<void> {
  const cleanText = text.trim().slice(0, 1000);
  if (!cleanText) return;

  const commentId = `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const now = Date.now();

  await setDoc(doc(db, 'posts', post.id, 'comments', commentId), {
    id: commentId,
    postId: post.id,
    authorUid,
    text: cleanText,
    createdAt: now,
  });

  await updateDoc(doc(db, 'posts', post.id), {
    commentCount: increment(1),
  }).catch(console.error);

  if (post.authorUid && post.authorUid !== authorUid) {
    const notifId = `cmt-${commentId}`;
    setDoc(doc(db, 'notifications', notifId), {
      id: notifId,
      toUid: post.authorUid,
      fromUid: authorUid,
      type: 'comment',
      postId: post.id,
      postExcerpt: post.text.slice(0, 140),
      commentText: cleanText.slice(0, 300),
      read: false,
      createdAt: now,
    }).catch(console.error);
  }
}

export async function deletePostComment(
  postId: string,
  commentId: string
): Promise<void> {
  await deleteDoc(doc(db, 'posts', postId, 'comments', commentId));
  await updateDoc(doc(db, 'posts', postId), {
    commentCount: increment(-1),
  }).catch(() => {});
}

export function subscribeToActivityNotifications(
  uid: string,
  onUpdate: (items: ActivityNotificationRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'notifications'), where('toUid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => docToActivityNotification(d.id, d.data()))
        .sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(list);
    },
    (err) => onError?.(err)
  );
}

export async function markActivityNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const batch = writeBatch(db);
  for (const id of ids) {
    batch.update(doc(db, 'notifications', id), { read: true });
  }
  await batch.commit();
}

export async function deleteActivityNotification(id: string): Promise<void> {
  await deleteDoc(doc(db, 'notifications', id));
}
