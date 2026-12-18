import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Disc3,
  Film,
  Link2,
  Loader2,
  Music,
  Search,
  Send,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import {
  MEDIA_META,
  MediaEntry,
  RatingScale,
  formatRating,
} from '../types';
import {
  AttachedPostMedia,
  FeedMediaFocus,
  createFeedPost,
} from '../services/cloudService';
import { searchMediaOnline, searchSongsOnline } from '../services/lookupService';
import { MediaCover } from './MediaCover';

interface PostComposerModalProps {
  currentUid: string;
  entries: MediaEntry[];
  scale: RatingScale;
  onClose: () => void;
  onPublished: (message: string) => void;
}

type ComposerKind = 'post' | 'rec_request';
type LinkSearchKind = 'book' | 'song' | 'music' | 'movie' | 'tv';
type LinkTab = 'search' | 'shelf';

const MEDIA_FOCUS_OPTIONS: { value: FeedMediaFocus; label: string }[] = [
  { value: 'any', label: 'Any' },
  { value: 'book', label: 'Books' },
  { value: 'music', label: 'Music' },
  { value: 'movie', label: 'Movies' },
  { value: 'tv', label: 'TV Shows' },
];

const LINK_SEARCH_KINDS: {
  value: LinkSearchKind;
  label: string;
  placeholder: string;
  icon: React.ReactNode;
}[] = [
  { value: 'book', label: 'Book', placeholder: 'Search books or authors...', icon: <BookOpen size={12} /> },
  { value: 'song', label: 'Song', placeholder: 'Search songs or artists...', icon: <Music size={12} /> },
  { value: 'music', label: 'Album', placeholder: 'Search albums or EPs...', icon: <Disc3 size={12} /> },
  { value: 'movie', label: 'Movie', placeholder: 'Search movies...', icon: <Film size={12} /> },
  { value: 'tv', label: 'TV Show', placeholder: 'Search TV shows...', icon: <Tv size={12} /> },
];

const MAX_LINKED_MEDIA = 4;

function seedFromString(input: string): number {
  let hash = 7;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) % 997;
  }
  return Math.max(1, hash);
}

function mediaKey(item: AttachedPostMedia): string {
  return `${item.type}::${item.isSong ? 'song' : 'work'}::${item.title.toLowerCase()}::${item.creator.toLowerCase()}`;
}

export const PostComposerModal: React.FC<PostComposerModalProps> = ({
  currentUid,
  entries,
  scale,
  onClose,
  onPublished,
}) => {
  const [composerKind, setComposerKind] = useState<ComposerKind>('post');
  const [mediaFocus, setMediaFocus] = useState<FeedMediaFocus>('any');
  const [postText, setPostText] = useState('');
  const [linkedMedia, setLinkedMedia] = useState<AttachedPostMedia[]>([]);

  const [linkerOpen, setLinkerOpen] = useState(false);
  const [linkerTab, setLinkerTab] = useState<LinkTab>('search');
  const [linkSearchKind, setLinkSearchKind] = useState<LinkSearchKind>('book');
  const [linkQuery, setLinkQuery] = useState('');
  const [searchResults, setSearchResults] = useState<AttachedPostMedia[]>([]);
  const [searchingCatalog, setSearchingCatalog] = useState(false);
  const [shelfFilterQuery, setShelfFilterQuery] = useState('');

  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!linkerOpen || linkerTab !== 'search') return;
    const trimmed = linkQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearchingCatalog(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchingCatalog(true);
      try {
        if (linkSearchKind === 'song') {
          const songs = await searchSongsOnline(trimmed, controller.signal);
          if (!controller.signal.aborted) {
            setSearchResults(
              songs.map((s) => ({
                type: 'music',
                isSong: true,
                title: s.title,
                creator: s.creator,
                albumTitle: s.albumTitle || null,
                year: s.year,
                rating: null,
                coverUrl: s.coverUrl || null,
                coverSeed: seedFromString(`${s.title}-${s.creator}`),
                deezerAlbumId: s.deezerAlbumId ?? null,
                itunesCollectionId: s.itunesCollectionId ?? null,
              }))
            );
          }
        } else {
          const items = await searchMediaOnline(
            linkSearchKind,
            trimmed,
            controller.signal
          );
          if (!controller.signal.aborted) {
            setSearchResults(
              items.map((r) => ({
                type: r.type,
                isSong: false,
                title: r.title,
                creator: r.creator,
                albumTitle: null,
                year: r.year,
                rating: null,
                coverUrl: r.coverUrl || null,
                coverSeed: seedFromString(`${r.title}-${r.creator}`),
                deezerAlbumId: r.deezerAlbumId ?? null,
                itunesCollectionId: r.itunesCollectionId ?? null,
              }))
            );
          }
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.error('Catalog search failed:', err);
          setSearchResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearchingCatalog(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [linkerOpen, linkerTab, linkSearchKind, linkQuery]);

  const shelfLinkCandidates = useMemo<AttachedPostMedia[]>(() => {
    const q = shelfFilterQuery.trim().toLowerCase();
    const list: AttachedPostMedia[] = [];

    for (const e of entries) {
      const entryMatches =
        !q ||
        e.title.toLowerCase().includes(q) ||
        e.creator.toLowerCase().includes(q) ||
        MEDIA_META[e.type].label.toLowerCase().includes(q);

      if (entryMatches) {
        list.push({
          type: e.type,
          isSong: false,
          title: e.title,
          creator: e.creator,
          albumTitle: null,
          year: e.year,
          rating: e.rating,
          coverUrl: e.coverUrl || null,
          coverSeed: e.coverSeed,
          deezerAlbumId: e.deezerAlbumId ?? null,
          itunesCollectionId: e.itunesCollectionId ?? null,
        });
      }

      if (e.type === 'music' && e.tracks && e.tracks.length > 0) {
        for (const t of e.tracks) {
          const trackMatches = q
            ? t.title.toLowerCase().includes(q) ||
              e.creator.toLowerCase().includes(q) ||
              e.title.toLowerCase().includes(q)
            : Boolean(t.favorite || t.rating !== null);
          if (trackMatches) {
            list.push({
              type: 'music',
              isSong: true,
              title: t.title,
              creator: e.creator,
              albumTitle: e.title,
              year: e.year,
              rating: t.rating,
              coverUrl: e.coverUrl || null,
              coverSeed: e.coverSeed,
              deezerAlbumId: e.deezerAlbumId ?? null,
              itunesCollectionId: e.itunesCollectionId ?? null,
            });
          }
        }
      }
    }

    return list.slice(0, 30);
  }, [entries, shelfFilterQuery]);

  const linkedKeys = useMemo(
    () => new Set(linkedMedia.map(mediaKey)),
    [linkedMedia]
  );

  const handleToggleLinkMedia = (item: AttachedPostMedia) => {
    const key = mediaKey(item);
    if (linkedKeys.has(key)) {
      setLinkedMedia((prev) => prev.filter((x) => mediaKey(x) !== key));
      setError(null);
      return;
    }
    if (linkedMedia.length >= MAX_LINKED_MEDIA) {
      setError(`You can link up to ${MAX_LINKED_MEDIA} items per post.`);
      return;
    }
    setError(null);
    setLinkedMedia((prev) => [...prev, item]);
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = postText.trim();
    if (!clean) return;

    setPosting(true);
    setError(null);
    try {
      await createFeedPost({
        authorUid: currentUid,
        kind: composerKind,
        mediaFocus: composerKind === 'rec_request' ? mediaFocus : 'any',
        text: clean,
        linkedMedia,
      });
      onPublished(
        composerKind === 'rec_request'
          ? 'Recommendation request shared with your friends'
          : 'Shared to your friends feed'
      );
      onClose();
    } catch (err) {
      console.error('Create post failed:', err);
      setError('Could not publish post right now. Please try again.');
    } finally {
      setPosting(false);
    }
  };

  const activeSearchMeta =
    LINK_SEARCH_KINDS.find((k) => k.value === linkSearchKind) || LINK_SEARCH_KINDS[0];

  return (
    <div className="backdrop centered" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="modal-card"
        style={{ maxWidth: 580 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2>{composerKind === 'rec_request' ? 'Ask Friends for Recs' : 'New Post'}</h2>
          </div>
          <button
            type="button"
            className="icon-btn square"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handlePublish} className="modal-body" style={{ gap: 14 }}>
          <div className="feed-composer-top">
            <div className="music-subtoggle" role="tablist" aria-label="Post type">
              <button
                type="button"
                role="tab"
                aria-selected={composerKind === 'post'}
                className={composerKind === 'post' ? 'active' : ''}
                onClick={() => setComposerKind('post')}
              >
                Post
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={composerKind === 'rec_request'}
                className={composerKind === 'rec_request' ? 'active' : ''}
                onClick={() => setComposerKind('rec_request')}
              >
                Ask for Recs
              </button>
            </div>

            {composerKind === 'rec_request' && (
              <div className="feed-focus-pills">
                {MEDIA_FOCUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`filter-pill ${mediaFocus === opt.value ? 'active' : ''}`}
                    onClick={() => setMediaFocus(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <textarea
            className="field-textarea feed-composer-textarea"
            rows={4}
            placeholder={
              composerKind === 'rec_request'
                ? 'Ask your friends for recommendations — link a book, song, movie, or show as a reference...'
                : 'Share what you are reading, watching, or listening to with your friends...'
            }
            value={postText}
            onChange={(e) => setPostText(e.target.value)}
            maxLength={1500}
            disabled={posting}
            autoFocus
          />

          {/* Linked Media Preview */}
          {linkedMedia.length > 0 && (
            <div className="feed-linked-draft-list">
              {linkedMedia.map((item) => {
                const key = mediaKey(item);
                return (
                  <div key={key} className="feed-attached-preview">
                    <div style={{ width: 38, flexShrink: 0 }}>
                      <MediaCover
                        entry={{
                          title: item.albumTitle || item.title,
                          creator: item.creator,
                          year: item.year,
                          type: item.type,
                          coverUrl: item.coverUrl || undefined,
                          coverSeed: item.coverSeed,
                        }}
                        compact
                        forceAspect="portrait"
                      />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className={`medium-tag ${item.type}`}>
                          {item.isSong && <Music size={10} />}
                          {item.isSong ? 'Song' : MEDIA_META[item.type].label}
                        </span>
                        {item.rating !== null && (
                          <span className="feed-attached-rating">
                            {formatRating(item.rating, scale)}
                            {scale === 'ten' ? '/10' : '★'}
                          </span>
                        )}
                      </div>
                      <div className="feed-attached-title">{item.title}</div>
                      <div className="feed-attached-sub">
                        {item.creator}
                        {item.isSong && item.albumTitle ? ` · ${item.albumTitle}` : ''}
                        {item.year ? ` · ${item.year}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="track-icon-btn"
                      title="Remove linked media"
                      onClick={() =>
                        setLinkedMedia((prev) =>
                          prev.filter((x) => mediaKey(x) !== key)
                        )
                      }
                    >
                      <X size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Media Linker */}
          {linkerOpen && (
            <div className="feed-attach-picker">
              <div className="feed-linker-top">
                <div className="music-subtoggle" role="tablist" aria-label="Media source">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={linkerTab === 'search'}
                    className={linkerTab === 'search' ? 'active' : ''}
                    onClick={() => setLinkerTab('search')}
                  >
                    Search Catalog
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={linkerTab === 'shelf'}
                    className={linkerTab === 'shelf' ? 'active' : ''}
                    onClick={() => setLinkerTab('shelf')}
                  >
                    My Shelf ({entries.length})
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="feed-count-label">
                    {linkedMedia.length}/{MAX_LINKED_MEDIA} linked
                  </span>
                  <button
                    type="button"
                    className="track-icon-btn"
                    onClick={() => setLinkerOpen(false)}
                    aria-label="Close media linker"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              {linkerTab === 'search' ? (
                <>
                  <div className="feed-linker-kinds">
                    {LINK_SEARCH_KINDS.map((k) => (
                      <button
                        key={k.value}
                        type="button"
                        className={`filter-pill ${linkSearchKind === k.value ? 'active' : ''}`}
                        onClick={() => {
                          setLinkSearchKind(k.value);
                          setSearchResults([]);
                        }}
                      >
                        {k.icon}
                        {k.label}
                      </button>
                    ))}
                  </div>

                  <div className="feed-linker-search-wrap">
                    <Search size={14} className="feed-linker-search-icon" />
                    <input
                      type="text"
                      className="field-input"
                      style={{ paddingLeft: 32 }}
                      placeholder={activeSearchMeta.placeholder}
                      value={linkQuery}
                      onChange={(e) => setLinkQuery(e.target.value)}
                    />
                    {searchingCatalog && (
                      <Loader2 size={14} className="spin feed-linker-spinner" />
                    )}
                  </div>

                  {linkQuery.trim().length < 2 ? (
                    <div className="feed-linker-hint">
                      Search books, songs, albums, movies, or TV shows to link to your post.
                    </div>
                  ) : !searchingCatalog && searchResults.length === 0 ? (
                    <div className="feed-linker-hint">
                      No results found for “{linkQuery.trim()}”.
                    </div>
                  ) : (
                    <div className="feed-attach-grid">
                      {searchResults.map((item) => {
                        const key = mediaKey(item);
                        const isSelected = linkedKeys.has(key);
                        return (
                          <button
                            key={key}
                            type="button"
                            className={`feed-attach-option ${isSelected ? 'selected' : ''}`}
                            onClick={() => handleToggleLinkMedia(item)}
                          >
                            <div style={{ width: 32, flexShrink: 0 }}>
                              <MediaCover
                                entry={{
                                  title: item.albumTitle || item.title,
                                  creator: item.creator,
                                  year: item.year,
                                  type: item.type,
                                  coverUrl: item.coverUrl || undefined,
                                  coverSeed: item.coverSeed,
                                }}
                                compact
                                forceAspect="portrait"
                              />
                            </div>
                            <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                              <div className="shelf-picker-title">{item.title}</div>
                              <div className="shelf-picker-sub">
                                {item.isSong ? 'Song' : MEDIA_META[item.type].label} ·{' '}
                                {item.creator}
                                {item.isSong && item.albumTitle
                                  ? ` · ${item.albumTitle}`
                                  : item.year
                                    ? ` · ${item.year}`
                                    : ''}
                              </div>
                            </div>
                            <span className="feed-attach-state">
                              {isSelected ? 'Linked' : '+ Link'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="feed-linker-search-wrap">
                    <Search size={14} className="feed-linker-search-icon" />
                    <input
                      type="text"
                      className="field-input"
                      style={{ paddingLeft: 32 }}
                      placeholder="Filter your shelf & songs..."
                      value={shelfFilterQuery}
                      onChange={(e) => setShelfFilterQuery(e.target.value)}
                    />
                  </div>

                  {entries.length === 0 ? (
                    <div className="feed-linker-hint">
                      Your shelf is empty — switch to <strong>Search Catalog</strong> to link any title.
                    </div>
                  ) : shelfLinkCandidates.length === 0 ? (
                    <div className="feed-linker-hint">
                      No matching titles in your shelf.
                    </div>
                  ) : (
                    <div className="feed-attach-grid">
                      {shelfLinkCandidates.map((item) => {
                        const key = mediaKey(item);
                        const isSelected = linkedKeys.has(key);
                        return (
                          <button
                            key={key}
                            type="button"
                            className={`feed-attach-option ${isSelected ? 'selected' : ''}`}
                            onClick={() => handleToggleLinkMedia(item)}
                          >
                            <div style={{ width: 32, flexShrink: 0 }}>
                              <MediaCover
                                entry={{
                                  title: item.albumTitle || item.title,
                                  creator: item.creator,
                                  year: item.year,
                                  type: item.type,
                                  coverUrl: item.coverUrl || undefined,
                                  coverSeed: item.coverSeed,
                                }}
                                compact
                                forceAspect="portrait"
                              />
                            </div>
                            <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                              <div className="shelf-picker-title">{item.title}</div>
                              <div className="shelf-picker-sub">
                                {item.isSong ? 'Song' : MEDIA_META[item.type].label} ·{' '}
                                {item.creator}
                                {item.rating !== null
                                  ? ` · ${formatRating(item.rating, scale)}${scale === 'ten' ? '/10' : '★'}`
                                  : ''}
                              </div>
                            </div>
                            <span className="feed-attach-state">
                              {isSelected ? 'Linked' : '+ Link'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {error && (
            <div style={{ fontSize: '0.8rem', color: 'var(--heart-fill)' }}>{error}</div>
          )}

          <div className="feed-composer-footer" style={{ paddingTop: 4 }}>
            <button
              type="button"
              className={`friend-mini-btn ${linkerOpen ? 'primary' : ''}`}
              onClick={() => setLinkerOpen((v) => !v)}
            >
              <Link2 size={13} />
              <span>
                {linkedMedia.length > 0
                  ? `Link media (${linkedMedia.length})`
                  : 'Link media'}
              </span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="icon-btn"
                onClick={onClose}
                disabled={posting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="primary-btn"
                disabled={posting || !postText.trim()}
              >
                {posting ? (
                  <Loader2 size={14} className="spin" />
                ) : composerKind === 'rec_request' ? (
                  <Sparkles size={14} />
                ) : (
                  <Send size={14} />
                )}
                <span>{composerKind === 'rec_request' ? 'Ask for Recs' : 'Post'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
