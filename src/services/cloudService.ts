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

/**
 * Firestore rejects `undefined` field values, so we strip undefined keys cleanly
 * before writing any profile or entry document.
 */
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
  const cleanHandle = (profile.handle || cleanName)
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 40) || `user${uid.slice(0, 6)}`;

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
    shelfIds: Array.isArray(data.shelfIds) ? data.shelfIds : undefined,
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

  // Firestore batches support up to 500 ops
  const ops: (() => void)[] = [];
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
  void ops;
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
  const clean = handle.trim().toLowerCase().replace(/^@+/, '');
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
