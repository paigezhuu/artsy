import { MediaEntry, RatingScale, UserProfile } from '../types';
import { SEED_ENTRIES } from '../data/seedData';

const STORAGE_KEY = 'coda_media_archive_v1';
const LEGACY_STORAGE_KEY = 'artsy_media_archive_v1';
const CLEAR_NOTES_MIGRATION_KEY = 'coda_cleared_notes_v5';
const PROFILE_KEY = 'coda_profile_v1';
const THEME_KEY = 'coda_theme_v1';
const SCALE_KEY = 'coda_rating_scale_v1';

export type ThemeMode = 'paper' | 'darkroom';

export const DEFAULT_PROFILE: UserProfile = {
  name: 'Alex',
  handle: 'alex',
  bio: 'Tracking books, albums, movies, and TV shows worth remembering.',
  avatarColor: '#2B50A1',
};

function normalizeEntry(
  item: any,
  idx: number,
  seedById: Map<string, MediaEntry>,
  clearNotes = false
): MediaEntry {
  const seedMatch = seedById.get(item.id);
  const addedAt =
    typeof item.addedAt === 'number'
      ? item.addedAt
      : item.loggedDate
        ? Date.parse(item.loggedDate) || Date.now() - idx * 86400000
        : Date.now() - idx * 86400000;

  return {
    id: typeof item.id === 'string' ? item.id : `item-${Date.now()}-${idx}`,
    type: item.type,
    title: item.title,
    creator: item.creator || 'Unknown',
    year: typeof item.year === 'number' ? item.year : null,
    rating: typeof item.rating === 'number' ? item.rating : null,
    favorite: Boolean(item.favorite),
    addedAt,
    coverUrl: typeof item.coverUrl === 'string' && item.coverUrl ? item.coverUrl : undefined,
    coverSeed: typeof item.coverSeed === 'number' ? item.coverSeed : idx * 17 + 7,
    notes: clearNotes ? '' : typeof item.notes === 'string' ? item.notes : '',
    tracks:
      item.type === 'music'
        ? Array.isArray(item.tracks) && item.tracks.length > 0
          ? item.tracks
          : seedMatch?.tracks || []
        : undefined,
    deezerAlbumId: item.deezerAlbumId,
    itunesCollectionId: item.itunesCollectionId,
    subtitleMeta: item.subtitleMeta || item.network || undefined,
  };
}

export function loadEntries(): MediaEntry[] {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_ENTRIES));
      localStorage.setItem(CLEAR_NOTES_MIGRATION_KEY, 'done');
      return SEED_ENTRIES;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return SEED_ENTRIES;

    const shouldClearNotes = !localStorage.getItem(CLEAR_NOTES_MIGRATION_KEY);
    const seedById = new Map(SEED_ENTRIES.map((e) => [e.id, e]));
    const migrated = parsed
      .filter(
        (item) =>
          item &&
          typeof item.title === 'string' &&
          typeof item.type === 'string' &&
          item.musicKind !== 'song'
      )
      .map((item, idx) => normalizeEntry(item, idx, seedById, shouldClearNotes));

    if (shouldClearNotes) {
      localStorage.setItem(CLEAR_NOTES_MIGRATION_KEY, 'done');
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    return migrated;
  } catch {
    return SEED_ENTRIES;
  }
}

export function saveEntries(entries: MediaEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch (err) {
    console.error('Failed to persist archive:', err);
  }
}

export function loadProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch (err) {
    console.error('Failed to persist profile:', err);
  }
}

export function loadTheme(): ThemeMode {
  try {
    const stored =
      localStorage.getItem(THEME_KEY) || localStorage.getItem('artsy_theme_v1');
    if (stored === 'paper' || stored === 'darkroom') return stored;
  } catch {
    // ignore
  }
  return 'paper';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function loadRatingScale(): RatingScale {
  try {
    const stored =
      localStorage.getItem(SCALE_KEY) || localStorage.getItem('artsy_rating_scale_v1');
    if (stored === 'stars' || stored === 'ten') return stored;
  } catch {
    // ignore
  }
  return 'stars';
}

export function saveRatingScale(scale: RatingScale): void {
  try {
    localStorage.setItem(SCALE_KEY, scale);
  } catch {
    // ignore
  }
}

export function exportArchiveToJson(entries: MediaEntry[], profile: UserProfile): void {
  const payload = {
    app: 'Coda Personal Media Archive',
    version: 5,
    exportedAt: new Date().toISOString(),
    profile,
    entries,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `coda-archive-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedEntries(rawText: string): {
  entries: MediaEntry[];
  profile?: UserProfile;
} {
  const parsed = JSON.parse(rawText);
  const list = Array.isArray(parsed) ? parsed : parsed?.entries;
  if (!Array.isArray(list)) {
    throw new Error('Invalid archive file: expected an array of entries.');
  }
  const seedById = new Map(SEED_ENTRIES.map((e) => [e.id, e]));
  const entries = list
    .filter(
      (item) =>
        item &&
        typeof item.title === 'string' &&
        typeof item.type === 'string' &&
        item.musicKind !== 'song'
    )
    .map((item, idx) => normalizeEntry(item, idx, seedById, false));

  const profile =
    parsed && !Array.isArray(parsed) && parsed.profile
      ? { ...DEFAULT_PROFILE, ...parsed.profile }
      : undefined;

  return { entries, profile };
}
