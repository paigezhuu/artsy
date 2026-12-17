import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  BookOpen,
  Disc3,
  Film,
  Tv,
  Search,
  Loader2,
  Heart,
  Upload,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  AlbumTrack,
  LookupResult,
  MEDIA_META,
  MediaEntry,
  MediaType,
  RatingScale,
  formatDuration,
  formatRating,
} from '../types';
import { fetchTracklistForRelease, searchMediaOnline } from '../services/lookupService';
import { RecommendationRecord } from '../services/cloudService';
import { MediaCover } from './MediaCover';
import { StarRating } from './StarRating';

interface EntryModalProps {
  initialEntry?: MediaEntry | null;
  prefillRec?: RecommendationRecord | null;
  defaultType?: MediaType;
  scale: RatingScale;
  onClose: () => void;
  onSave: (entry: MediaEntry) => void;
}

const MEDIUMS: { type: MediaType; label: string; icon: React.ReactNode }[] = [
  { type: 'book', label: 'Book', icon: <BookOpen size={17} /> },
  { type: 'music', label: 'Album / EP', icon: <Disc3 size={17} /> },
  { type: 'movie', label: 'Movie', icon: <Film size={17} /> },
  { type: 'tv', label: 'TV Show', icon: <Tv size={17} /> },
];

export const EntryModal: React.FC<EntryModalProps> = ({
  initialEntry,
  prefillRec,
  defaultType = 'book',
  scale,
  onClose,
  onSave,
}) => {
  const isEditing = Boolean(initialEntry);

  const [type, setType] = useState<MediaType>(
    initialEntry?.type || prefillRec?.mediaType || defaultType
  );
  const [title, setTitle] = useState(
    initialEntry?.title ||
      (prefillRec ? (prefillRec.isSong && prefillRec.albumTitle ? prefillRec.albumTitle : prefillRec.title) : '')
  );
  const [creator, setCreator] = useState(
    initialEntry?.creator || prefillRec?.creator || ''
  );
  const [year, setYear] = useState<number | null>(
    initialEntry?.year ?? prefillRec?.year ?? null
  );
  const [rating, setRating] = useState<number | null>(initialEntry?.rating ?? null);
  const [favorite, setFavorite] = useState(initialEntry?.favorite || false);
  const [coverUrl, setCoverUrl] = useState(
    initialEntry?.coverUrl || prefillRec?.coverUrl || ''
  );
  const [notes, setNotes] = useState(initialEntry?.notes || '');
  const [subtitleMeta, setSubtitleMeta] = useState(initialEntry?.subtitleMeta || '');

  // Music release tracklist (auto-populated from search)
  const [tracks, setTracks] = useState<AlbumTrack[]>(initialEntry?.tracks || []);
  const [deezerAlbumId, setDeezerAlbumId] = useState<number | undefined>(
    initialEntry?.deezerAlbumId ?? prefillRec?.deezerAlbumId ?? undefined
  );
  const [itunesCollectionId, setItunesCollectionId] = useState<number | undefined>(
    initialEntry?.itunesCollectionId ?? prefillRec?.itunesCollectionId ?? undefined
  );
  const [fetchingTracks, setFetchingTracks] = useState(false);

  // Auto-load tracklist when pre-filling from a music/song recommendation
  useEffect(() => {
    if (!prefillRec || prefillRec.mediaType !== 'music' || initialEntry) return;
    let active = true;
    const albumName = prefillRec.isSong && prefillRec.albumTitle ? prefillRec.albumTitle : prefillRec.title;
    setFetchingTracks(true);
    fetchTracklistForRelease({
      title: albumName,
      creator: prefillRec.creator,
      deezerAlbumId: prefillRec.deezerAlbumId ?? undefined,
      itunesCollectionId: prefillRec.itunesCollectionId ?? undefined,
    })
      .then((details) => {
        if (!active) return;
        setTracks(details.tracks);
        if (details.year && !prefillRec.year) setYear(details.year);
        if (details.coverUrl && !prefillRec.coverUrl) setCoverUrl(details.coverUrl);
        if (details.deezerAlbumId) setDeezerAlbumId(details.deezerAlbumId);
        if (details.itunesCollectionId) setItunesCollectionId(details.itunesCollectionId);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setFetchingTracks(false);
      });
    return () => {
      active = false;
    };
  }, [prefillRec, initialEntry]);

  // Search state
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupResults, setLookupResults] = useState<LookupResult[]>([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [showManual, setShowManual] = useState(isEditing);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const meta = MEDIA_META[type];
  const isMusic = type === 'music';
  const hasSelection = Boolean(title.trim());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const runSearch = async (queryText: string, searchType: MediaType) => {
    const trimmed = queryText.trim();
    if (!trimmed) {
      setLookupResults([]);
      setLookupError('');
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLookupLoading(true);
    setLookupError('');
    try {
      const results = await searchMediaOnline(searchType, trimmed, ctrl.signal);
      setLookupResults(results);
      if (results.length === 0) {
        setLookupError('No matches found — you can enter it manually below.');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setLookupError('Search unavailable right now — you can enter it manually below.');
      }
    } finally {
      setLookupLoading(false);
    }
  };

  useEffect(() => {
    if (!lookupQuery.trim() || lookupQuery.trim().length < 2) {
      setLookupResults([]);
      setLookupError('');
      return;
    }
    const timer = window.setTimeout(() => {
      runSearch(lookupQuery, type);
    }, 380);
    return () => window.clearTimeout(timer);
  }, [lookupQuery, type]);

  const applyLookup = async (item: LookupResult) => {
    setTitle(item.title);
    setCreator(item.creator);
    setYear(item.year);
    setCoverUrl(item.coverUrl || '');
    setSubtitleMeta(item.subtitleMeta || '');
    setLookupResults([]);
    setLookupQuery('');
    setShowManual(false);

    if (item.type === 'music' && (item.deezerAlbumId || item.itunesCollectionId)) {
      setDeezerAlbumId(item.deezerAlbumId);
      setItunesCollectionId(item.itunesCollectionId);
      setFetchingTracks(true);
      setTracks([]);
      try {
        const details = await fetchTracklistForRelease({
          title: item.title,
          creator: item.creator,
          deezerAlbumId: item.deezerAlbumId,
          itunesCollectionId: item.itunesCollectionId,
        });
        setTracks(details.tracks);
        if (details.year && !item.year) setYear(details.year);
        if (details.coverUrl && !item.coverUrl) setCoverUrl(details.coverUrl);
      } catch {
        // User can retry from drawer
      } finally {
        setFetchingTracks(false);
      }
    } else {
      setTracks([]);
      setDeezerAlbumId(undefined);
      setItunesCollectionId(undefined);
    }
  };

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 480;
        const scaleFactor = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scaleFactor);
        canvas.height = Math.round(img.height * scaleFactor);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setCoverUrl(canvas.toDataURL('image/jpeg', 0.82));
        }
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const ratedTracks = tracks.filter((t) => t.rating !== null);
  const trackAvg =
    ratedTracks.length > 0
      ? ratedTracks.reduce((sum, t) => sum + (t.rating || 0), 0) / ratedTracks.length
      : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const entry: MediaEntry = {
      id: initialEntry?.id || `${type}-${Date.now()}`,
      type,
      title: title.trim(),
      creator: creator.trim() || 'Unknown',
      year,
      rating,
      favorite,
      addedAt: initialEntry?.addedAt ?? Date.now(),
      coverUrl: coverUrl.trim() || undefined,
      coverSeed: initialEntry?.coverSeed ?? Math.floor(Math.random() * 1000) + 1,
      notes: notes.trim(),
      subtitleMeta: subtitleMeta.trim() || undefined,
      ...(isMusic
        ? {
            tracks,
            deezerAlbumId,
            itunesCollectionId,
          }
        : {}),
    };

    onSave(entry);
  };

  const lookupPlaceholder =
    type === 'book'
      ? 'Search for a book (e.g. "Piranesi", "Fourth Wing")...'
      : type === 'music'
        ? 'Search for an album, EP, or single release (loads every song)...'
        : type === 'movie'
          ? 'Search for a movie (e.g. "Past Lives", "Parasite")...'
          : 'Search for a TV show (e.g. "Severance", "Succession")...';

  return (
    <div className="backdrop centered" onClick={onClose} role="dialog" aria-modal="true">
      <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <div className="modal-header">
          <h2>{isEditing ? `Edit ${meta.label}` : 'Add to Coda'}</h2>
          <button
            type="button"
            className="icon-btn square"
            aria-label="Close modal"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Medium Picker */}
          {!isEditing && (
            <div className="medium-picker">
              {MEDIUMS.map((m) => (
                <button
                  key={m.type}
                  type="button"
                  className={`medium-choice ${type === m.type ? 'active' : ''}`}
                  onClick={() => {
                    setType(m.type);
                    setLookupResults([]);
                    setLookupError('');
                  }}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
          )}

          {/* Search-First Bar */}
          <div className="lookup-box">
            <div className="lookup-input-row">
              <input
                type="text"
                className="field-input"
                placeholder={lookupPlaceholder}
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    runSearch(lookupQuery, type);
                  }
                }}
                autoFocus={!isEditing}
              />
              <button
                type="button"
                className="primary-btn"
                style={{ height: 38, flexShrink: 0 }}
                onClick={() => runSearch(lookupQuery, type)}
                disabled={lookupLoading}
              >
                {lookupLoading ? <Loader2 size={14} className="spin" /> : <Search size={14} />}
                Search
              </button>
            </div>

            {lookupError && (
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{lookupError}</div>
            )}

            {lookupResults.length > 0 && (
              <div className="lookup-results">
                {lookupResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    className="lookup-item"
                    onClick={() => applyLookup(res)}
                  >
                    {res.coverUrl ? (
                      <img
                        src={res.coverUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className={`lookup-thumb ${res.type === 'music' ? 'square' : ''}`}
                      />
                    ) : (
                      <div className={`lookup-thumb ${res.type === 'music' ? 'square' : ''}`} />
                    )}
                    <div className="lookup-info">
                      <div className="lookup-title">{res.title}</div>
                      <div className="lookup-sub">
                        {res.creator}
                        {res.releaseType ? ` · ${res.releaseType}` : ''}
                        {res.year ? ` · ${res.year}` : ''}
                        {res.trackCount
                          ? ` · ${res.trackCount} ${res.trackCount === 1 ? 'song' : 'songs'}`
                          : ''}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Auto-Generated Preview Card */}
          {hasSelection && (
            <div className="selected-preview-card">
              <div className="selected-preview-thumb">
                <MediaCover
                  entry={{
                    title,
                    creator,
                    year,
                    type,
                    coverUrl: coverUrl || undefined,
                    coverSeed: initialEntry?.coverSeed ?? 17,
                    subtitleMeta,
                  }}
                  compact
                />
              </div>
              <div className="selected-preview-body">
                <div className="selected-preview-title">{title}</div>
                <div className="selected-preview-sub">
                  {creator}
                  {year ? ` · ${year}` : ''}
                  {type === 'tv' && subtitleMeta ? ` · ${subtitleMeta}` : ''}
                </div>
              </div>
              <button
                type="button"
                className="quick-step-btn"
                onClick={() => setShowManual((v) => !v)}
              >
                {showManual ? 'Hide' : 'Edit info'}
              </button>
            </div>
          )}

          {/* Optional Manual Override Disclosure */}
          {!hasSelection && (
            <button
              type="button"
              onClick={() => setShowManual((v) => !v)}
              style={{
                alignSelf: 'flex-start',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                background: 'none',
                border: 'none',
                padding: 0,
                fontSize: '0.78rem',
                color: 'var(--ink-muted)',
              }}
            >
              {showManual ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              Or enter title manually
            </button>
          )}

          {showManual && (
            <div
              className="drawer-card-box"
              style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <div className="form-row-2">
                <div className="field-group">
                  <label className="field-label">Title *</label>
                  <input
                    required
                    className="field-input"
                    placeholder="Title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">{meta.creatorLabel}</label>
                  <input
                    className="field-input"
                    placeholder={meta.creatorLabel}
                    value={creator}
                    onChange={(e) => setCreator(e.target.value)}
                  />
                </div>
              </div>
              <div className="field-group">
                <label className="field-label">Cover Artwork URL or Upload</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="field-input"
                    placeholder="https://..."
                    value={coverUrl}
                    onChange={(e) => setCoverUrl(e.target.value)}
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleCoverUpload}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ height: 38, flexShrink: 0 }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={14} /> Upload
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Overall Rating & Favorite */}
          <div
            className="drawer-card-box"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div>
              <span className="drawer-section-label" style={{ marginBottom: 4 }}>
                {isMusic ? 'Overall Rating' : 'Rating'}
              </span>
              <StarRating value={rating} scale={scale} size={22} onChange={setRating} />
            </div>

            <button
              type="button"
              className={`filter-pill ${favorite ? 'active' : ''}`}
              onClick={() => setFavorite(!favorite)}
              style={
                favorite
                  ? {
                      background: 'var(--heart-fill)',
                      borderColor: 'var(--heart-fill)',
                      color: '#fff',
                    }
                  : undefined
              }
            >
              <Heart size={13} fill={favorite ? 'currentColor' : 'none'} />
              {favorite ? 'Favorited' : 'Favorite'}
            </button>
          </div>

          {/* Loaded Tracklist — Rate Every Song Out of 5 Stars */}
          {isMusic && (fetchingTracks || tracks.length > 0) && (
            <div>
              <div className="tracklist-header">
                <span className="drawer-section-label" style={{ margin: 0 }}>
                  {fetchingTracks
                    ? 'Loading all songs...'
                    : `Songs (${tracks.length}) — rate each out of 5 stars`}
                </span>
                {trackAvg !== null && (
                  <button
                    type="button"
                    className="quick-step-btn"
                    onClick={() => setRating(Math.round(trackAvg * 2) / 2)}
                  >
                    Avg {formatRating(trackAvg, scale)} · Apply overall
                  </button>
                )}
              </div>

              {fetchingTracks ? (
                <div
                  className="drawer-card-box"
                  style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem' }}
                >
                  <Loader2 size={14} className="spin" /> Fetching complete tracklist...
                </div>
              ) : (
                <div className="tracklist-rows" style={{ maxHeight: 220, overflowY: 'auto' }}>
                  {tracks.map((track) => (
                    <div key={track.id} className="track-row">
                      <span className="track-num">{String(track.number).padStart(2, '0')}</span>
                      <div className="track-title-wrap">
                        <span className="track-title" title={track.title}>
                          {track.title}
                        </span>
                        {track.durationSec ? (
                          <span className="track-dur">{formatDuration(track.durationSec)}</span>
                        ) : null}
                      </div>
                      <StarRating
                        value={track.rating}
                        scale="stars"
                        size={13}
                        showValue={false}
                        onChange={(val) =>
                          setTracks((prev) =>
                            prev.map((t) => (t.id === track.id ? { ...t, rating: val } : t))
                          )
                        }
                      />
                      <button
                        type="button"
                        className={`track-icon-btn ${track.favorite ? 'fav' : ''}`}
                        onClick={() =>
                          setTracks((prev) =>
                            prev.map((t) =>
                              t.id === track.id ? { ...t, favorite: !t.favorite } : t
                            )
                          )
                        }
                        aria-label={`Favorite ${track.title}`}
                      >
                        <Heart size={13} fill={track.favorite ? 'currentColor' : 'none'} />
                      </button>
                      <span />
                      <span />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Optional Notes */}
          <div className="field-group">
            <label className="field-label">Notes (optional)</label>
            <textarea
              rows={2}
              className="field-textarea"
              placeholder="Write your own thoughts..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="icon-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-btn" disabled={!title.trim()}>
            {isEditing ? 'Save Changes' : `Add ${meta.label}`}
          </button>
        </div>
      </form>
    </div>
  );
};
