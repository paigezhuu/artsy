import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Heart,
  Loader2,
  MessageCircle,
  Music,
  PenLine,
  Plus,
  Send,
  Sparkles,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import {
  MEDIA_META,
  MediaEntry,
  MediaType,
  RatingScale,
  UserProfile,
  formatRating,
  isMediaInLibrary,
} from '../types';
import {
  AttachedPostMedia,
  FeedMediaFocus,
  FeedPostRecord,
  PostCommentRecord,
  PublicProfileRecord,
  addPostComment,
  deleteFeedPost,
  deletePostComment,
  subscribeToPostComments,
} from '../services/cloudService';
import { MediaCover } from './MediaCover';

interface FeedViewProps {
  posts: FeedPostRecord[];
  entries: MediaEntry[];
  profile: UserProfile;
  profilesMap: Map<string, PublicProfileRecord>;
  friendCount: number;
  currentUid?: string;
  scale: RatingScale;
  searchQuery: string;
  highlightedPostId: string | null;
  onClearHighlight: () => void;
  onEnsureProfiles: (uids: string[]) => void;
  onOpenShelf: (category?: 'all' | MediaType) => void;
  onSelectEntry: (entry: MediaEntry) => void;
  onOpenAddModal: () => void;
  onOpenComposer: () => void;
  onOpenFindFriends: () => void;
  onAddAttachedToLibrary: (media: AttachedPostMedia) => void;
  onSelectProfile: (profile: PublicProfileRecord) => void;
  onToggleLike: (post: FeedPostRecord) => Promise<void>;
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
  onNotify: (message: string) => void;
}

type FeedFilter = 'all' | 'rating' | 'post' | 'rec_request';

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

function ratingActionLabel(media: AttachedPostMedia | null): string {
  const kindWord = media ? MEDIA_META[media.type].label.toLowerCase() : 'title';
  const article = /^[aeiou]/i.test(kindWord) ? 'an' : 'a';
  if (media && media.rating !== null) {
    return `added & rated ${article} ${kindWord}`;
  }
  return `added ${article} ${kindWord} to their shelf`;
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
          No comments yet. Be the first to reply.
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
  friendCount,
  currentUid,
  scale,
  searchQuery,
  highlightedPostId,
  onClearHighlight,
  onEnsureProfiles,
  onOpenShelf,
  onSelectEntry,
  onOpenAddModal,
  onOpenComposer,
  onOpenFindFriends,
  onAddAttachedToLibrary,
  onSelectProfile,
  onToggleLike,
  onOpenAuth,
  onNotify,
}) => {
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

  const counts = useMemo(() => {
    const c = { all: entries.length, book: 0, music: 0, movie: 0, tv: 0 };
    for (const e of entries) c[e.type]++;
    return c;
  }, [entries]);

  const shelfPreviewEntries = useMemo(() => entries.slice(0, 7), [entries]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      if (feedFilter !== 'all' && post.kind !== feedFilter) return false;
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
  }, [posts, feedFilter, searchQuery, profilesMap]);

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

      {/* Main Friends Feed Column */}
      <div className="feed-column">
        {!currentUid ? (
          <div className="empty-state">
            <Users size={28} color="var(--ink-muted)" />
            <h3>Your Feed</h3>
            <p>
              Sign in to see what your friends are rating, adding to their shelves, posting, and recommending.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
              <button
                type="button"
                className="primary-btn"
                onClick={() => onOpenAuth('signin')}
              >
                Sign In
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => onOpenAuth('signup')}
              >
                Create Account
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Friends Feed Filter Bar */}
            <div className="feed-filter-row">
              <div className="filter-pills">
                <button
                  type="button"
                  className={`filter-pill ${feedFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setFeedFilter('all')}
                >
                  Feed
                </button>
                <button
                  type="button"
                  className={`filter-pill ${feedFilter === 'rating' ? 'active' : ''}`}
                  onClick={() => setFeedFilter('rating')}
                >
                  <Star size={12} />
                  Ratings & Adds
                </button>
                <button
                  type="button"
                  className={`filter-pill ${feedFilter === 'post' ? 'active' : ''}`}
                  onClick={() => setFeedFilter('post')}
                >
                  Posts
                </button>
                <button
                  type="button"
                  className={`filter-pill ${feedFilter === 'rec_request' ? 'active' : ''}`}
                  onClick={() => setFeedFilter('rec_request')}
                >
                  <Sparkles size={12} />
                  Rec Requests
                </button>
              </div>
              <span className="feed-count-label">
                {friendCount} {friendCount === 1 ? 'friend' : 'friends'} · {filteredPosts.length}{' '}
                {filteredPosts.length === 1 ? 'update' : 'updates'}
              </span>
            </div>

            {/* Feed Stream */}
            {filteredPosts.length === 0 ? (
              <div className="empty-state">
                <Users size={26} color="var(--ink-muted)" />
                <h3>
                  {searchQuery.trim()
                    ? 'No matching updates in your feed'
                    : friendCount === 0
                      ? 'Add friends to fill your feed'
                      : 'No updates here yet'}
                </h3>
                <p>
                  {searchQuery.trim()
                    ? 'Try a different search term or clear your search.'
                    : friendCount === 0
                      ? 'When your friends add & rate books, albums, movies, or TV shows — or make a post — it will appear right here.'
                      : 'Add & rate something on your shelf, or tap the Post button in the corner to share with your friends.'}
                </p>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                  {friendCount === 0 && (
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={onOpenFindFriends}
                    >
                      <Users size={14} /> Find Friends
                    </button>
                  )}
                  <button
                    type="button"
                    className={friendCount === 0 ? 'icon-btn' : 'primary-btn'}
                    onClick={onOpenComposer}
                  >
                    <PenLine size={14} /> New Post
                  </button>
                </div>
              </div>
            ) : (
              <div className="feed-stream">
                {filteredPosts.map((post) => {
                  const author = profilesMap.get(post.authorUid);
                  const isLiked = post.likedBy.includes(currentUid);
                  const isOwner = post.authorUid === currentUid;
                  const isCommentsOpen = Boolean(expandedComments[post.id]);
                  const isHighlighted = highlightedPostId === post.id;
                  const isRatingLog = post.kind === 'rating';
                  const primaryMedia = post.linkedMedia[0] || post.attachedMedia;

                  return (
                    <article
                      key={post.id}
                      ref={(node) => {
                        if (node) postRefs.current.set(post.id, node);
                        else postRefs.current.delete(post.id);
                      }}
                      className={`feed-post-card ${isRatingLog ? 'rating-log' : ''} ${isHighlighted ? 'highlighted' : ''}`}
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
                              {isRatingLog && (
                                <span className="feed-rating-action-text">
                                  {ratingActionLabel(primaryMedia)}
                                </span>
                              )}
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
                          {isRatingLog && primaryMedia && primaryMedia.rating !== null && (
                            <span className="feed-rating-pill">
                              <Star size={11} fill="currentColor" />
                              {formatRating(primaryMedia.rating, scale)}
                              {scale === 'ten' ? '/10' : ''}
                            </span>
                          )}
                          {isOwner && !post.isLegacyLibraryItem && (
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

                      {!isRatingLog && post.text && (
                        <p className="feed-post-text">{post.text}</p>
                      )}

                      {post.linkedMedia.length > 0 && (
                        <div
                          className={`feed-attached-list ${post.linkedMedia.length > 1 ? 'multi' : ''}`}
                        >
                          {post.linkedMedia.map((media, idx) => {
                            const alreadyAdded = isMediaInLibrary(entries, {
                              type: media.type,
                              isSong: media.isSong,
                              title: media.title,
                              creator: media.creator,
                              albumTitle: media.albumTitle,
                              deezerAlbumId: media.deezerAlbumId,
                              itunesCollectionId: media.itunesCollectionId,
                            });

                            return (
                              <div key={`${post.id}-media-${idx}`} className="feed-attached-card">
                                <div style={{ width: isRatingLog ? 54 : 46, flexShrink: 0 }}>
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
                                {alreadyAdded ? (
                                  <span
                                    className="friend-mini-btn added-pill"
                                    aria-label="Already in your shelf"
                                  >
                                    <Check size={12} /> Added
                                  </span>
                                ) : (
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
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {isRatingLog && post.text && (
                        <blockquote className="notif-quote">“{post.text}”</blockquote>
                      )}

                      {!post.isLegacyLibraryItem && (
                        <>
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
                        </>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Floating Corner Post Button */}
      <button
        type="button"
        className="floating-post-btn"
        onClick={() => {
          if (!currentUid) {
            onOpenAuth('signin');
          } else {
            onOpenComposer();
          }
        }}
        title="Create a new post or ask friends for recommendations"
      >
        <PenLine size={16} />
        <span>Post</span>
      </button>
    </div>
  );
};
