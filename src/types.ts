export type MediaType = 'book' | 'music' | 'movie' | 'tv';

export type ViewMode = 'feed' | 'grid' | 'table' | 'profile';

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
