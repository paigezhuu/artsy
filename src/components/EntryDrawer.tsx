import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Heart,
  Pencil,
  Trash2,
  Plus,
  Sparkles,
  Loader2,
  Image as ImageIcon,
  Send,
} from 'lucide-react';
import {
  AlbumTrack,
  MEDIA_META,
  MediaEntry,
  RatingScale,
  formatDuration,
  formatRating,
} from '../types';
import {
  fetchTracklistForRelease,
  resolveCoverForEntry,
} from '../services/lookupService';
import { RecommendationPayload } from '../services/cloudService';
import { MediaCover } from './MediaCover';
import { StarRating } from './StarRating';

interface EntryDrawerProps {
  entry: MediaEntry;
  scale: RatingScale;
  readOnly?: boolean;
  onClose: () => void;
  onUpdate: (updated: MediaEntry) => void;
  onEditFull: (entry: MediaEntry) => void;
  onDelete: (id: string) => void;
  onRecommend?: (payload: RecommendationPayload) => void;
}

export const EntryDrawer: React.FC<EntryDrawerProps> = ({
  entry,
  scale,
  readOnly = false,
  onClose,
  onUpdate,
  onEditFull,
  onDelete,
  onRecommend,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newTrackTitle, setNewTrackTitle] = useState('');
  const [loadingTracks, setLoadingTracks] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [loadingCover, setLoadingCover] = useState(false);
  const autoFetchedTrackIds = useRef<Set<string>>(new Set());

  const meta = MEDIA_META[entry.type];
  const isMusic = entry.type === 'music';
  const tracks = entry.tracks || [];

  useEffect(() => {
    setConfirmDelete(false);
    setNewTrackTitle('');
    setTrackError('');
  }, [entry.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleFetchOfficialTracklist = async () => {
    setLoadingTracks(true);
    setTrackError('');
    try {
      const result = await fetchTracklistForRelease({
        title: entry.title,
        creator: entry.creator,
        deezerAlbumId: entry.deezerAlbumId,
        itunesCollectionId: entry.itunesCollectionId,
      });

      if (result.tracks.length === 0) {
        setTrackError('Could not find an official tracklist — add songs manually below.');
        return;
      }

      const existingByTitle = new Map(
        tracks.map((t) => [t.title.toLowerCase().trim(), t])
      );
      const merged = result.tracks.map((t) => {
        const prev = existingByTitle.get(t.title.toLowerCase().trim());
        return prev ? { ...t, rating: prev.rating, favorite: prev.favorite } : t;
      });

      onUpdate({
        ...entry,
        tracks: merged,
        year: entry.year ?? result.year ?? null,
        coverUrl: entry.coverUrl || result.coverUrl,
        deezerAlbumId: result.deezerAlbumId ?? entry.deezerAlbumId,
        itunesCollectionId: result.itunesCollectionId ?? entry.itunesCollectionId,
      });
    } catch {
      setTrackError('Tracklist lookup failed right now — try again or add songs manually.');
    } finally {
      setLoadingTracks(false);
    }
  };

  useEffect(() => {
    if (
      !readOnly &&
      isMusic &&
      tracks.length === 0 &&
      !autoFetchedTrackIds.current.has(entry.id)
    ) {
      autoFetchedTrackIds.current.add(entry.id);
      handleFetchOfficialTracklist();
    }
  }, [entry.id, isMusic, tracks.length, readOnly]);

  const trackStats = useMemo(() => {
    const rated = tracks.filter((t) => t.rating !== null);
    if (rated.length === 0) return { avg: null, ratedCount: 0 };
    const sum = rated.reduce((acc, t) => acc + (t.rating || 0), 0);
    return { avg: sum / rated.length, ratedCount: rated.length };
  }, [tracks]);

  const handleUpdateTrack = (trackId: string, patch: Partial<AlbumTrack>) => {
    const nextTracks = tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t));
    onUpdate({ ...entry, tracks: nextTracks });
  };

  const handleDeleteTrack = (trackId: string) => {
    const nextTracks = tracks
      .filter((t) => t.id !== trackId)
      .map((t, idx) => ({ ...t, number: idx + 1 }));
    onUpdate({ ...entry, tracks: nextTracks });
  };

  const handleAddTrack = () => {
    const trimmed = newTrackTitle.trim();
    if (!trimmed) return;
    const nextTrack: AlbumTrack = {
      id: `trk-${Date.now()}`,
      number: tracks.length + 1,
      title: trimmed,
      rating: null,
      favorite: false,
    };
    onUpdate({ ...entry, tracks: [...tracks, nextTrack] });
    setNewTrackTitle('');
  };

  const handleFetchCover = async () => {
    setLoadingCover(true);
    try {
      const resolved = await resolveCoverForEntry(entry);
      if (resolved.coverUrl) {
        onUpdate({
          ...entry,
          coverUrl: resolved.coverUrl,
          deezerAlbumId: resolved.deezerAlbumId ?? entry.deezerAlbumId,
          itunesCollectionId: resolved.itunesCollectionId ?? entry.itunesCollectionId,
        });
      }
    } finally {
      setLoadingCover(false);
    }
  };

  const applyTrackAverageToAlbum = () => {
    if (trackStats.avg === null) return;
    const rounded = Math.round(trackStats.avg * 2) / 2;
    onUpdate({ ...entry, rating: Math.max(0.5, Math.min(5, rounded)) });
  };

  return (
    <div className="backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <span className={`medium-tag ${entry.type}`}>{meta.label}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {onRecommend && (
              <button
                type="button"
                className="icon-btn"
                title="Recommend to a friend"
                onClick={() =>
                  onRecommend({
                    mediaType: entry.type,
                    isSong: false,
                    title: entry.title,
                    creator: entry.creator,
                    year: entry.year,
                    coverUrl: entry.coverUrl || null,
                    coverSeed: entry.coverSeed,
                    deezerAlbumId: entry.deezerAlbumId ?? null,
                    itunesCollectionId: entry.itunesCollectionId ?? null,
                  })
                }
              >
                <Send size={13} />
                Recommend
              </button>
            )}
            {!readOnly ? (
              <button
                type="button"
                className="icon-btn"
                onClick={() => onUpdate({ ...entry, favorite: !entry.favorite })}
                style={{
                  color: entry.favorite ? 'var(--heart-fill)' : undefined,
                  borderColor: entry.favorite
                    ? 'color-mix(in srgb, var(--heart-fill) 40%, transparent)'
                    : undefined,
                }}
              >
                <Heart size={14} fill={entry.favorite ? 'currentColor' : 'none'} />
                Favorite
              </button>
            ) : entry.favorite ? (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: '0.78rem',
                  color: 'var(--heart-fill)',
                }}
              >
                <Heart size={13} fill="currentColor" /> Favorite
              </span>
            ) : null}
            <button
              type="button"
              className="icon-btn square"
              aria-label="Close detail panel"
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="drawer-body">
          {/* Hero */}
          <div className="drawer-hero">
            <div>
              <MediaCover entry={entry} />
              {!readOnly && (
                <button
                  type="button"
                  className="quick-step-btn"
                  style={{
                    width: '100%',
                    marginTop: 8,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                  }}
                  onClick={handleFetchCover}
                  disabled={loadingCover}
                >
                  {loadingCover ? (
                    <Loader2 size={12} className="spin" />
                  ) : (
                    <ImageIcon size={12} />
                  )}
                  {entry.coverUrl ? 'Refresh Cover' : 'Fetch Cover'}
                </button>
              )}
            </div>

            <div>
              <h2 className="drawer-title">{entry.title}</h2>
              <div className="drawer-creator">{entry.creator}</div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 10,
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.75rem',
                  color: 'var(--ink-muted)',
                }}
              >
                {entry.year && <span>{entry.year}</span>}
                {entry.type === 'tv' && entry.subtitleMeta ? (
                  <span>· {entry.subtitleMeta}</span>
                ) : null}
                {isMusic && tracks.length > 0 ? (
                  <span>
                    · {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Interactive Overall Rating */}
          <div className="drawer-card-box">
            <span className="drawer-section-label">
              {isMusic ? 'Overall Rating' : readOnly ? 'Rating' : 'Your Rating'}
            </span>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <StarRating
                value={entry.rating}
                scale={scale}
                size={22}
                onChange={readOnly ? undefined : (val) => onUpdate({ ...entry, rating: val })}
              />
              {!readOnly && entry.rating !== null && (
                <button
                  type="button"
                  onClick={() => onUpdate({ ...entry, rating: null })}
                  style={{
                    background: 'none',
                    border: 'none',
                    fontSize: '0.76rem',
                    color: 'var(--ink-muted)',
                    textDecoration: 'underline',
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Complete Tracklist — Rate Every Individual Song out of 5 Stars */}
          {isMusic && (
            <div>
              <div className="tracklist-header">
                <div>
                  <span className="drawer-section-label" style={{ marginBottom: 2 }}>
                    Songs ({tracks.length})
                  </span>
                  {trackStats.avg !== null && (
                    <div
                      style={{
                        fontSize: '0.76rem',
                        color: 'var(--ink-secondary)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <span>
                        Song avg:{' '}
                        <strong style={{ fontFamily: 'var(--font-mono)' }}>
                          {formatRating(trackStats.avg, scale)}
                        </strong>{' '}
                        ({trackStats.ratedCount}/{tracks.length} rated)
                      </span>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={applyTrackAverageToAlbum}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            fontSize: '0.74rem',
                            color: 'var(--accent-music)',
                            textDecoration: 'underline',
                          }}
                        >
                          Apply overall
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {!readOnly && (
                  <button
                    type="button"
                    className="quick-step-btn"
                    onClick={handleFetchOfficialTracklist}
                    disabled={loadingTracks}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  >
                    {loadingTracks ? (
                      <Loader2 size={12} className="spin" />
                    ) : (
                      <Sparkles size={12} />
                    )}
                    {tracks.length > 0 ? 'Sync Songs' : 'Load Songs'}
                  </button>
                )}
              </div>

              {trackError && (
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginBottom: 8 }}>
                  {trackError}
                </div>
              )}

              {loadingTracks && tracks.length === 0 ? (
                <div
                  className="drawer-card-box"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    fontSize: '0.82rem',
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <Loader2 size={14} className="spin" /> Loading tracklist...
                </div>
              ) : tracks.length > 0 ? (
                <div className="tracklist-rows">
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
                        onChange={
                          readOnly
                            ? undefined
                            : (val) => handleUpdateTrack(track.id, { rating: val })
                        }
                      />

                      {onRecommend ? (
                        <button
                          type="button"
                          className="track-icon-btn"
                          title={`Recommend "${track.title}" to a friend`}
                          aria-label={`Recommend ${track.title}`}
                          onClick={() =>
                            onRecommend({
                              mediaType: 'music',
                              isSong: true,
                              title: track.title,
                              creator: entry.creator,
                              albumTitle: entry.title,
                              year: entry.year,
                              coverUrl: entry.coverUrl || null,
                              coverSeed: entry.coverSeed,
                              deezerAlbumId: entry.deezerAlbumId ?? null,
                              itunesCollectionId: entry.itunesCollectionId ?? null,
                            })
                          }
                        >
                          <Send size={12} />
                        </button>
                      ) : (
                        <span />
                      )}

                      {!readOnly ? (
                        <>
                          <button
                            type="button"
                            className={`track-icon-btn ${track.favorite ? 'fav' : ''}`}
                            aria-label={`Favorite ${track.title}`}
                            onClick={() =>
                              handleUpdateTrack(track.id, { favorite: !track.favorite })
                            }
                          >
                            <Heart size={13} fill={track.favorite ? 'currentColor' : 'none'} />
                          </button>

                          <button
                            type="button"
                            className="track-icon-btn"
                            aria-label={`Remove ${track.title}`}
                            onClick={() => handleDeleteTrack(track.id)}
                          >
                            <X size={13} />
                          </button>
                        </>
                      ) : (
                        <>
                          <span style={{ color: track.favorite ? 'var(--heart-fill)' : 'transparent', display: 'grid', placeItems: 'center' }}>
                            <Heart size={13} fill={track.favorite ? 'currentColor' : 'none'} />
                          </span>
                          <span />
                        </>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  className="drawer-card-box"
                  style={{ textAlign: 'center', fontSize: '0.82rem', color: 'var(--ink-muted)' }}
                >
                  {readOnly
                    ? 'No tracklist available for this release.'
                    : 'No songs loaded yet. Click Load Songs or add one below.'}
                </div>
              )}

              {!readOnly && (
                <div className="track-add-row">
                  <input
                    className="field-input"
                    style={{ padding: '7px 10px', fontSize: '0.83rem' }}
                    placeholder="Add a song..."
                    value={newTrackTitle}
                    onChange={(e) => setNewTrackTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTrack();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ height: 34, flexShrink: 0 }}
                    onClick={handleAddTrack}
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Review / Notes */}
          {(!readOnly || entry.notes) && (
            <div>
              <span className="drawer-section-label">Notes</span>
              {readOnly ? (
                <div className="drawer-card-box" style={{ fontSize: '0.9rem', lineHeight: 1.6 }}>
                  {entry.notes}
                </div>
              ) : (
                <textarea
                  className="drawer-notes-textarea"
                  placeholder="Write your own notes or thoughts..."
                  value={entry.notes}
                  onChange={(e) => onUpdate({ ...entry, notes: e.target.value })}
                />
              )}
            </div>
          )}
        </div>

        {!readOnly && (
          <div className="drawer-footer">
            {!confirmDelete ? (
              <button
                type="button"
                className="danger-btn"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={14} /> Delete
              </button>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="danger-btn"
                  style={{
                    background: 'var(--heart-fill)',
                    color: '#fff',
                    borderColor: 'var(--heart-fill)',
                  }}
                  onClick={() => onDelete(entry.id)}
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </button>
              </div>
            )}

            <button
              type="button"
              className="primary-btn"
              onClick={() => onEditFull(entry)}
            >
              <Pencil size={14} /> Edit
            </button>
          </div>
        )}
      </aside>
    </div>
  );
};
