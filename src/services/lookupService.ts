import { AlbumTrack, LookupResult, MediaEntry, MediaType } from '../types';

const IS_BROWSER = typeof window !== 'undefined';
const DEEZER_BASE = IS_BROWSER ? '/api/deezer' : 'https://api.deezer.com';
const OPEN_LIBRARY_BASE = IS_BROWSER ? '/api/openlibrary' : 'https://openlibrary.org';
const IMDB_BASE = IS_BROWSER ? '/api/imdb' : 'https://v3.sg.media-imdb.com';

function extractYear(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const match = String(dateStr).match(/\d{4}/);
  return match ? parseInt(match[0], 10) : null;
}

function normalize(str?: string | null): string {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function optimizeAmazonPoster(url?: string): string | undefined {
  if (!url) return undefined;
  return url.replace(/\._V1_\.jpg$/i, '._V1_UX600_.jpg');
}

function upgradeAppleArtwork(url?: string): string | undefined {
  if (!url) return undefined;
  return String(url).replace(/\/\d+x\d+bb\.(jpg|png|webp)$/i, '/600x600bb.$1');
}

function formatRecordType(raw?: string): string | undefined {
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  if (lower === 'ep') return 'EP';
  if (lower === 'single') return 'Single';
  if (lower === 'album') return 'Album';
  if (lower === 'compile') return 'Compilation';
  return undefined;
}

function scoreMatch(
  targetTitle: string,
  targetCreator: string,
  candTitle: string,
  candCreator: string,
  targetYear?: number | null,
  candYear?: number | null
): number {
  const tTitle = normalize(targetTitle);
  const cTitle = normalize(candTitle);
  const tCreator = normalize(targetCreator);
  const cCreator = normalize(candCreator);

  let score = 0;

  if (cTitle === tTitle) score += 60;
  else if (cTitle.startsWith(tTitle) || tTitle.startsWith(cTitle)) score += 38;
  else if (cTitle.includes(tTitle) || tTitle.includes(cTitle)) score += 24;

  if (tCreator && cCreator) {
    if (cCreator === tCreator) score += 45;
    else if (cCreator.includes(tCreator) || tCreator.includes(cCreator)) score += 30;
    else {
      const tWords = tCreator.split(' ').filter((w) => w.length > 2);
      const overlap = tWords.filter((w) => cCreator.includes(w)).length;
      score += overlap * 12;
    }
  }

  if (targetYear && candYear) {
    const diff = Math.abs(targetYear - candYear);
    if (diff === 0) score += 20;
    else if (diff <= 1) score += 10;
  }

  // Penalize tribute / karaoke / instrumental cover spam unless user explicitly searched for it
  if (
    !tTitle.includes('tribute') &&
    !tTitle.includes('karaoke') &&
    (cTitle.includes('tribute') ||
      cTitle.includes('karaoke') ||
      cCreator.includes('tribute') ||
      cCreator.includes('karaoke'))
  ) {
    score -= 40;
  }

  return score;
}

// ============================================================================
// MULTI-SOURCE SEARCH (Deezer + Apple Music, Apple Books + Open Library, IMDb + TVMaze)
// ============================================================================

async function searchBooksMultiSource(
  query: string,
  signal?: AbortSignal
): Promise<LookupResult[]> {
  const [appleRes, olRes] = await Promise.allSettled([
    fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=ebook&country=US&limit=14`,
      { signal }
    ).then((r) => (r.ok ? r.json() : { results: [] })),
    fetch(
      `${OPEN_LIBRARY_BASE}/search.json?q=${encodeURIComponent(query)}&limit=12&fields=key,title,author_name,first_publish_year,cover_i,subject`,
      { signal }
    ).then((r) => (r.ok ? r.json() : { docs: [] })),
  ]);

  const appleItems: LookupResult[] =
    appleRes.status === 'fulfilled'
      ? (appleRes.value.results || []).map((b: any, idx: number) => ({
          id: `ab-${b.trackId || idx}`,
          type: 'book' as const,
          title: b.trackName || 'Untitled',
          creator: b.artistName || 'Unknown Author',
          year: extractYear(b.releaseDate),
          coverUrl: upgradeAppleArtwork(b.artworkUrl100),
        }))
      : [];

  const olItems: LookupResult[] =
    olRes.status === 'fulfilled'
      ? (olRes.value.docs || []).map((doc: any, idx: number) => ({
          id: doc.key || `ol-${idx}`,
          type: 'book' as const,
          title: doc.title || 'Untitled',
          creator: doc.author_name?.[0] || 'Unknown Author',
          year: typeof doc.first_publish_year === 'number' ? doc.first_publish_year : null,
          coverUrl: doc.cover_i
            ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
            : undefined,
        }))
      : [];

  // Merge & deduplicate by normalized title + author surname
  const merged = new Map<string, LookupResult>();
  const makeKey = (item: LookupResult) => {
    const t = normalize(item.title).replace(/\s*\(.*?\)\s*/g, '');
    const authorLast = normalize(item.creator).split(' ').pop() || '';
    return `${t}::${authorLast}`;
  };

  for (const item of appleItems) {
    const key = makeKey(item);
    if (!merged.has(key)) merged.set(key, item);
  }

  for (const item of olItems) {
    const key = makeKey(item);
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, item);
    } else {
      // Enrich Apple Books entry with original first_publish_year if Open Library has an earlier year
      if (item.year && (!existing.year || item.year < existing.year)) {
        existing.year = item.year;
      }
      if (!existing.coverUrl && item.coverUrl) {
        existing.coverUrl = item.coverUrl;
      }
    }
  }

  return Array.from(merged.values())
    .sort((a, b) => {
      const scoreA =
        scoreMatch(query, '', a.title, a.creator) + (a.coverUrl ? 10 : 0);
      const scoreB =
        scoreMatch(query, '', b.title, b.creator) + (b.coverUrl ? 10 : 0);
      return scoreB - scoreA;
    })
    .slice(0, 12);
}

async function searchMusicMultiSource(
  query: string,
  signal?: AbortSignal
): Promise<LookupResult[]> {
  const [deezerRes, itunesRes] = await Promise.allSettled([
    fetch(
      `${DEEZER_BASE}/search/album?q=${encodeURIComponent(query)}&limit=18`,
      { signal }
    ).then((r) => (r.ok ? r.json() : { data: [] })),
    fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=album&country=US&limit=18`,
      { signal }
    ).then((r) => (r.ok ? r.json() : { results: [] })),
  ]);

  const deezerItems: LookupResult[] =
    deezerRes.status === 'fulfilled'
      ? (deezerRes.value.data || []).map((a: any, idx: number) => ({
          id: `dz-${a.id || idx}`,
          type: 'music' as const,
          title: a.title || 'Untitled Release',
          creator: a.artist?.name || 'Unknown Artist',
          year: null,
          coverUrl: a.cover_xl || a.cover_big || a.cover_medium || undefined,
          deezerAlbumId: typeof a.id === 'number' ? a.id : undefined,
          trackCount: typeof a.nb_tracks === 'number' ? a.nb_tracks : undefined,
          releaseType: formatRecordType(a.record_type),
        }))
      : [];

  const itunesItems: LookupResult[] =
    itunesRes.status === 'fulfilled'
      ? (itunesRes.value.results || []).map((item: any, idx: number) => ({
          id: `it-${item.collectionId || idx}`,
          type: 'music' as const,
          title: item.collectionName || 'Untitled Release',
          creator: item.artistName || 'Unknown Artist',
          year: extractYear(item.releaseDate),
          coverUrl: upgradeAppleArtwork(item.artworkUrl100),
          itunesCollectionId:
            typeof item.collectionId === 'number' ? item.collectionId : undefined,
          trackCount: typeof item.trackCount === 'number' ? item.trackCount : undefined,
          releaseType: /\s-\sEP$/i.test(String(item.collectionName || ''))
            ? 'EP'
            : /\s-\sSingle$/i.test(String(item.collectionName || ''))
              ? 'Single'
              : 'Album',
        }))
      : [];

  // Deduplicate by normalized title + artist (keeping Deezer primary & enriching with iTunes year/genre/id!)
  const merged = new Map<string, LookupResult>();
  const makeKey = (item: LookupResult) => {
    const cleanTitle = normalize(
      item.title.replace(/\s*-\s*(Single|EP)$/i, '')
    );
    return `${cleanTitle}::${normalize(item.creator)}`;
  };

  for (const item of deezerItems) {
    const key = makeKey(item);
    const existing = merged.get(key);
    // If Deezer returns two identical versions (clean + explicit), prefer the one with more tracks or first one
    if (!existing || ((item.trackCount || 0) > (existing.trackCount || 0))) {
      merged.set(key, item);
    }
  }

  for (const item of itunesItems) {
    const key = makeKey(item);
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, item);
    } else {
      if (!existing.year && item.year) existing.year = item.year;
      if (!existing.itunesCollectionId && item.itunesCollectionId) {
        existing.itunesCollectionId = item.itunesCollectionId;
      }
    }
  }

  // Rank full albums & EPs cleanly above tribute spam & 1-track singles
  return Array.from(merged.values())
    .sort((a, b) => {
      const bonus = (x: LookupResult) => {
        let bVal = 0;
        if (x.deezerAlbumId) bVal += 8;
        if (x.coverUrl) bVal += 6;
        if ((x.trackCount || 0) >= 4) bVal += 14;
        else if (x.releaseType === 'Single') bVal -= 8;
        const t = normalize(x.title);
        const c = normalize(x.creator);
        if (
          !normalize(query).includes('tribute') &&
          (t.includes('tribute') || t.includes('karaoke') || c.includes('tribute'))
        ) {
          bVal -= 50;
        }
        return bVal;
      };
      const scoreA = scoreMatch(query, '', a.title, a.creator) + bonus(a);
      const scoreB = scoreMatch(query, '', b.title, b.creator) + bonus(b);
      return scoreB - scoreA;
    })
    .slice(0, 12);
}

async function searchMoviesMultiSource(
  query: string,
  signal?: AbortSignal
): Promise<LookupResult[]> {
  const cleanQuery = query.replace(/[/?#]/g, ' ').trim();
  const res = await fetch(
    `${IMDB_BASE}/suggestion/x/${encodeURIComponent(cleanQuery)}.json`,
    { signal }
  );
  if (!res.ok) throw new Error('Movie lookup failed');
  const data = await res.json();
  const movies = (data.d || []).filter((item: any) => {
    const id = String(item.id || '');
    if (!id.startsWith('tt')) return false;
    const qid = String(item.qid || '');
    return qid !== 'tvSeries' && qid !== 'tvMiniSeries' && qid !== 'tvEpisode';
  });

  return movies.slice(0, 12).map((item: any, idx: number) => ({
    id: String(item.id || `imdb-movie-${idx}`),
    type: 'movie' as const,
    title: item.l || 'Untitled Film',
    creator: item.s ? String(item.s).split(',')[0].trim() : 'Film',
    year: typeof item.y === 'number' ? item.y : extractYear(item.yr),
    coverUrl: optimizeAmazonPoster(item.i?.imageUrl),
  }));
}

async function searchTvMultiSource(
  query: string,
  signal?: AbortSignal
): Promise<LookupResult[]> {
  const cleanQuery = query.replace(/[/?#]/g, ' ').trim();
  const [tvmazeRes, imdbRes] = await Promise.allSettled([
    fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`, { signal }).then(
      (r) => (r.ok ? r.json() : [])
    ),
    fetch(`${IMDB_BASE}/suggestion/x/${encodeURIComponent(cleanQuery)}.json`, { signal }).then(
      (r) => (r.ok ? r.json() : { d: [] })
    ),
  ]);

  const tvmazeItems: LookupResult[] =
    tvmazeRes.status === 'fulfilled'
      ? (tvmazeRes.value || []).slice(0, 10).map((row: any, idx: number) => {
          const show = row.show || {};
          return {
            id: `tv-${show.id || idx}`,
            type: 'tv' as const,
            title: show.name || 'Untitled Show',
            creator: show.network?.name || show.webChannel?.name || 'TV Series',
            year: extractYear(show.premiered),
            coverUrl: show.image?.original || show.image?.medium || undefined,
            subtitleMeta: show.network?.name || show.webChannel?.name || undefined,
          };
        })
      : [];

  const imdbTvItems: LookupResult[] =
    imdbRes.status === 'fulfilled'
      ? (imdbRes.value.d || [])
          .filter(
            (item: any) =>
              String(item.id || '').startsWith('tt') &&
              (item.qid === 'tvSeries' || item.qid === 'tvMiniSeries')
          )
          .map((item: any, idx: number) => ({
            id: `imdb-tv-${item.id || idx}`,
            type: 'tv' as const,
            title: item.l || 'Untitled Show',
            creator: item.s ? String(item.s).split(',')[0].trim() : 'TV Series',
            year: typeof item.y === 'number' ? item.y : extractYear(item.yr),
            coverUrl: optimizeAmazonPoster(item.i?.imageUrl),
          }))
      : [];

  const merged = new Map<string, LookupResult>();
  for (const item of tvmazeItems) {
    const key = `${normalize(item.title)}::${item.year || ''}`;
    if (!merged.has(key)) merged.set(key, item);
  }
  for (const item of imdbTvItems) {
    const key = `${normalize(item.title)}::${item.year || ''}`;
    const existingByTitle = Array.from(merged.values()).find(
      (x) => normalize(x.title) === normalize(item.title)
    );
    if (!merged.has(key) && !existingByTitle) {
      merged.set(key, item);
    } else if (existingByTitle && !existingByTitle.coverUrl && item.coverUrl) {
      existingByTitle.coverUrl = item.coverUrl;
    }
  }

  return Array.from(merged.values()).slice(0, 12);
}

export async function searchMediaOnline(
  type: MediaType,
  query: string,
  signal?: AbortSignal
): Promise<LookupResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  if (type === 'book') return searchBooksMultiSource(trimmed, signal);
  if (type === 'music') return searchMusicMultiSource(trimmed, signal);
  if (type === 'movie') return searchMoviesMultiSource(trimmed, signal);
  return searchTvMultiSource(trimmed, signal);
}

// ============================================================================
// FULL ALBUM DETAILS & COMPLETE TRACKLIST FETCHING (Deezer primary, iTunes fallback)
// ============================================================================

export async function fetchDeezerAlbumDetails(
  albumId: number,
  signal?: AbortSignal
): Promise<{
  tracks: AlbumTrack[];
  year: number | null;
  coverUrl?: string;
}> {
  const res = await fetch(`${DEEZER_BASE}/album/${albumId}`, { signal });
  if (!res.ok) throw new Error('Deezer album lookup failed');
  const album = await res.json();

  let rawTracks: any[] = album?.tracks?.data || [];
  const totalExpected = typeof album?.nb_tracks === 'number' ? album.nb_tracks : rawTracks.length;

  if (totalExpected > rawTracks.length) {
    try {
      const trkRes = await fetch(`${DEEZER_BASE}/album/${albumId}/tracks?limit=200`, { signal });
      if (trkRes.ok) {
        const trkData = await trkRes.json();
        if (Array.isArray(trkData?.data) && trkData.data.length > rawTracks.length) {
          rawTracks = trkData.data;
        }
      }
    } catch {
      // keep inline tracks
    }
  }

  const tracks: AlbumTrack[] = rawTracks.map((song: any, index: number) => ({
    id: `dz-trk-${song.id || index + 1}`,
    number: index + 1,
    title: song.title || `Track ${index + 1}`,
    durationSec: typeof song.duration === 'number' ? song.duration : undefined,
    rating: null,
    favorite: false,
  }));

  return {
    tracks,
    year: extractYear(album?.release_date),
    coverUrl: album?.cover_xl || album?.cover_big || undefined,
  };
}

export async function fetchItunesAlbumTracklist(
  collectionId: number,
  signal?: AbortSignal
): Promise<AlbumTrack[]> {
  const res = await fetch(
    `https://itunes.apple.com/lookup?id=${collectionId}&entity=song&limit=200`,
    { signal }
  );
  if (!res.ok) throw new Error('Tracklist lookup failed');
  const data = await res.json();
  const songs = (data.results || []).filter(
    (item: any) => item.wrapperType === 'track' && item.kind === 'song'
  );
  return songs.map((song: any, index: number) => ({
    id: `trk-${song.trackId || index + 1}`,
    number: typeof song.trackNumber === 'number' ? song.trackNumber : index + 1,
    title: song.trackName || `Track ${index + 1}`,
    durationSec:
      typeof song.trackTimeMillis === 'number'
        ? Math.round(song.trackTimeMillis / 1000)
        : undefined,
    rating: null,
    favorite: false,
  }));
}

export async function fetchTracklistForRelease(
  opts: {
    title: string;
    creator: string;
    deezerAlbumId?: number;
    itunesCollectionId?: number;
  },
  signal?: AbortSignal
): Promise<{
  tracks: AlbumTrack[];
  year?: number | null;
  coverUrl?: string;
  deezerAlbumId?: number;
  itunesCollectionId?: number;
}> {
  // 1. Direct Deezer album ID
  if (opts.deezerAlbumId) {
    try {
      const details = await fetchDeezerAlbumDetails(opts.deezerAlbumId, signal);
      if (details.tracks.length > 0) {
        return { ...details, deezerAlbumId: opts.deezerAlbumId };
      }
    } catch {
      // fall through
    }
  }

  // 2. Direct iTunes collection ID
  if (opts.itunesCollectionId) {
    try {
      const tracks = await fetchItunesAlbumTracklist(opts.itunesCollectionId, signal);
      if (tracks.length > 0) {
        return { tracks, itunesCollectionId: opts.itunesCollectionId };
      }
    } catch {
      // fall through
    }
  }

  // 3. Search multi-source by title + artist and fetch best match
  const results = await searchMusicMultiSource(`${opts.title} ${opts.creator}`, signal);
  const best = results
    .filter((r) => r.deezerAlbumId || r.itunesCollectionId)
    .map((r) => ({
      item: r,
      score:
        scoreMatch(opts.title, opts.creator, r.title, r.creator) +
        (r.deezerAlbumId ? 10 : 0),
    }))
    .sort((a, b) => b.score - a.score)[0]?.item;

  if (!best) return { tracks: [] };

  if (best.deezerAlbumId) {
    const details = await fetchDeezerAlbumDetails(best.deezerAlbumId, signal);
    return {
      ...details,
      coverUrl: details.coverUrl || best.coverUrl,
      deezerAlbumId: best.deezerAlbumId,
      itunesCollectionId: best.itunesCollectionId,
    };
  }

  if (best.itunesCollectionId) {
    const tracks = await fetchItunesAlbumTracklist(best.itunesCollectionId, signal);
    return {
      tracks,
      year: best.year,
      coverUrl: best.coverUrl,
      itunesCollectionId: best.itunesCollectionId,
    };
  }

  return { tracks: [] };
}

// ============================================================================
// AUTOMATIC COVER ART RESOLVER
// ============================================================================

export async function resolveCoverForEntry(
  entry: Pick<MediaEntry, 'type' | 'title' | 'creator' | 'year'>,
  signal?: AbortSignal
): Promise<{ coverUrl?: string; deezerAlbumId?: number; itunesCollectionId?: number }> {
  try {
    if (entry.type === 'book') {
      const results = await searchBooksMultiSource(`${entry.title} ${entry.creator}`, signal);
      const best = results
        .filter((r) => r.coverUrl)
        .map((r) => ({
          item: r,
          score: scoreMatch(entry.title, entry.creator, r.title, r.creator, entry.year, r.year),
        }))
        .sort((a, b) => b.score - a.score)[0]?.item;
      return { coverUrl: best?.coverUrl };
    }

    if (entry.type === 'music') {
      const results = await searchMusicMultiSource(`${entry.title} ${entry.creator}`, signal);
      const best = results
        .filter((r) => r.coverUrl)
        .map((r) => ({
          item: r,
          score: scoreMatch(entry.title, entry.creator, r.title, r.creator, entry.year, r.year),
        }))
        .sort((a, b) => b.score - a.score)[0]?.item;
      return {
        coverUrl: best?.coverUrl,
        deezerAlbumId: best?.deezerAlbumId,
        itunesCollectionId: best?.itunesCollectionId,
      };
    }

    if (entry.type === 'movie') {
      const results = await searchMoviesMultiSource(entry.title, signal);
      const best = results
        .filter((r) => r.coverUrl)
        .map((r) => ({
          item: r,
          score: scoreMatch(entry.title, '', r.title, '', entry.year, r.year),
        }))
        .sort((a, b) => b.score - a.score)[0]?.item;
      return { coverUrl: best?.coverUrl };
    }

    if (entry.type === 'tv') {
      const results = await searchTvMultiSource(entry.title, signal);
      const best = results
        .filter((r) => r.coverUrl)
        .map((r) => ({
          item: r,
          score: scoreMatch(entry.title, '', r.title, '', entry.year, r.year),
        }))
        .sort((a, b) => b.score - a.score)[0]?.item;
      return { coverUrl: best?.coverUrl };
    }
  } catch {
    return {};
  }
  return {};
}
