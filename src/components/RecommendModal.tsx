import React, { useEffect, useState } from 'react';
import { X, Send, Loader2, Check, Users, Music } from 'lucide-react';
import { MEDIA_META } from '../types';
import { PublicProfileRecord, RecommendationPayload } from '../services/cloudService';
import { MediaCover } from './MediaCover';

interface RecommendModalProps {
  item: RecommendationPayload;
  friends: PublicProfileRecord[];
  onClose: () => void;
  onSend: (friend: PublicProfileRecord, note: string) => Promise<void>;
  onOpenFindFriends: () => void;
}

export const RecommendModal: React.FC<RecommendModalProps> = ({
  item,
  friends,
  onClose,
  onSend,
  onOpenFindFriends,
}) => {
  const [selectedFriendUid, setSelectedFriendUid] = useState<string>(friends[0]?.uid || '');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selectedFriend = friends.find((f) => f.uid === selectedFriendUid) || null;
  const kindLabel = item.isSong ? 'Song' : MEDIA_META[item.mediaType].label;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFriend) return;
    setError('');
    setSending(true);
    try {
      await onSend(selectedFriend, note);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not send recommendation. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="backdrop centered" onClick={onClose} role="dialog" aria-modal="true">
      <form
        className="modal-card"
        style={{ maxWidth: 480 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Send size={16} />
            <h2>Recommend {kindLabel}</h2>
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

        <div className="modal-body">
          {/* Media Preview */}
          <div className="selected-preview-card">
            <div className="selected-preview-thumb">
              <MediaCover
                entry={{
                  title: item.albumTitle || item.title,
                  creator: item.creator,
                  year: item.year,
                  type: item.mediaType,
                  coverUrl: item.coverUrl || undefined,
                  coverSeed: item.coverSeed,
                }}
                compact
              />
            </div>
            <div className="selected-preview-body">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                <span className={`medium-tag ${item.mediaType}`}>
                  {item.isSong && <Music size={10} />}
                  {kindLabel}
                </span>
              </div>
              <div className="selected-preview-title">{item.title}</div>
              <div className="selected-preview-sub">
                {item.creator}
                {item.isSong && item.albumTitle ? ` · ${item.albumTitle}` : ''}
                {item.year ? ` · ${item.year}` : ''}
              </div>
            </div>
          </div>

          {friends.length === 0 ? (
            <div
              className="drawer-card-box"
              style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}
            >
              <Users size={22} color="var(--ink-muted)" />
              <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                Add a friend first so you can send them recommendations!
              </div>
              <button
                type="button"
                className="primary-btn"
                onClick={() => {
                  onClose();
                  onOpenFindFriends();
                }}
              >
                Find Friends
              </button>
            </div>
          ) : (
            <>
              {/* Friend Picker */}
              <div className="field-group">
                <label className="field-label">Send to friend</label>
                <div className="rec-friend-grid">
                  {friends.map((friend) => {
                    const active = friend.uid === selectedFriendUid;
                    const initials = (friend.name || 'C')
                      .split(' ')
                      .map((w) => w[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase();
                    return (
                      <button
                        key={friend.uid}
                        type="button"
                        className={`rec-friend-option ${active ? 'active' : ''}`}
                        onClick={() => setSelectedFriendUid(friend.uid)}
                      >
                        <span
                          className="profile-avatar-sm"
                          style={{ backgroundColor: friend.avatarColor }}
                        >
                          {friend.avatarUrl ? (
                            <img src={friend.avatarUrl} alt={friend.name} />
                          ) : (
                            initials
                          )}
                        </span>
                        <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                          <div style={{ fontWeight: 600, fontSize: '0.84rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {friend.name}
                          </div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                            @{friend.handle}
                          </div>
                        </span>
                        {active && <Check size={14} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Recommendation Note */}
              <div className="field-group">
                <label className="field-label">
                  Leave a note{selectedFriend ? ` for @${selectedFriend.handle}` : ''} (optional)
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  className="field-textarea"
                  placeholder="Why should they check this out? Favorite scene, lyrics, vibe..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  autoFocus
                />
              </div>

              {error && (
                <div style={{ fontSize: '0.82rem', color: 'var(--heart-fill)' }}>{error}</div>
              )}
            </>
          )}
        </div>

        {friends.length > 0 && (
          <div className="modal-footer">
            <button type="button" className="icon-btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="primary-btn"
              disabled={sending || !selectedFriend}
            >
              {sending ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
              Send Recommendation
            </button>
          </div>
        )}
      </form>
    </div>
  );
};
