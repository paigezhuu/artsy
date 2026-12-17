import React, { useEffect, useState } from 'react';
import { X, Search, Loader2, Users, ArrowRight } from 'lucide-react';
import { PublicProfileRecord, searchPublicProfiles } from '../services/cloudService';

interface PeopleModalProps {
  currentUid?: string | null;
  onClose: () => void;
  onSelectProfile: (profile: PublicProfileRecord) => void;
}

export const PeopleModal: React.FC<PeopleModalProps> = ({
  currentUid,
  onClose,
  onSelectProfile,
}) => {
  const [queryText, setQueryText] = useState('');
  const [results, setResults] = useState<PublicProfileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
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
    }, queryText.trim() ? 260 : 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [queryText]);

  return (
    <div className="backdrop centered" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="modal-card"
        style={{ maxWidth: 500 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={18} />
            <h2>Find Coda Profiles</h2>
          </div>
          <button type="button" className="icon-btn square" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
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
              placeholder="Search by @handle or display name..."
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
                : 'No cloud profiles yet — sign in to publish your Coda profile!'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 340, overflowY: 'auto' }}>
              {results.map((person) => {
                const initials = (person.name || 'C')
                  .split(' ')
                  .map((w) => w[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();
                const isMe = currentUid && person.uid === currentUid;

                return (
                  <button
                    key={person.uid}
                    type="button"
                    className="people-row"
                    onClick={() => {
                      onSelectProfile(person);
                      onClose();
                    }}
                  >
                    <div
                      className="profile-avatar-sm"
                      style={{
                        width: 40,
                        height: 40,
                        fontSize: '0.88rem',
                        backgroundColor: person.avatarColor,
                      }}
                    >
                      {person.avatarUrl ? (
                        <img src={person.avatarUrl} alt={person.name} />
                      ) : (
                        initials
                      )}
                    </div>

                    <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <span style={{ fontWeight: 600, fontSize: '0.92rem' }}>{person.name}</span>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.75rem',
                            color: 'var(--ink-muted)',
                          }}
                        >
                          @{person.handle}
                        </span>
                        {isMe && (
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.64rem',
                              padding: '1px 6px',
                              borderRadius: 999,
                              background: 'var(--bg-subtle)',
                              color: 'var(--ink-secondary)',
                            }}
                          >
                            YOU
                          </span>
                        )}
                      </div>
                      {person.bio && (
                        <div
                          style={{
                            fontSize: '0.78rem',
                            color: 'var(--ink-secondary)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            marginTop: 2,
                          }}
                        >
                          {person.bio}
                        </div>
                      )}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.74rem',
                        color: 'var(--ink-muted)',
                      }}
                    >
                      {typeof person.entryCount === 'number' && (
                        <span>{person.entryCount} rated</span>
                      )}
                      <ArrowRight size={14} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
