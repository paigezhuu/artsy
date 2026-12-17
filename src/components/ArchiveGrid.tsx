import React from 'react';
import { Heart, Disc3, BookOpen, Film, Tv } from 'lucide-react';
import { MEDIA_META, MediaEntry, RatingScale } from '../types';
import { MediaCover } from './MediaCover';
import { StarRating } from './StarRating';

interface ArchiveGridProps {
  entries: MediaEntry[];
  scale: RatingScale;
  showMediumBadge: boolean;
  sectionAspect: 'portrait' | 'square';
  onSelect: (entry: MediaEntry) => void;
  onToggleFavorite: (id: string) => void;
}

function getMediumIcon(type: MediaEntry['type']) {
  switch (type) {
    case 'book':
      return <BookOpen size={10} />;
    case 'music':
      return <Disc3 size={10} />;
    case 'movie':
      return <Film size={10} />;
    case 'tv':
      return <Tv size={10} />;
  }
}

export const ArchiveGrid: React.FC<ArchiveGridProps> = ({
  entries,
  scale,
  showMediumBadge,
  sectionAspect,
  onSelect,
  onToggleFavorite,
}) => {
  return (
    <div className="archive-grid">
      {entries.map((entry) => {
        const meta = MEDIA_META[entry.type];
        const isMusic = entry.type === 'music';
        const songCount = entry.tracks?.length || 0;

        return (
          <article
            key={entry.id}
            className="media-card"
            onClick={() => onSelect(entry)}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(entry);
              }
            }}
          >
            <div className="card-cover-stage">
              <MediaCover
                entry={entry}
                forceAspect={sectionAspect}
                showVinyl={sectionAspect === 'square' && isMusic}
              />

              <div className="card-floating-badges">
                {showMediumBadge ? (
                  <span className="type-pill">
                    {getMediumIcon(entry.type)}
                    {meta.label}
                  </span>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  className={`fav-chip ${entry.favorite ? 'is-fav' : ''}`}
                  aria-label={entry.favorite ? 'Remove from favorites' : 'Mark as favorite'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(entry.id);
                  }}
                >
                  <Heart
                    size={13}
                    fill={entry.favorite ? 'currentColor' : 'none'}
                    strokeWidth={2}
                  />
                </button>
              </div>
            </div>

            <div className="card-meta">
              <div className="card-title-row">
                <h3 className="card-title">{entry.title}</h3>
                {entry.year && <span className="card-year">{entry.year}</span>}
              </div>

              <div className="card-creator">
                {entry.creator}
                {isMusic && songCount > 0 ? (
                  <span style={{ color: 'var(--ink-muted)' }}>
                    {' '}
                    · {songCount} {songCount === 1 ? 'song' : 'songs'}
                  </span>
                ) : null}
              </div>

              <div className="card-footer-row">
                {entry.rating !== null ? (
                  <StarRating value={entry.rating} scale={scale} size={13} showValue={true} />
                ) : (
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.72rem',
                      color: 'var(--ink-muted)',
                    }}
                  >
                    Unrated
                  </span>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
};
