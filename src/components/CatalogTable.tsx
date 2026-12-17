import React from 'react';
import { Heart } from 'lucide-react';
import { MEDIA_META, MediaEntry, RatingScale } from '../types';
import { MediaCover } from './MediaCover';
import { StarRating } from './StarRating';

interface CatalogTableProps {
  entries: MediaEntry[];
  scale: RatingScale;
  sectionAspect: 'portrait' | 'square';
  onSelect: (entry: MediaEntry) => void;
  onToggleFavorite: (id: string) => void;
}

export const CatalogTable: React.FC<CatalogTableProps> = ({
  entries,
  scale,
  sectionAspect,
  onSelect,
  onToggleFavorite,
}) => {
  return (
    <div className="catalog-table-wrap">
      <table className="catalog-table">
        <thead>
          <tr>
            <th>Title &amp; Creator</th>
            <th>Type</th>
            <th>Rating</th>
            <th>Notes</th>
            <th style={{ width: 44 }} aria-label="Favorite" />
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const meta = MEDIA_META[entry.type];
            const songCount = entry.tracks?.length || 0;
            const infoLine =
              entry.notes ||
              (entry.type === 'music' && songCount > 0
                ? `${songCount} ${songCount === 1 ? 'song' : 'songs'}`
                : '');

            return (
              <tr key={entry.id} onClick={() => onSelect(entry)}>
                <td>
                  <div className="table-entry-cell">
                    <div className={`table-thumb ${sectionAspect}`}>
                      <MediaCover entry={entry} compact forceAspect={sectionAspect} />
                    </div>
                    <div>
                      <div className="table-title">
                        {entry.title}
                        {entry.year ? (
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.74rem',
                              color: 'var(--ink-muted)',
                              marginLeft: 7,
                              fontWeight: 400,
                            }}
                          >
                            {entry.year}
                          </span>
                        ) : null}
                      </div>
                      <div className="table-creator">{entry.creator}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <span className={`medium-tag ${entry.type}`}>{meta.label}</span>
                </td>
                <td>
                  <StarRating value={entry.rating} scale={scale} size={13} showValue />
                </td>
                <td style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', maxWidth: 320 }}>
                  <div
                    style={{
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {infoLine || '—'}
                  </div>
                </td>
                <td>
                  <button
                    type="button"
                    aria-label="Toggle favorite"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(entry.id);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 4,
                      color: entry.favorite ? 'var(--heart-fill)' : 'var(--ink-muted)',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <Heart size={15} fill={entry.favorite ? 'currentColor' : 'none'} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
