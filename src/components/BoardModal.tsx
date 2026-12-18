import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  Loader2,
  Lock,
  Search,
  Share2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  BoardRecord,
  BoardVisibility,
  PublicProfileRecord,
  createBoard,
  searchPublicProfiles,
  updateBoard,
} from '../services/cloudService';

interface BoardModalProps {
  currentUid: string;
  initialBoard?: BoardRecord | null;
  friends: PublicProfileRecord[];
  profilesMap: Map<string, PublicProfileRecord>;
  onClose: () => void;
  onSaved: (board: BoardRecord, isNew: boolean) => void;
  onCopyLink?: (boardId: string) => void;
}

function getInitials(name?: string): string {
  return (name || 'C')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export const BoardModal: React.FC<BoardModalProps> = ({
  currentUid,
  initialBoard,
  friends,
  profilesMap,
  onClose,
  onSaved,
  onCopyLink,
}) => {
  const isEditing = Boolean(initialBoard);

  const [title, setTitle] = useState(initialBoard?.title || '');
  const [description, setDescription] = useState(initialBoard?.description || '');
  const [visibility, setVisibility] = useState<BoardVisibility>(
    initialBoard?.visibility || 'public'
  );
  const [showOnProfile, setShowOnProfile] = useState<boolean>(
    initialBoard ? initialBoard.showOnProfile : true
  );
  const [sharedWithUids, setSharedWithUids] = useState<string[]>(
    initialBoard?.sharedWithUids || []
  );

  // Live @username search so users can share private boards with anyone on Coda
  const [peopleQuery, setPeopleQuery] = useState('');
  const [peopleResults, setPeopleResults] = useState<PublicProfileRecord[]>([]);
  const [searchingPeople, setSearchingPeople] = useState(false);
  const [resolvedExtras, setResolvedExtras] = useState<Map<string, PublicProfileRecord>>(
    () => new Map()
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const clean = peopleQuery.trim();
    if (clean.length < 2) {
      setPeopleResults([]);
      setSearchingPeople(false);
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearchingPeople(true);
      try {
        const found = await searchPublicProfiles(clean);
        if (active) {
          setPeopleResults(found.filter((p) => p.uid !== currentUid));
        }
      } catch {
        if (active) setPeopleResults([]);
      } finally {
        if (active) setSearchingPeople(false);
      }
    }, 260);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [peopleQuery, currentUid]);

  const toggleShareUid = (person: PublicProfileRecord) => {
    setResolvedExtras((prev) => {
      const next = new Map(prev);
      next.set(person.uid, person);
      return next;
    });
    setSharedWithUids((prev) =>
      prev.includes(person.uid)
        ? prev.filter((id) => id !== person.uid)
        : [...prev, person.uid]
    );
  };

  const getProfile = (uid: string): PublicProfileRecord | undefined =>
    profilesMap.get(uid) ||
    resolvedExtras.get(uid) ||
    friends.find((f) => f.uid === uid);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Give your board a title.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (initialBoard) {
        const updated = await updateBoard(initialBoard, {
          title: cleanTitle,
          description,
          visibility,
          showOnProfile: visibility === 'public' ? showOnProfile : false,
          sharedWithUids,
        });
        onSaved(updated, false);
      } else {
        const created = await createBoard({
          ownerUid: currentUid,
          title: cleanTitle,
          description,
          visibility,
          showOnProfile: visibility === 'public' ? showOnProfile : false,
          sharedWithUids,
          items: [],
        });
        onSaved(created, true);
      }
      onClose();
    } catch (err) {
      console.error('Save board failed:', err);
      setError('Could not save board right now. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="backdrop centered" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="modal-card"
        style={{ maxWidth: 540 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>{isEditing ? 'Board Settings & Sharing' : 'Create a Board'}</h2>
          <button
            type="button"
            className="icon-btn square"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body" style={{ gap: 16 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="board-title-input">
              Board Name
            </label>
            <input
              id="board-title-input"
              type="text"
              className="field-input"
              placeholder="e.g. Rainy Autumn Moodboard, Comfort Rewatches..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              autoFocus
              disabled={saving}
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="board-desc-input">
              Description (optional)
            </label>
            <textarea
              id="board-desc-input"
              className="field-textarea"
              rows={2}
              placeholder="A mix of books, songs, movies, and shows that share a vibe..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              disabled={saving}
            />
          </div>

          {/* Public vs Private Visibility */}
          <div className="field-group">
            <span className="field-label">Privacy</span>
            <div className="board-visibility-grid">
              <button
                type="button"
                className={`board-vis-card ${visibility === 'public' ? 'active' : ''}`}
                onClick={() => setVisibility('public')}
              >
                <div className="board-vis-title">
                  <Globe size={15} />
                  <strong>Public</strong>
                </div>
                <span className="board-vis-desc">
                  Anyone with the link or visiting your profile can view.
                </span>
              </button>

              <button
                type="button"
                className={`board-vis-card ${visibility === 'private' ? 'active' : ''}`}
                onClick={() => setVisibility('private')}
              >
                <div className="board-vis-title">
                  <Lock size={15} />
                  <strong>Private</strong>
                </div>
                <span className="board-vis-desc">
                  Hidden from your profile. Only visible to you and people you share with.
                </span>
              </button>
            </div>
          </div>

          {/* Public option: Show on Profile toggle */}
          {visibility === 'public' ? (
            <label className="board-toggle-row">
              <div>
                <div style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                  Show on my profile
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                  Display this board on your public Coda profile page. Turn off to keep it accessible by link only.
                </div>
              </div>
              <input
                type="checkbox"
                checked={showOnProfile}
                onChange={(e) => setShowOnProfile(e.target.checked)}
                className="board-checkbox"
              />
            </label>
          ) : (
            /* Private option: Share with specific friends or Coda users */
            <div className="board-share-box">
              <div className="board-share-box-head">
                <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Share2 size={12} /> Share private board with people
                </span>
                <span className="feed-count-label">
                  {sharedWithUids.length} shared
                </span>
              </div>

              {/* Currently shared people chips */}
              {sharedWithUids.length > 0 && (
                <div className="board-shared-chips">
                  {sharedWithUids.map((uid) => {
                    const person = getProfile(uid);
                    return (
                      <span key={uid} className="board-shared-chip">
                        <span
                          className="profile-avatar-sm"
                          style={{
                            width: 20,
                            height: 20,
                            fontSize: '0.58rem',
                            backgroundColor: person?.avatarColor || '#2B50A1',
                          }}
                        >
                          {person?.avatarUrl ? (
                            <img src={person.avatarUrl} alt={person.name} />
                          ) : (
                            getInitials(person?.name)
                          )}
                        </span>
                        <span>{person ? `@${person.handle}` : 'Member'}</span>
                        <button
                          type="button"
                          className="track-icon-btn"
                          onClick={() =>
                            setSharedWithUids((prev) => prev.filter((id) => id !== uid))
                          }
                          aria-label="Remove access"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              {/* Quick-pick from Friends */}
              {friends.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', marginBottom: 6 }}>
                    Your friends
                  </div>
                  <div className="rec-friend-grid">
                    {friends.map((friend) => {
                      const isShared = sharedWithUids.includes(friend.uid);
                      return (
                        <button
                          key={friend.uid}
                          type="button"
                          className={`rec-friend-option ${isShared ? 'active' : ''}`}
                          onClick={() => toggleShareUid(friend)}
                        >
                          <span
                            className="profile-avatar-sm"
                            style={{
                              width: 26,
                              height: 26,
                              fontSize: '0.66rem',
                              backgroundColor: friend.avatarColor,
                            }}
                          >
                            {friend.avatarUrl ? (
                              <img src={friend.avatarUrl} alt={friend.name} />
                            ) : (
                              getInitials(friend.name)
                            )}
                          </span>
                          <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                            <div style={{ fontSize: '0.8rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {friend.name}
                            </div>
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                              @{friend.handle}
                            </div>
                          </div>
                          {isShared ? <Check size={13} /> : <UserPlus size={13} color="var(--ink-muted)" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Search any @username on Coda */}
              <div className="feed-linker-search-wrap">
                <Search size={13} className="feed-linker-search-icon" />
                <input
                  type="text"
                  className="field-input"
                  style={{ paddingLeft: 30, fontSize: '0.82rem' }}
                  placeholder="Or search anyone by @username to share..."
                  value={peopleQuery}
                  onChange={(e) => setPeopleQuery(e.target.value)}
                />
                {searchingPeople && (
                  <Loader2 size={13} className="spin feed-linker-spinner" />
                )}
              </div>

              {peopleResults.length > 0 && (
                <div className="rec-friend-grid">
                  {peopleResults.map((person) => {
                    const isShared = sharedWithUids.includes(person.uid);
                    return (
                      <button
                        key={person.uid}
                        type="button"
                        className={`rec-friend-option ${isShared ? 'active' : ''}`}
                        onClick={() => toggleShareUid(person)}
                      >
                        <span
                          className="profile-avatar-sm"
                          style={{
                            width: 24,
                            height: 24,
                            fontSize: '0.64rem',
                            backgroundColor: person.avatarColor,
                          }}
                        >
                          {person.avatarUrl ? (
                            <img src={person.avatarUrl} alt={person.name} />
                          ) : (
                            getInitials(person.name)
                          )}
                        </span>
                        <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                          <div style={{ fontSize: '0.78rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {person.name}
                          </div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.66rem', color: 'var(--ink-muted)' }}>
                            @{person.handle}
                          </div>
                        </div>
                        {isShared ? <Check size={12} /> : <UserPlus size={12} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {error && (
            <div style={{ fontSize: '0.8rem', color: 'var(--heart-fill)' }}>{error}</div>
          )}

          <div className="feed-composer-footer" style={{ paddingTop: 4 }}>
            {initialBoard && onCopyLink ? (
              <button
                type="button"
                className="friend-mini-btn"
                onClick={() => {
                  onCopyLink(initialBoard.id);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1800);
                }}
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
                <span>{copied ? 'Link Copied' : 'Copy Board Link'}</span>
              </button>
            ) : (
              <span />
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="icon-btn"
                onClick={onClose}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="primary-btn"
                disabled={saving || !title.trim()}
              >
                {saving && <Loader2 size={14} className="spin" />}
                <span>{isEditing ? 'Save Changes' : 'Create Board'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
