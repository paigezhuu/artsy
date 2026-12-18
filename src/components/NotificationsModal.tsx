import React, { useEffect, useState } from 'react';
import {
  X,
  Bell,
  Check,
  Loader2,
  Plus,
  Music,
  Send,
  UserPlus,
  Heart,
  MessageCircle,
  LayoutGrid,
} from 'lucide-react';
import { MEDIA_META, MediaEntry, isMediaInLibrary } from '../types';
import {
  ActivityNotificationRecord,
  FriendshipRecord,
  PublicProfileRecord,
  RecommendationRecord,
} from '../services/cloudService';
import { MediaCover } from './MediaCover';

interface NotificationsModalProps {
  entries: MediaEntry[];
  incomingRequests: FriendshipRecord[];
  recommendations: RecommendationRecord[];
  activityNotifications: ActivityNotificationRecord[];
  profilesMap: Map<string, PublicProfileRecord>;
  onClose: () => void;
  onSelectProfile: (profile: PublicProfileRecord) => void;
  onAcceptRequest: (requesterUid: string) => Promise<void>;
  onDeclineRequest: (requesterUid: string) => Promise<void>;
  onAddRecommendedToLibrary: (rec: RecommendationRecord) => void;
  onDismissRecommendation: (recId: string) => Promise<void>;
  onDismissActivity: (notifId: string) => Promise<void>;
  onOpenFeedPost: (postId: string) => void;
  onOpenSharedBoard: (boardId: string) => void;
}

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

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  entries,
  incomingRequests,
  recommendations,
  activityNotifications,
  profilesMap,
  onClose,
  onSelectProfile,
  onAcceptRequest,
  onDeclineRequest,
  onAddRecommendedToLibrary,
  onDismissRecommendation,
  onDismissActivity,
  onOpenFeedPost,
  onOpenSharedBoard,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const runBusy = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  const isEmpty =
    incomingRequests.length === 0 &&
    recommendations.length === 0 &&
    activityNotifications.length === 0;

  return (
    <div className="backdrop centered" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="modal-card"
        style={{ maxWidth: 540 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bell size={17} />
            <h2>Notifications</h2>
          </div>
          <button type="button" className="icon-btn square" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 18 }}>
          {isEmpty ? (
            <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--ink-muted)' }}>
              <Bell size={24} style={{ opacity: 0.45, marginBottom: 8 }} />
              <div style={{ fontSize: '0.92rem', color: 'var(--ink-secondary)', fontWeight: 500 }}>
                All caught up
              </div>
              <div style={{ fontSize: '0.82rem', marginTop: 4 }}>
                Friend requests, recommendations, and likes or comments on your posts will show up here.
              </div>
            </div>
          ) : (
            <>
              {/* Incoming Friend Requests */}
              {incomingRequests.length > 0 && (
                <div>
                  <span className="drawer-section-label">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <UserPlus size={11} /> Friend Requests ({incomingRequests.length})
                    </span>
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {incomingRequests.map((req) => {
                      const person = profilesMap.get(req.requesterUid);
                      if (!person) return null;
                      const initials = (person.name || 'C')
                        .split(' ')
                        .map((w) => w[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase();
                      const isBusy = busyId === req.id;

                      return (
                        <div key={req.id} className="people-row-shell">
                          <button
                            type="button"
                            className="people-row-main"
                            onClick={() => {
                              onSelectProfile(person);
                              onClose();
                            }}
                          >
                            <div
                              className="profile-avatar-sm"
                              style={{
                                width: 36,
                                height: 36,
                                backgroundColor: person.avatarColor,
                              }}
                            >
                              {person.avatarUrl ? (
                                <img src={person.avatarUrl} alt={person.name} />
                              ) : (
                                initials
                              )}
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                                {person.name}{' '}
                                <span
                                  style={{
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: '0.74rem',
                                    fontWeight: 400,
                                    color: 'var(--ink-muted)',
                                  }}
                                >
                                  @{person.handle}
                                </span>
                              </div>
                              <div style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                                Sent you a friend request · {formatRelativeTime(req.createdAt)}
                              </div>
                            </div>
                          </button>

                          <div className="friend-action-group">
                            <button
                              type="button"
                              className="friend-mini-btn primary"
                              disabled={isBusy}
                              onClick={() =>
                                runBusy(req.id, () => onAcceptRequest(req.requesterUid))
                              }
                            >
                              {isBusy ? (
                                <Loader2 size={12} className="spin" />
                              ) : (
                                <Check size={12} />
                              )}
                              Accept
                            </button>
                            <button
                              type="button"
                              className="friend-mini-btn danger"
                              disabled={isBusy}
                              onClick={() =>
                                runBusy(req.id, () => onDeclineRequest(req.requesterUid))
                              }
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Media Recommendations from Friends */}
              {recommendations.length > 0 && (
                <div>
                  <span className="drawer-section-label">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Send size={11} /> Recommendations ({recommendations.length})
                    </span>
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {recommendations.map((rec) => {
                      const sender = profilesMap.get(rec.fromUid);
                      const senderInitials = (sender?.name || 'C')
                        .split(' ')
                        .map((w) => w[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase();
                      const kindLabel = rec.isSong
                        ? 'song'
                        : MEDIA_META[rec.mediaType].label.toLowerCase();
                      const alreadyAdded = isMediaInLibrary(entries, {
                        type: rec.mediaType,
                        isSong: rec.isSong,
                        title: rec.title,
                        creator: rec.creator,
                        albumTitle: rec.albumTitle,
                        deezerAlbumId: rec.deezerAlbumId,
                        itunesCollectionId: rec.itunesCollectionId,
                      });
                      const isBusy = busyId === rec.id;

                      return (
                        <article
                          key={rec.id}
                          className={`notif-rec-card ${!rec.read ? 'unread' : ''}`}
                        >
                          <div className="notif-rec-top">
                            <button
                              type="button"
                              className="notif-sender-btn"
                              onClick={() => {
                                if (sender) {
                                  onSelectProfile(sender);
                                  onClose();
                                }
                              }}
                            >
                              <span
                                className="profile-avatar-sm"
                                style={{
                                  width: 24,
                                  height: 24,
                                  fontSize: '0.64rem',
                                  backgroundColor: sender?.avatarColor || '#2B50A1',
                                }}
                              >
                                {sender?.avatarUrl ? (
                                  <img src={sender.avatarUrl} alt={sender.name} />
                                ) : (
                                  senderInitials
                                )}
                              </span>
                              <span>
                                <strong>{sender?.name || 'A friend'}</strong>{' '}
                                {sender && (
                                  <span
                                    style={{
                                      fontFamily: 'var(--font-mono)',
                                      fontSize: '0.72rem',
                                      color: 'var(--ink-muted)',
                                    }}
                                  >
                                    @{sender.handle}
                                  </span>
                                )}{' '}
                                recommended a {kindLabel}
                              </span>
                            </button>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span
                                style={{
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: '0.7rem',
                                  color: 'var(--ink-muted)',
                                }}
                              >
                                {formatRelativeTime(rec.createdAt)}
                              </span>
                              <button
                                type="button"
                                className="track-icon-btn"
                                title="Dismiss notification"
                                disabled={isBusy}
                                onClick={() =>
                                  runBusy(rec.id, () => onDismissRecommendation(rec.id))
                                }
                              >
                                {isBusy ? <Loader2 size={12} className="spin" /> : <X size={13} />}
                              </button>
                            </div>
                          </div>

                          <div className="notif-rec-media">
                            <div style={{ width: 46, flexShrink: 0 }}>
                              <MediaCover
                                entry={{
                                  title: rec.albumTitle || rec.title,
                                  creator: rec.creator,
                                  year: rec.year,
                                  type: rec.mediaType,
                                  coverUrl: rec.coverUrl || undefined,
                                  coverSeed: rec.coverSeed,
                                }}
                                compact
                              />
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span className={`medium-tag ${rec.mediaType}`}>
                                  {rec.isSong && <Music size={10} />}
                                  {rec.isSong ? 'Song' : MEDIA_META[rec.mediaType].label}
                                </span>
                                {!rec.read && <span className="unread-dot" title="New" />}
                              </div>
                              <div
                                style={{
                                  fontFamily: 'var(--font-serif)',
                                  fontSize: '1.02rem',
                                  fontWeight: 500,
                                  marginTop: 3,
                                  lineHeight: 1.2,
                                }}
                              >
                                {rec.title}
                              </div>
                              <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                                {rec.creator}
                                {rec.isSong && rec.albumTitle ? ` · ${rec.albumTitle}` : ''}
                                {rec.year ? ` · ${rec.year}` : ''}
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
                                className="friend-mini-btn primary"
                                onClick={() => {
                                  onAddRecommendedToLibrary(rec);
                                  onClose();
                                }}
                              >
                                <Plus size={12} /> Add
                              </button>
                            )}
                          </div>

                          {rec.note && (
                            <blockquote className="notif-quote">“{rec.note}”</blockquote>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Feed Activity (Likes & Comments on your posts) */}
              {activityNotifications.length > 0 && (
                <div>
                  <span className="drawer-section-label">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <MessageCircle size={11} /> Feed Activity ({activityNotifications.length})
                    </span>
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {activityNotifications.map((item) => {
                      const actor = profilesMap.get(item.fromUid);
                      const actorInitials = (actor?.name || 'C')
                        .split(' ')
                        .map((w) => w[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase();
                      const isBusy = busyId === item.id;

                      return (
                        <article
                          key={item.id}
                          className={`notif-rec-card ${!item.read ? 'unread' : ''}`}
                          style={{ gap: 8 }}
                        >
                          <div className="notif-rec-top">
                            <button
                              type="button"
                              className="notif-sender-btn"
                              onClick={() => {
                                if (actor) {
                                  onSelectProfile(actor);
                                  onClose();
                                }
                              }}
                            >
                              <span
                                className="profile-avatar-sm"
                                style={{
                                  width: 24,
                                  height: 24,
                                  fontSize: '0.64rem',
                                  backgroundColor: actor?.avatarColor || '#2B50A1',
                                }}
                              >
                                {actor?.avatarUrl ? (
                                  <img src={actor.avatarUrl} alt={actor.name} />
                                ) : (
                                  actorInitials
                                )}
                              </span>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                                {item.type === 'like' ? (
                                  <Heart
                                    size={12}
                                    color="var(--heart-fill)"
                                    fill="var(--heart-fill)"
                                  />
                                ) : item.type === 'board_share' ? (
                                  <LayoutGrid size={12} color="var(--accent-tv)" />
                                ) : (
                                  <MessageCircle size={12} color="var(--accent-music)" />
                                )}
                                <strong>{actor?.name || 'Someone'}</strong>
                                {actor && (
                                  <span
                                    style={{
                                      fontFamily: 'var(--font-mono)',
                                      fontSize: '0.72rem',
                                      color: 'var(--ink-muted)',
                                    }}
                                  >
                                    @{actor.handle}
                                  </span>
                                )}
                                <span>
                                  {item.type === 'like'
                                    ? 'liked your post'
                                    : item.type === 'board_share'
                                      ? 'shared a board with you'
                                      : 'commented on your post'}
                                </span>
                                {!item.read && <span className="unread-dot" title="New" />}
                              </span>
                            </button>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span
                                style={{
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: '0.7rem',
                                  color: 'var(--ink-muted)',
                                }}
                              >
                                {formatRelativeTime(item.createdAt)}
                              </span>
                              <button
                                type="button"
                                className="track-icon-btn"
                                title="Dismiss notification"
                                disabled={isBusy}
                                onClick={() =>
                                  runBusy(item.id, () => onDismissActivity(item.id))
                                }
                              >
                                {isBusy ? <Loader2 size={12} className="spin" /> : <X size={13} />}
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            className="notif-activity-link"
                            onClick={() => {
                              if (item.type === 'board_share') {
                                onOpenSharedBoard(item.postId);
                              } else {
                                onOpenFeedPost(item.postId);
                              }
                              onClose();
                            }}
                          >
                            {item.commentText && (
                              <blockquote className="notif-quote">“{item.commentText}”</blockquote>
                            )}
                            {item.postExcerpt && (
                              <div className="notif-post-excerpt">
                                {item.type === 'board_share' ? 'Board: ' : 'Post: '}“
                                {item.postExcerpt}
                                {item.postExcerpt.length >= 140 ? '…' : ''}”
                              </div>
                            )}
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
