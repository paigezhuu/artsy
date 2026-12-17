import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Disc3,
  Film,
  Heart,
  Link2,
  Loader2,
  MessageCircle,
  Music,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import {
  MEDIA_META,
  MediaEntry,
  MediaType,
  RatingScale,
  UserProfile,
  formatRating,
} from '../types';
import {
  AttachedPostMedia,
  FeedMediaFocus,
  FeedPostKind,
  FeedPostRecord,
  PostCommentRecord,
  PublicProfileRecord,
  addPostComment,
  createFeedPost,
  deleteFeedPost,
  deletePostComment,
  subscribeToPostComments,
} from '../services/cloudService';
import { searchMediaOnline, searchSongsOnline } from '../services/lookupService';
import { MediaCover } from './MediaCover';

interface FeedViewProps {
  posts: FeedPostRecord[];
  entries: MediaEntry[];
  profile: UserProfile;
  profilesMap: Map<string, PublicProfileRecord>;
  friendUids: Set<string>;
  currentUid?: string;
  scale: RatingScale;
  searchQuery: string;
  highlightedPostId: string | null;
  onClearHighlight: () => void;
  onEnsureProfiles: (uids: string[]) => void;
  onOpenShelf: (category?: 'all' | MediaType) => void;
  onSelectEntry: (entry: MediaEntry) => void;
  onOpenAddModal: () => void;
  onAddAttachedToLibrary: (media: AttachedPostMedia) => void;
  onSelectProfile: (profile: PublicProfileRecord) => void;
  onToggleLike: (post: FeedPostRecord) => Promise<void>;
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
  onNotify: (message: string) => void;
}

type FeedFilter = 'all' | 'rec_request' | 'post' | 'friends';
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

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function getInitials(name?: string): string {
  return (name || 'C')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function focusLabel(focus: FeedMediaFocus): string {
  if (focus === 'any') return 'Looking for Recs';
  if (focus === 'book') return 'Looking for Book Recs';
  if (focus === 'music') return 'Looking for Music Recs';
  if (focus === 'movie') return 'Looking for Movie Recs';
  return 'Looking for TV Recs';
}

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

interface PostCommentsThreadProps {
  post: FeedPostRecord;
  currentUid?: string;
  profilesMap: Map<string, PublicProfileRecord>;
  onEnsureProfiles: (uids: string[]) => void;
  onSelectProfile: (profile: PublicProfileRecord) => void;
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
  onNotify: (message: string) => void;
}

const PostCommentsThread: React.FC<PostCommentsThreadProps> = ({
  post,
  currentUid,
  profilesMap,
  onEnsureProfiles,
  onSelectProfile,
  onOpenAuth,
  onNotify,
}) => {
  const [comments, setComments] = useState<PostCommentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeToPostComments(
      post.id,
      (list) => {
        setComments(list);
        setLoading(false);
        const uids = list.map((c) => c.authorUid).filter(Boolean);
        if (uids.length > 0) onEnsureProfiles(uids);
      },
      (err) => {
        console.error('Comments subscription error:', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [post.id, onEnsureProfiles]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUid) {
      onOpenAuth('signin');
      return;
    }
    const clean = draft.trim();
    if (!clean) return;

    setSubmitting(true);
    try {
      await addPostComment(post, currentUid, clean);
      setDraft('');
    } catch (err) {
      console.error('Failed to add comment:', err);
      onNotify('Could not post comment right now');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    setDeletingId(commentId);
    try {
      await deletePostComment(post.id, commentId);
    } catch (err) {
      console.error('Failed to delete comment:', err);
      onNotify('Could not delete comment');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="feed-comments-thread">
      {loading ? (
        <div className="feed-comments-loading">
          <Loader2 size={13} className="spin" /> Loading comments...
        </div>
      ) : comments.length === 0 ? (
        <div className="feed-comments-empty">
          No comments yet. Be the first to reply or drop a recommendation.
        </div>
      ) : (
        <div className="feed-comments-list">
          {comments.map((c) => {
            const author = profilesMap.get(c.authorUid);
            const canDelete =
              Boolean(currentUid) &&
              (currentUid === c.authorUid || currentUid === post.authorUid);
            return (
              <div key={c.id} className="feed-comment-row">
                <button
                  type="button"
                  className="feed-comment-avatar"
                  style={{ backgroundColor: author?.avatarColor || '#2B50A1' }}
                  onClick={() => author && onSelectProfile(author)}
                  aria-label={author?.name || 'Member'}
                >
                  {author?.avatarUrl ? (
                    <img src={author.avatarUrl} alt={author.name} />
                  ) : (
                    getInitials(author?.name)
                  )}
                </button>
                <div className="feed-comment-body">
                  <div className="feed-comment-meta">
                    <button
                      type="button"
                      className="feed-author-inline"
                      onClick={() => author && onSelectProfile(author)}
                    >
                      <strong>{author?.name || 'Member'}</strong>
                      {author && <span className="feed-handle">@{author.handle}</span>}
                    </button>
                    <span className="feed-time">{formatRelativeTime(c.createdAt)}</span>
                    {canDelete && (
                      <button
                        type="button"
                        className="track-icon-btn"
                        title="Delete comment"
                        disabled={deletingId === c.id}
                        onClick={() => handleDelete(c.id)}
                        style={{ marginLeft: 'auto' }}
                      >
                        {deletingId === c.id ? (
                          <Loader2 size={11} className="spin" />
                        ) : (
                          <Trash2 size={11} />
                        )}
                      </button>
                    )}
                  </div>
                  <p className="feed-comment-text">{c.text}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {currentUid ? (
        <form className="feed-comment-form" onSubmit={handleSubmit}>
          <input
            type="text"
            className="field-input"
            placeholder={
              post.kind === 'rec_request'
                ? 'Drop a recommendation or reply...'
                : 'Write a comment...'
            }
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={1000}
            disabled={submitting}
          />
          <button
            type="submit"
            className="friend-mini-btn primary"
            disabled={submitting || !draft.trim()}
            style={{ height: 36, padding: '0 14px' }}
          >
            {submitting ? <Loader2 size={13} className="spin" /> : <Send size={13} />}
            <span>Reply</span>
          </button>
        </form>
      ) : (
        <div className="feed-comment-signin">
          <button
            type="button"
            className="friend-mini-btn"
            onClick={() => onOpenAuth('signin')}
          >
            Sign in to comment
          </button>
        </div>
      )}
    </div>
  );
};

export const FeedView: React.FC<FeedViewProps> = ({
  posts,
  entries,
  profile,
  profilesMap,
  friendUids,
  currentUid,
  scale,
  searchQuery,
  highlightedPostId,
  onClearHighlight,
  onEnsureProfiles,
  onOpenShelf,
  onSelectEntry,
  onOpenAddModal,
  onAddAttachedToLibrary,
  onSelectProfile,
  onToggleLike,
  onOpenAuth,
  onNotify,
}) => {
  const [composerKind, setComposerKind] = useState<FeedPostKind>('post');
  const [mediaFocus, setMediaFocus] = useState<FeedMediaFocus>('any');
  const [postText, setPostText] = useState('');
  const [linkedMedia, setLinkedMedia] = useState<AttachedPostMedia[]>([]);

  // Media Linker Panel State (supports live Catalog Search + My Shelf including individual songs)
  const [linkerOpen, setLinkerOpen] = useState(false);
  const [linkerTab, setLinkerTab] = useState<LinkTab>('search');
  const [linkSearchKind, setLinkSearchKind] = useState<LinkSearchKind>('book');
  const [linkQuery, setLinkQuery] = useState('');
  const [searchResults, setSearchResults] = useState<AttachedPostMedia[]>([]);
  const [searchingCatalog, setSearchingCatalog] = useState(false);
  const [shelfFilterQuery, setShelfFilterQuery] = useState('');

  const [posting, setPosting] = useState(false);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [likingId, setLikingId] = useState<string | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);

  const postRefs = useRef<Map<string, HTMLElement>>(new Map());

  // Auto-open comments and scroll to highlighted post when jumping from a notification
  useEffect(() => {
    if (!highlightedPostId) return;
    setFeedFilter('all');
    setExpandedComments((prev) => ({ ...prev, [highlightedPostId]: true }));
    const timer = window.setTimeout(() => {
      const el = postRefs.current.get(highlightedPostId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 100);
    const clearTimer = window.setTimeout(() => {
      onClearHighlight();
    }, 3800);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(clearTimer);
    };
  }, [highlightedPostId, onClearHighlight]);

  // Debounced live catalog search for books, songs, albums, movies, and TV shows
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

  const counts = useMemo(() => {
    const c = { all: entries.length, book: 0, music: 0, movie: 0, tv: 0 };
    for (const e of entries) c[e.type]++;
    return c;
  }, [entries]);

  const shelfPreviewEntries = useMemo(() => entries.slice(0, 7), [entries]);

  // Shelf items + individual tracks from logged albums so users can also link rated songs from their shelf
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
          const trackMatches =
            q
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
      return;
    }
    if (linkedMedia.length >= MAX_LINKED_MEDIA) {
      onNotify(`You can link up to ${MAX_LINKED_MEDIA} items per post`);
      return;
    }
    setLinkedMedia((prev) => [...prev, item]);
  };

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      if (feedFilter === 'rec_request' && post.kind !== 'rec_request') return false;
      if (feedFilter === 'post' && post.kind !== 'post') return false;
      if (
        feedFilter === 'friends' &&
        post.authorUid !== currentUid &&
        !friendUids.has(post.authorUid)
      ) {
        return false;
      }
      if (q) {
        const author = profilesMap.get(post.authorUid);
        const mediaBits = post.linkedMedia.flatMap((m) => [
          m.title,
          m.creator,
          m.albumTitle,
        ]);
        const hay = [post.text, author?.name, author?.handle, ...mediaBits]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, feedFilter, currentUid, friendUids, searchQuery, profilesMap]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUid) {
      onOpenAuth('signin');
      return;
    }
    const clean = postText.trim();
    if (!clean) return;

    setPosting(true);
    try {
      await createFeedPost({
        authorUid: currentUid,
        kind: composerKind,
        mediaFocus: composerKind === 'rec_request' ? mediaFocus : 'any',
        text: clean,
        linkedMedia,
      });

      setPostText('');
      setLinkedMedia([]);
      setLinkerOpen(false);
      setLinkQuery('');
      setShelfFilterQuery('');
      setSearchResults([]);
      onNotify(
        composerKind === 'rec_request'
          ? 'Recommendation request posted to the feed'
          : 'Posted to the community feed'
      );
    } catch (err) {
      console.error('Create post failed:', err);
      onNotify('Could not publish post — please try again');
    } finally {
      setPosting(false);
    }
  };

  const handleLikeClick = async (post: FeedPostRecord) => {
    if (!currentUid) {
      onOpenAuth('signin');
      return;
    }
    setLikingId(post.id);
    try {
      await onToggleLike(post);
    } finally {
      setLikingId(null);
    }
  };

  const handleDeletePost = async (postId: string) => {
    setDeletingPostId(postId);
    try {
      await deleteFeedPost(postId);
      onNotify('Post deleted');
    } catch (err) {
      console.error('Delete post failed:', err);
      onNotify('Could not delete post');
    } finally {
      setDeletingPostId(null);
    }
  };

  const shelfTitle = profile.name ? `${profile.name}'s Shelf` : 'Your Shelf';
  const activeSearchMeta =
    LINK_SEARCH_KINDS.find((k) => k.value === linkSearchKind) || LINK_SEARCH_KINDS[0];

  return (
    <div className="feed-page">
      {/* Top Expandable Shelf Bar */}
      <section className="shelf-expand-bar" aria-label="Your Collection Shelf Preview">
        <div className="shelf-bar-head">
          <div className="shelf-bar-info">
            <div className="shelf-bar-title-row">
              <h2>{shelfTitle}</h2>
              <span className="shelf-bar-total">{counts.all}</span>
            </div>
            <div className="shelf-bar-counts">
              {(['book', 'music', 'movie', 'tv'] as MediaType[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className="shelf-bar-cat-chip"
                  onClick={() => onOpenShelf(m)}
                >
                  <span
                    className="category-dot"
                    style={{ backgroundColor: MEDIA_META[m].accentVar }}
                  />
                  <span>{MEDIA_META[m].plural}</span>
                  <strong>{counts[m]}</strong>
                </button>
              ))}
            </div>
          </div>

          <div className="shelf-bar-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenAddModal}
              title="Add a book, album, movie, or TV show"
            >
              <Plus size={14} />
              <span>Add</span>
            </button>
            <button
              type="button"
              className="primary-btn"
              onClick={() => onOpenShelf('all')}
            >
              <span>Open Shelf</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>

        {shelfPreviewEntries.length > 0 ? (
          <div className="shelf-bar-strip">
            {shelfPreviewEntries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="shelf-mini-cover"
                onClick={() => onSelectEntry(entry)}
                title={`${entry.title} — ${entry.creator}`}
              >
                <MediaCover entry={entry} compact forceAspect="portrait" />
              </button>
            ))}
            <button
              type="button"
              className="shelf-mini-more"
              onClick={() => onOpenShelf('all')}
            >
              <span>
                {entries.length > shelfPreviewEntries.length
                  ? `+${entries.length - shelfPreviewEntries.length} more`
                  : 'View all'}
              </span>
              <ArrowRight size={14} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="shelf-bar-empty"
            onClick={onOpenAddModal}
          >
            <BookOpen size={15} />
            <span>Your shelf is empty — click here to log your first book, album, movie, or show</span>
          </button>
        )}
      </section>

      {/* Main Community Feed Column */}
      <div className="feed-column">
        {/* Post / Ask for Recs Composer */}
        <section className="feed-composer-card" aria-label="Create a post">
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

          {currentUid ? (
            <form onSubmit={handlePublish} className="feed-composer-form">
              <textarea
                className="field-textarea feed-composer-textarea"
                rows={3}
                placeholder={
                  composerKind === 'rec_request'
                    ? 'Ask the community for recommendations — link a book, song, movie, or show you loved as a reference...'
                    : 'Share what you just finished, a hot take, or link a book, song, movie, or show...'
                }
                value={postText}
                onChange={(e) => setPostText(e.target.value)}
                maxLength={1500}
                disabled={posting}
              />

              {/* Linked Media Preview List */}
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

              {/* Rich Media Linker Panel (Search Books/Songs/Albums/Movies/TV + From My Shelf) */}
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
                          autoFocus
                        />
                        {searchingCatalog && (
                          <Loader2 size={14} className="spin feed-linker-spinner" />
                        )}
                      </div>

                      {linkQuery.trim().length < 2 ? (
                        <div className="feed-linker-hint">
                          Type a title to search books, songs, albums, movies, or TV shows to link to your post.
                        </div>
                      ) : !searchingCatalog && searchResults.length === 0 ? (
                        <div className="feed-linker-hint">
                          No results found for “{linkQuery.trim()}”. Try another title or switch categories.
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
                          autoFocus
                        />
                      </div>

                      {entries.length === 0 ? (
                        <div className="feed-linker-hint">
                          Your shelf is empty right now — use <strong>Search Catalog</strong> to link any book, song, album, movie, or TV show!
                        </div>
                      ) : shelfLinkCandidates.length === 0 ? (
                        <div className="feed-linker-hint">
                          No matching items in your shelf. Try <strong>Search Catalog</strong> instead.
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

              <div className="feed-composer-footer">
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
            </form>
          ) : (
            <div className="feed-guest-composer">
              <span>Sign in to share posts, ask for recommendations, like, and comment.</span>
              <button
                type="button"
                className="primary-btn"
                onClick={() => onOpenAuth('signin')}
              >
                Sign In
              </button>
            </div>
          )}
        </section>

        {/* Feed Filter Bar */}
        <div className="feed-filter-row">
          <div className="filter-pills">
            <button
              type="button"
              className={`filter-pill ${feedFilter === 'all' ? 'active' : ''}`}
              onClick={() => setFeedFilter('all')}
            >
              All Feed
            </button>
            <button
              type="button"
              className={`filter-pill ${feedFilter === 'rec_request' ? 'active' : ''}`}
              onClick={() => setFeedFilter('rec_request')}
            >
              <Sparkles size={12} />
              Rec Requests
            </button>
            <button
              type="button"
              className={`filter-pill ${feedFilter === 'post' ? 'active' : ''}`}
              onClick={() => setFeedFilter('post')}
            >
              Posts
            </button>
            {currentUid && (
              <button
                type="button"
                className={`filter-pill ${feedFilter === 'friends' ? 'active' : ''}`}
                onClick={() => setFeedFilter('friends')}
              >
                Friends
              </button>
            )}
          </div>
          <span className="feed-count-label">
            {filteredPosts.length} {filteredPosts.length === 1 ? 'post' : 'posts'}
          </span>
        </div>

        {/* Feed Stream */}
        {filteredPosts.length === 0 ? (
          <div className="empty-state">
            <Sparkles size={26} color="var(--ink-muted)" />
            <h3>
              {searchQuery.trim()
                ? 'No posts match your search'
                : feedFilter === 'friends'
                  ? 'No posts from friends yet'
                  : 'The feed is quiet right now'}
            </h3>
            <p>
              {searchQuery.trim()
                ? 'Try a different search term or clear your search.'
                : 'Start the conversation — share what you have been enjoying or ask for recommendations above.'}
            </p>
          </div>
        ) : (
          <div className="feed-stream">
            {filteredPosts.map((post) => {
              const author = profilesMap.get(post.authorUid);
              const isLiked = Boolean(currentUid && post.likedBy.includes(currentUid));
              const isOwner = Boolean(currentUid && post.authorUid === currentUid);
              const isCommentsOpen = Boolean(expandedComments[post.id]);
              const isHighlighted = highlightedPostId === post.id;

              return (
                <article
                  key={post.id}
                  ref={(node) => {
                    if (node) postRefs.current.set(post.id, node);
                    else postRefs.current.delete(post.id);
                  }}
                  className={`feed-post-card ${isHighlighted ? 'highlighted' : ''}`}
                >
                  <div className="feed-post-header">
                    <button
                      type="button"
                      className="feed-author-btn"
                      onClick={() => author && onSelectProfile(author)}
                    >
                      <span
                        className="profile-avatar-sm"
                        style={{
                          width: 36,
                          height: 36,
                          fontSize: '0.76rem',
                          backgroundColor: author?.avatarColor || '#2B50A1',
                        }}
                      >
                        {author?.avatarUrl ? (
                          <img src={author.avatarUrl} alt={author.name} />
                        ) : (
                          getInitials(author?.name)
                        )}
                      </span>
                      <div className="feed-author-meta">
                        <div className="feed-author-name-line">
                          <strong>{author?.name || 'Coda Member'}</strong>
                          {author && <span className="feed-handle">@{author.handle}</span>}
                        </div>
                        <span className="feed-time">{formatRelativeTime(post.createdAt)}</span>
                      </div>
                    </button>

                    <div className="feed-post-header-right">
                      {post.kind === 'rec_request' && (
                        <span className={`feed-kind-badge ${post.mediaFocus}`}>
                          <Sparkles size={11} />
                          {focusLabel(post.mediaFocus)}
                        </span>
                      )}
                      {isOwner && (
                        <button
                          type="button"
                          className="track-icon-btn"
                          title="Delete post"
                          disabled={deletingPostId === post.id}
                          onClick={() => handleDeletePost(post.id)}
                        >
                          {deletingPostId === post.id ? (
                            <Loader2 size={13} className="spin" />
                          ) : (
                            <Trash2 size={13} />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="feed-post-text">{post.text}</p>

                  {post.linkedMedia.length > 0 && (
                    <div
                      className={`feed-attached-list ${post.linkedMedia.length > 1 ? 'multi' : ''}`}
                    >
                      {post.linkedMedia.map((media, idx) => (
                        <div key={`${post.id}-media-${idx}`} className="feed-attached-card">
                          <div style={{ width: 46, flexShrink: 0 }}>
                            <MediaCover
                              entry={{
                                title: media.albumTitle || media.title,
                                creator: media.creator,
                                year: media.year,
                                type: media.type,
                                coverUrl: media.coverUrl || undefined,
                                coverSeed: media.coverSeed,
                              }}
                              compact
                              forceAspect="portrait"
                            />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span className={`medium-tag ${media.type}`}>
                                {media.isSong && <Music size={10} />}
                                {media.isSong ? 'Song' : MEDIA_META[media.type].label}
                              </span>
                              {media.rating !== null && (
                                <span className="feed-attached-rating">
                                  {formatRating(media.rating, scale)}
                                  {scale === 'ten' ? '/10' : '★'}
                                </span>
                              )}
                            </div>
                            <div className="feed-attached-title">{media.title}</div>
                            <div className="feed-attached-sub">
                              {media.creator}
                              {media.isSong && media.albumTitle ? ` · ${media.albumTitle}` : ''}
                              {media.year ? ` · ${media.year}` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="friend-mini-btn"
                            title={
                              media.isSong
                                ? 'Add this release to your shelf'
                                : 'Add to your shelf'
                            }
                            onClick={() => onAddAttachedToLibrary(media)}
                          >
                            <Plus size={12} /> Add
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="feed-post-actions">
                    <button
                      type="button"
                      className={`feed-action-btn ${isLiked ? 'liked' : ''}`}
                      disabled={likingId === post.id}
                      onClick={() => handleLikeClick(post)}
                    >
                      <Heart size={15} fill={isLiked ? 'currentColor' : 'none'} />
                      <span>{post.likedBy.length}</span>
                    </button>

                    <button
                      type="button"
                      className={`feed-action-btn ${isCommentsOpen ? 'active' : ''}`}
                      onClick={() =>
                        setExpandedComments((prev) => ({
                          ...prev,
                          [post.id]: !prev[post.id],
                        }))
                      }
                    >
                      <MessageCircle size={15} />
                      <span>
                        {post.commentCount > 0
                          ? `${post.commentCount} ${post.commentCount === 1 ? 'Comment' : 'Comments'}`
                          : 'Comment'}
                      </span>
                    </button>
                  </div>

                  {isCommentsOpen && (
                    <PostCommentsThread
                      post={post}
                      currentUid={currentUid}
                      profilesMap={profilesMap}
                      onEnsureProfiles={onEnsureProfiles}
                      onSelectProfile={onSelectProfile}
                      onOpenAuth={onOpenAuth}
                      onNotify={onNotify}
                    />
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
