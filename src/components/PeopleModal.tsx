import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Search,
  Loader2,
  Users,
  UserPlus,
  UserCheck,
  UserMinus,
  Check,
  Clock,
} from 'lucide-react';
import {
  FriendshipRecord,
  PublicProfileRecord,
  searchPublicProfiles,
} from '../services/cloudService';

export type FriendRelation = 'none' | 'friends' | 'outgoing' | 'incoming';

interface PeopleModalProps {
  currentUid?: string | null;
  friendships: FriendshipRecord[];
  friendProfiles: Map<string, PublicProfileRecord>;
  initialTab?: 'friends' | 'requests' | 'find';
  onClose: () => void;
  onSelectProfile: (profile: PublicProfileRecord) => void;
  onSendRequest: (targetUid: string) => Promise<void>;
  onAcceptRequest: (requesterUid: string) => Promise<void>;
  onRemoveFriendship: (otherUid: string, label?: string) => Promise<void>;
  onRequireAuth: () => void;
}

export const PeopleModal: React.FC<PeopleModalProps> = ({
  currentUid,
  friendships,
  friendProfiles,
  initialTab,
  onClose,
  onSelectProfile,
  onSendRequest,
  onAcceptRequest,
  onRemoveFriendship,
  onRequireAuth,
}) => {
  const incomingRequests = useMemo(
    () =>
      currentUid
        ? friendships.filter((f) => f.status === 'pending' && f.recipientUid === currentUid)
        : [],
    [friendships, currentUid]
  );

  const outgoingRequests = useMemo(
    () =>
      currentUid
        ? friendships.filter((f) => f.status === 'pending' && f.requesterUid === currentUid)
        : [],
    [friendships, currentUid]
  );

  const acceptedFriends = useMemo(
    () => (currentUid ? friendships.filter((f) => f.status === 'accepted') : []),
    [friendships, currentUid]
  );

  const defaultTab: 'friends' | 'requests' | 'find' =
    initialTab ||
    (!currentUid
      ? 'find'
      : incomingRequests.length > 0
        ? 'requests'
        : acceptedFriends.length > 0
          ? 'friends'
          : 'find');

  const [tab, setTab] = useState<'friends' | 'requests' | 'find'>(defaultTab);
  const [queryText, setQueryText] = useState('');
  const [results, setResults] = useState<PublicProfileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (tab !== 'find') return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const list = await searchPublicProfiles(queryText);
        if (active) setResults(list);
      } catch {
        if (active) setError('Could not load profiles right now.');
      } finally {
        if (active) setLoading(false);
      }
    }, queryText.trim() ? 240 : 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [queryText, tab]);

  const getRelation = (otherUid: string): FriendRelation => {
    if (!currentUid || otherUid === currentUid) return 'none';
    const match = friendships.find((f) => f.users.includes(otherUid));
    if (!match) return 'none';
    if (match.status === 'accepted') return 'friends';
    return match.requesterUid === currentUid ? 'outgoing' : 'incoming';
  };

  const runAction = async (uid: string, fn: () => Promise<void>) => {
    setBusyUid(uid);
    try {
      await fn();
    } finally {
      setBusyUid(null);
    }
  };

  const renderAvatar = (person: PublicProfileRecord) => {
    const initials = (person.name || 'C')
      .split(' ')
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    return (
      <div
        className="profile-avatar-sm"
        style={{
          width: 38,
          height: 38,
          fontSize: '0.84rem',
          backgroundColor: person.avatarColor,
        }}
      >
        {person.avatarUrl ? <img src={person.avatarUrl} alt={person.name} /> : initials}
      </div>
    );
  };

  const renderPersonRow = (
    person: PublicProfileRecord,
    actions: React.ReactNode
  ) => (
    <div key={person.uid} className="people-row-shell">
      <button
        type="button"
        className="people-row-main"
        onClick={() => {
          onSelectProfile(person);
          onClose();
        }}
      >
        {renderAvatar(person)}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{person.name}</span>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.74rem',
                color: 'var(--ink-muted)',
              }}
            >
              @{person.handle}
            </span>
          </div>
          <div
            style={{
              fontSize: '0.76rem',
              color: 'var(--ink-secondary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              marginTop: 1,
            }}
          >
            {person.bio ||
              (typeof person.entryCount === 'number'
                ? `${person.entryCount} rated`
                : 'Coda member')}
          </div>
        </div>
      </button>

      <div className="friend-action-group">{actions}</div>
    </div>
  );

  const totalRequests = incomingRequests.length + outgoingRequests.length;

  return (
    <div className="backdrop centered" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="modal-card"
        style={{ maxWidth: 540 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={18} />
            <h2>Friends &amp; People</h2>
          </div>
          <button type="button" className="icon-btn square" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Tabs */}
          {currentUid && (
            <div className="filter-pills">
              <button
                type="button"
                className={`filter-pill ${tab === 'friends' ? 'active' : ''}`}
                onClick={() => setTab('friends')}
              >
                Friends ({acceptedFriends.length})
              </button>
              <button
                type="button"
                className={`filter-pill ${tab === 'requests' ? 'active' : ''}`}
                onClick={() => setTab('requests')}
              >
                <span>Requests</span>
                {incomingRequests.length > 0 ? (
                  <span className="notif-badge">{incomingRequests.length}</span>
                ) : totalRequests > 0 ? (
                  <span>({totalRequests})</span>
                ) : null}
              </button>
              <button
                type="button"
                className={`filter-pill ${tab === 'find' ? 'active' : ''}`}
                onClick={() => setTab('find')}
              >
                Find People
              </button>
            </div>
          )}

          {/* TAB 1: FRIENDS LIST */}
          {tab === 'friends' && currentUid && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
              {acceptedFriends.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '28px 16px', color: 'var(--ink-muted)', fontSize: '0.86rem' }}>
                  No friends yet — switch to{' '}
                  <button
                    type="button"
                    onClick={() => setTab('find')}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      fontWeight: 600,
                      textDecoration: 'underline',
                    }}
                  >
                    Find People
                  </button>{' '}
                  to send a friend request!
                </div>
              ) : (
                acceptedFriends.map((f) => {
                  const otherUid = f.users.find((u) => u !== currentUid) || '';
                  const person = friendProfiles.get(otherUid);
                  if (!person) return null;
                  const isBusy = busyUid === otherUid;
                  return renderPersonRow(
                    person,
                    <button
                      type="button"
                      className="friend-mini-btn danger"
                      disabled={isBusy}
                      onClick={() =>
                        runAction(otherUid, () =>
                          onRemoveFriendship(otherUid, `Removed @${person.handle} from friends`)
                        )
                      }
                    >
                      {isBusy ? <Loader2 size={12} className="spin" /> : <UserMinus size={12} />}
                      Unfriend
                    </button>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 2: INCOMING & SENT REQUESTS */}
          {tab === 'requests' && currentUid && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxHeight: 380, overflowY: 'auto' }}>
              <div>
                <span className="drawer-section-label">
                  Incoming Requests ({incomingRequests.length})
                </span>
                {incomingRequests.length === 0 ? (
                  <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', padding: '6px 0' }}>
                    No incoming friend requests right now.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {incomingRequests.map((req) => {
                      const person = friendProfiles.get(req.requesterUid);
                      if (!person) return null;
                      const isBusy = busyUid === req.requesterUid;
                      return renderPersonRow(
                        person,
                        <>
                          <button
                            type="button"
                            className="friend-mini-btn primary"
                            disabled={isBusy}
                            onClick={() =>
                              runAction(req.requesterUid, () =>
                                onAcceptRequest(req.requesterUid)
                              )
                            }
                          >
                            {isBusy ? <Loader2 size={12} className="spin" /> : <Check size={12} />}
                            Accept
                          </button>
                          <button
                            type="button"
                            className="friend-mini-btn danger"
                            disabled={isBusy}
                            onClick={() =>
                              runAction(req.requesterUid, () =>
                                onRemoveFriendship(req.requesterUid, 'Friend request declined')
                              )
                            }
                          >
                            Decline
                          </button>
                        </>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <span className="drawer-section-label">
                  Sent Requests ({outgoingRequests.length})
                </span>
                {outgoingRequests.length === 0 ? (
                  <div style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', padding: '6px 0' }}>
                    No pending outgoing requests.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {outgoingRequests.map((req) => {
                      const person = friendProfiles.get(req.recipientUid);
                      if (!person) return null;
                      const isBusy = busyUid === req.recipientUid;
                      return renderPersonRow(
                        person,
                        <button
                          type="button"
                          className="friend-mini-btn"
                          disabled={isBusy}
                          onClick={() =>
                            runAction(req.recipientUid, () =>
                              onRemoveFriendship(req.recipientUid, 'Friend request canceled')
                            )
                          }
                        >
                          {isBusy ? <Loader2 size={12} className="spin" /> : <X size={12} />}
                          Cancel
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: FIND PEOPLE */}
          {tab === 'find' && (
            <>
              <div style={{ position: 'relative' }}>
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--ink-muted)',
                  }}
                />
                <input
                  autoFocus
                  className="field-input"
                  style={{ paddingLeft: 36 }}
                  placeholder="Search by @username or display name..."
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                />
              </div>

              {error && (
                <div style={{ fontSize: '0.82rem', color: 'var(--heart-fill)' }}>{error}</div>
              )}

              {loading ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    padding: '28px 0',
                    fontSize: '0.86rem',
                    color: 'var(--ink-muted)',
                  }}
                >
                  <Loader2 size={16} className="spin" /> Searching profiles...
                </div>
              ) : results.length === 0 ? (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '28px 16px',
                    fontSize: '0.86rem',
                    color: 'var(--ink-muted)',
                  }}
                >
                  {queryText.trim()
                    ? `No Coda profiles found matching "${queryText}".`
                    : 'No cloud profiles yet — create an account to get started!'}
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    maxHeight: 330,
                    overflowY: 'auto',
                  }}
                >
                  {results.map((person) => {
                    const isMe = Boolean(currentUid && person.uid === currentUid);
                    const relation = getRelation(person.uid);
                    const isBusy = busyUid === person.uid;

                    let actionEl: React.ReactNode = null;
                    if (isMe) {
                      actionEl = (
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.68rem',
                            padding: '3px 8px',
                            borderRadius: 999,
                            background: 'var(--bg-subtle)',
                            color: 'var(--ink-muted)',
                          }}
                        >
                          YOU
                        </span>
                      );
                    } else if (!currentUid) {
                      actionEl = (
                        <button
                          type="button"
                          className="friend-mini-btn"
                          onClick={() => {
                            onClose();
                            onRequireAuth();
                          }}
                        >
                          <UserPlus size={12} /> Add
                        </button>
                      );
                    } else if (relation === 'friends') {
                      actionEl = (
                        <span className="friend-mini-btn friends-pill">
                          <UserCheck size={12} /> Friends
                        </span>
                      );
                    } else if (relation === 'outgoing') {
                      actionEl = (
                        <button
                          type="button"
                          className="friend-mini-btn"
                          disabled={isBusy}
                          onClick={() =>
                            runAction(person.uid, () =>
                              onRemoveFriendship(person.uid, 'Friend request canceled')
                            )
                          }
                          title="Click to cancel request"
                        >
                          {isBusy ? <Loader2 size={12} className="spin" /> : <Clock size={12} />}
                          Requested
                        </button>
                      );
                    } else if (relation === 'incoming') {
                      actionEl = (
                        <button
                          type="button"
                          className="friend-mini-btn primary"
                          disabled={isBusy}
                          onClick={() =>
                            runAction(person.uid, () => onAcceptRequest(person.uid))
                          }
                        >
                          {isBusy ? <Loader2 size={12} className="spin" /> : <Check size={12} />}
                          Accept
                        </button>
                      );
                    } else {
                      actionEl = (
                        <button
                          type="button"
                          className="friend-mini-btn primary"
                          disabled={isBusy}
                          onClick={() =>
                            runAction(person.uid, () => onSendRequest(person.uid))
                          }
                        >
                          {isBusy ? <Loader2 size={12} className="spin" /> : <UserPlus size={12} />}
                          Add Friend
                        </button>
                      );
                    }

                    return renderPersonRow(person, actionEl);
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
