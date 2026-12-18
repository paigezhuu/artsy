export type MediaType = 'book' | 'music' | 'movie' | 'tv';

export type ViewMode = 'feed' | 'grid' | 'table' | 'boards' | 'profile';

export type SortOption =
  | 'recent'
  | 'rating_desc'
  | 'rating_asc'
  | 'title_asc'
  | 'favorites_first';

export type RatingScale = 'stars' | 'ten';

export interface UserProfile {
  name: string;
  handle: string;
  bio: string;
  avatarUrl?: string;
  avatarColor: string;
  /**
   * Ordered list of items pinned to "[Name]'s Shelf".
   * Supports whole entries ("book-1") OR specific songs ("song::<entryId>::<trackId>").
   */
  shelfIds?: string[];
}

export interface AlbumTrack {
  id: string;
  number: number;
  title: string;
  durationSec?: number;
  rating: number | null; // 0.5–5.0
  favorite?: boolean;
}

export interface MediaEntry {
  id: string;
  type: MediaType;
  title: string;
  creator: string;
  year: number | null;
  rating: number | null; // Stored internally as 0.5–5.0 (step 0.5)
  favorite: boolean;
  addedAt: number;
  coverUrl?: string;
  coverSeed: number;
  notes: string;

  // Music release (Album / EP / Single) tracklist
  tracks?: AlbumTrack[];
  deezerAlbumId?: number;
  itunesCollectionId?: number;

  // Auto-generated metadata from search
  subtitleMeta?: string;
}

export interface LookupResult {
  id: string;
  type: MediaType;
  title: string;
  creator: string;
  year: number | null;
  coverUrl?: string;
  deezerAlbumId?: number;
  itunesCollectionId?: number;
  trackCount?: number;
  releaseType?: string;
  subtitleMeta?: string;
}

export const MEDIA_META: Record<
  MediaType,
  {
    label: string;
    plural: string;
    creatorLabel: string;
    accentVar: string;
    aspect: 'portrait' | 'square';
  }
> = {
  book: {
    label: 'Book',
    plural: 'Books',
    creatorLabel: 'Author',
    accentVar: 'var(--accent-book)',
    aspect: 'portrait',
  },
  music: {
    label: 'Album',
    plural: 'Music',
    creatorLabel: 'Artist',
    accentVar: 'var(--accent-music)',
    aspect: 'square',
  },
  movie: {
    label: 'Movie',
    plural: 'Movies',
    creatorLabel: 'Director',
    accentVar: 'var(--accent-movie)',
    aspect: 'portrait',
  },
  tv: {
    label: 'TV Show',
    plural: 'TV Shows',
    creatorLabel: 'Creator / Network',
    accentVar: 'var(--accent-tv)',
    aspect: 'portrait',
  },
};

export function makeSongShelfRef(entryId: string, trackId: string): string {
  return `song::${entryId}::${trackId}`;
}

export function parseSongShelfRef(
  ref: string
): { entryId: string; trackId: string } | null {
  if (!ref.startsWith('song::')) return null;
  const parts = ref.split('::');
  if (parts.length < 3) return null;
  return { entryId: parts[1], trackId: parts.slice(2).join('::') };
}

export function formatRating(rating: number | null, scale: RatingScale): string {
  if (rating === null) return '—';
  if (scale === 'ten') {
    const ten = rating * 2;
    return Number.isInteger(ten) ? `${ten}.0` : ten.toFixed(1);
  }
  return rating.toFixed(1);
}

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function normalizeMatchText(raw?: string | null): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isMediaInLibrary(
  entries: MediaEntry[],
  candidate: {
    type: MediaType;
    isSong?: boolean;
    title: string;
    creator: string;
    albumTitle?: string | null;
    deezerAlbumId?: number | null;
    itunesCollectionId?: number | null;
  }
): boolean {
  const cTitle = normalizeMatchText(candidate.title);
  const cCreator = normalizeMatchText(candidate.creator);
  const cAlbum = normalizeMatchText(candidate.albumTitle);

  return entries.some((entry) => {
    if (entry.type !== candidate.type) return false;

    if (
      candidate.deezerAlbumId &&
      entry.deezerAlbumId &&
      candidate.deezerAlbumId === entry.deezerAlbumId
    ) {
      return true;
    }
    if (
      candidate.itunesCollectionId &&
      entry.itunesCollectionId &&
      candidate.itunesCollectionId === entry.itunesCollectionId
    ) {
      return true;
    }

    const eTitle = normalizeMatchText(entry.title);
    const eCreator = normalizeMatchText(entry.creator);
    const creatorCompatible =
      !cCreator ||
      !eCreator ||
      cCreator === eCreator ||
      cCreator.includes(eCreator) ||
      eCreator.includes(cCreator);

    if (candidate.isSong && candidate.type === 'music') {
      if (cAlbum && eTitle === cAlbum && creatorCompatible) return true;
      if (
        cTitle &&
        creatorCompatible &&
        entry.tracks?.some((t) => normalizeMatchText(t.title) === cTitle)
      ) {
        return true;
      }
      return eTitle === cTitle && creatorCompatible;
    }

    return Boolean(cTitle) && eTitle === cTitle && creatorCompatible;
  });
}
