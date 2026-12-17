import { AlbumTrack, LookupResult, MediaEntry, MediaType } from '../types';

const IS_BROWSER = typeof window !== 'undefined' && typeof document !== 'undefined';

function extractYear(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const match = String(dateStr).match(/\b(18|19|20)\d{2}\b/);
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

function cleanWikiTitle(raw: string): string {
  return raw.replace(/\s*\((?:\d{4}\s+)?(?:film|TV series|miniseries|American TV series|British TV series|South Korean TV series|animated series)\)$/i, '').trim();
}

function extractDirectorFromWikiDesc(desc?: string): string {
  if (!desc) return 'Film';
  const m = desc.match(/(?:directed by|film by|movie by)\s+([^,;()]+)/i);
  return m ? m[1].trim() : 'Film';
}

/**
 * Lightweight JSONP helper for Deezer's public API so it works 100% directly
 * from static Firebase Hosting with zero CORS proxy needed.
 */
let jsonpCounter = 0;
function fetchDeezerJson<T = any>(pathAndQuery: string, signal?: AbortSignal): Promise<T> {
  const sep = pathAndQuery.includes('?') ? '&' : '?';

  if (!IS_BROWSER) {
    return fetch(`https://api.deezer.com${pathAndQuery}`, { signal }).then((r) => {
      if (!r.ok) throw new Error('Deezer request failed');
      return r.json();
    });
  }

  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const cbName = `__codaDzCb_${Date.now()}_${++jsonpCounter}`;
    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      try {
        delete (window as any)[cbName];
      } catch {
        (window as any)[cbName] = undefined;
      }
      script.remove();
    };

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Deezer JSONP timed out'));
      }
    }, 9000);

    const onAbort = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        cleanup();
        reject(new DOMException('Aborted', 'AbortError'));
      }
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    (window as any)[cbName] = (data: T) => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        cleanup();
        resolve(data);
      }
    };

    script.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        cleanup();
        reject(new Error('Deezer JSONP script error'));
      }
    };

    script.src = `https://api.deezer.com${pathAndQuery}${sep}output=jsonp&callback=${cbName}`;
    document.head.appendChild(script);
  });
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
// MULTI-SOURCE BROWSER-NATIVE SEARCH (100% static-hosting compatible, zero proxy!)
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
      `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=12&fields=key,title,author_name,first_publish_year,cover_i`,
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
      const scoreA = scoreMatch(query, '', a.title, a.creator) + (a.coverUrl ? 10 : 0);
      const scoreB = scoreMatch(query, '', b.title, b.creator) + (b.coverUrl ? 10 : 0);
      return scoreB - scoreA;
    })
    .slice(0, 12);
}

async function searchMusicMultiSource(
  query: string,
  signal?: AbortSignal
): Promise<LookupResult[]> {
  const [deezerRes, itunesRes] = await Promise.allSettled([
    fetchDeezerJson<any>(
      `/search/album?q=${encodeURIComponent(query)}&limit=18`,
      signal
    ),
    fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=album&country=US&limit=18`,
      { signal }
    ).then((r) => (r.ok ? r.json() : { results: [] })),
  ]);

  const deezerItems: LookupResult[] =
    deezerRes.status === 'fulfilled'
      ? (deezerRes.value?.data || []).map((a: any, idx: number) => ({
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

  const merged = new Map<string, LookupResult>();
  const makeKey = (item: LookupResult) => {
    const cleanTitle = normalize(item.title.replace(/\s*-\s*(Single|EP)$/i, ''));
    return `${cleanTitle}::${normalize(item.creator)}`;
  };

  for (const item of deezerItems) {
    const key = makeKey(item);
    const existing = merged.get(key);
    if (!existing || (item.trackCount || 0) > (existing.trackCount || 0)) {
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
  // Query Wikipedia Action API with pilicense=any&origin=* (100% CORS-native, real theatrical posters + directors!)
  const [filmQueryRes, plainQueryRes] = await Promise.allSettled([
    fetch(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        `${query} film`
      )}&gsrlimit=12&prop=pageimages|description&piprop=thumbnail&pithumbsize=600&pilicense=any&format=json&origin=*`,
      { signal }
    ).then((r): Promise<any> => (r.ok ? r.json() : Promise.resolve({}))),
    fetch(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        query
      )}&gsrlimit=8&prop=pageimages|description&piprop=thumbnail&pithumbsize=600&pilicense=any&format=json&origin=*`,
      { signal }
    ).then((r): Promise<any> => (r.ok ? r.json() : Promise.resolve({}))),
  ]);

  const rawPages: any[] = [];
  if (filmQueryRes.status === 'fulfilled' && filmQueryRes.value?.query?.pages) {
    rawPages.push(...Object.values(filmQueryRes.value.query.pages));
  }
  if (plainQueryRes.status === 'fulfilled' && plainQueryRes.value?.query?.pages) {
    rawPages.push(...Object.values(plainQueryRes.value.query.pages));
  }

  const seen = new Set<number>();
  const filmPages = rawPages.filter((p: any) => {
    if (!p || !p.pageid || seen.has(p.pageid)) return false;
    seen.add(p.pageid);
    const desc = String(p.description || '').toLowerCase();
    const title = String(p.title || '').toLowerCase();
    // Keep actual films (exclude soundtracks, albums, disambiguation pages, people)
    if (desc.includes('soundtrack') || desc.includes('album') || desc.includes('disambiguation')) {
      return false;
    }
    return (
      desc.includes('film') ||
      desc.includes('movie') ||
      title.includes('(film)') ||
      /\(\d{4}\s+film\)/.test(title)
    );
  });

  const mapped = filmPages.map((p: any) => {
    const desc = String(p.description || '');
    return {
      wikiRank: typeof p.index === 'number' ? p.index : 50,
      result: {
        id: `wiki-film-${p.pageid}`,
        type: 'movie' as const,
        title: cleanWikiTitle(String(p.title || 'Untitled Film')),
        creator: extractDirectorFromWikiDesc(desc),
        year: extractYear(desc) || extractYear(p.title),
        coverUrl: p.thumbnail?.source || undefined,
      },
    };
  });

  return mapped
    .sort((a, b) => {
      const scoreA =
        scoreMatch(query, '', a.result.title, a.result.creator) +
        (a.result.coverUrl ? 14 : 0) -
        a.wikiRank * 2;
      const scoreB =
        scoreMatch(query, '', b.result.title, b.result.creator) +
        (b.result.coverUrl ? 14 : 0) -
        b.wikiRank * 2;
      return scoreB - scoreA;
    })
    .map((x) => x.result)
    .slice(0, 12);
}

async function searchTvMultiSource(
  query: string,
  signal?: AbortSignal
): Promise<LookupResult[]> {
  const [tvmazeRes, wikiTvRes] = await Promise.allSettled([
    fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`, { signal }).then(
      (r) => (r.ok ? r.json() : [])
    ),
    fetch(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        `${query} television series`
      )}&gsrlimit=8&prop=pageimages|description&piprop=thumbnail&pithumbsize=600&pilicense=any&format=json&origin=*`,
      { signal }
    ).then((r): Promise<any> => (r.ok ? r.json() : Promise.resolve({}))),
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

  const wikiTvItems: LookupResult[] =
    wikiTvRes.status === 'fulfilled' && wikiTvRes.value?.query?.pages
      ? Object.values(wikiTvRes.value.query.pages)
          .filter((p: any) => {
            const desc = String(p.description || '').toLowerCase();
            return (
              desc.includes('television') ||
              desc.includes('tv series') ||
              desc.includes('miniseries') ||
              desc.includes('anime')
            );
          })
          .map((p: any) => ({
            id: `wiki-tv-${p.pageid}`,
            type: 'tv' as const,
            title: cleanWikiTitle(String(p.title || 'Untitled Show')),
            creator: 'TV Series',
            year: extractYear(p.description) || extractYear(p.title),
            coverUrl: p.thumbnail?.source || undefined,
          }))
      : [];

  const merged = new Map<string, LookupResult>();
  for (const item of tvmazeItems) {
    const key = `${normalize(item.title)}::${item.year || ''}`;
    if (!merged.has(key)) merged.set(key, item);
  }
  for (const item of wikiTvItems) {
    const existingByTitle = Array.from(merged.values()).find(
      (x) => normalize(x.title) === normalize(item.title)
    );
    if (!existingByTitle) {
      merged.set(`${normalize(item.title)}::${item.year || ''}`, item);
    } else if (!existingByTitle.coverUrl && item.coverUrl) {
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

export interface SongLookupResult {
  id: string;
  title: string;
  creator: string;
  albumTitle: string;
  year: number | null;
  coverUrl?: string;
  deezerAlbumId?: number;
  itunesCollectionId?: number;
}

export async function searchSongsOnline(
  query: string,
  signal?: AbortSignal
): Promise<SongLookupResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const [dzRes, appleRes] = await Promise.allSettled([
    fetchDeezerJson<any>(`/search/track?q=${encodeURIComponent(trimmed)}&limit=14`, signal),
    fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(
        trimmed
      )}&media=music&entity=song&limit=14`,
      { signal }
    ).then((r) => (r.ok ? r.json() : { results: [] })),
  ]);

  const dzTracks: SongLookupResult[] =
    dzRes.status === 'fulfilled'
      ? (dzRes.value?.data || []).map((t: any) => ({
          id: `dz-song-${t.id}`,
          title: t.title || 'Untitled Song',
          creator: t.artist?.name || 'Unknown Artist',
          albumTitle: t.album?.title || '',
          year: null,
          coverUrl:
            t.album?.cover_xl ||
            t.album?.cover_big ||
            t.album?.cover_medium ||
            undefined,
          deezerAlbumId: typeof t.album?.id === 'number' ? t.album.id : undefined,
        }))
      : [];

  const appleTracks: SongLookupResult[] =
    appleRes.status === 'fulfilled'
      ? (appleRes.value?.results || [])
          .filter((item: any) => item.wrapperType === 'track' && item.kind === 'song')
          .map((item: any) => ({
            id: `apple-song-${item.trackId}`,
            title: item.trackName || 'Untitled Song',
            creator: item.artistName || 'Unknown Artist',
            albumTitle: item.collectionName || '',
            year: extractYear(item.releaseDate),
            coverUrl: upgradeAppleArtwork(item.artworkUrl100),
            itunesCollectionId:
              typeof item.collectionId === 'number' ? item.collectionId : undefined,
          }))
      : [];

  const merged = new Map<string, SongLookupResult>();

  for (const item of dzTracks) {
    const key = `${normalize(item.title)}::${normalize(item.creator)}`;
    if (!merged.has(key)) merged.set(key, item);
  }

  for (const item of appleTracks) {
    const key = `${normalize(item.title)}::${normalize(item.creator)}`;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, item);
    } else {
      if (!existing.year && item.year) existing.year = item.year;
      if (!existing.coverUrl && item.coverUrl) existing.coverUrl = item.coverUrl;
      if (!existing.albumTitle && item.albumTitle) existing.albumTitle = item.albumTitle;
      if (!existing.itunesCollectionId && item.itunesCollectionId) {
        existing.itunesCollectionId = item.itunesCollectionId;
      }
    }
  }

  return Array.from(merged.values())
    .sort((a, b) => {
      const scoreA = scoreMatch(trimmed, '', a.title, a.creator) + (a.coverUrl ? 10 : 0);
      const scoreB = scoreMatch(trimmed, '', b.title, b.creator) + (b.coverUrl ? 10 : 0);
      return scoreB - scoreA;
    })
    .slice(0, 12);
}

// ============================================================================
// FULL ALBUM DETAILS & COMPLETE TRACKLIST FETCHING (Deezer JSONP primary, iTunes fallback)
// ============================================================================

export async function fetchDeezerAlbumDetails(
  albumId: number,
  signal?: AbortSignal
): Promise<{
  tracks: AlbumTrack[];
  year: number | null;
  coverUrl?: string;
}> {
  const album = await fetchDeezerJson<any>(`/album/${albumId}`, signal);

  let rawTracks: any[] = album?.tracks?.data || [];
  const totalExpected = typeof album?.nb_tracks === 'number' ? album.nb_tracks : rawTracks.length;

  if (totalExpected > rawTracks.length) {
    try {
      const trkData = await fetchDeezerJson<any>(
        `/album/${albumId}/tracks?limit=200`,
        signal
      );
      if (Array.isArray(trkData?.data) && trkData.data.length > rawTracks.length) {
        rawTracks = trkData.data;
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
          score: scoreMatch(entry.title, entry.creator, r.title, r.creator, entry.year, r.year),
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
