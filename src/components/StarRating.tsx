import React, { useState } from 'react';
import { RatingScale, formatRating } from '../types';

interface StarRatingProps {
  value: number | null;
  scale?: RatingScale;
  onChange?: (val: number | null) => void;
  size?: number;
  showValue?: boolean;
}

export const StarRating: React.FC<StarRatingProps> = ({
  value,
  scale = 'stars',
  onChange,
  size = 15,
  showValue = true,
}) => {
  const [hovered, setHovered] = useState<number | null>(null);
  const interactive = Boolean(onChange);
  const displayVal = hovered !== null ? hovered : value ?? 0;

  // Compact read-only 10-point pill mode
  if (!interactive && scale === 'ten') {
    if (value === null) {
      return (
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
          Unrated
        </span>
      );
    }
    return (
      <span className="rating-pill-ten" title={`${formatRating(value, 'ten')} / 10`}>
        <span>{formatRating(value, 'ten')}</span>
        <span style={{ opacity: 0.65, fontSize: '0.68rem' }}>/10</span>
      </span>
    );
  }

  const handleSelect = (picked: number) => {
    if (!onChange) return;
    // Clicking the active rating clears it to unrated
    onChange(value === picked ? null : picked);
  };

  return (
    <div
      className="star-rating"
      onMouseLeave={() => interactive && setHovered(null)}
      aria-label={value ? `Rated ${formatRating(value, scale)}` : 'Unrated'}
    >
      {[1, 2, 3, 4, 5].map((starIndex) => {
        const fillAmount = Math.max(0, Math.min(1, displayVal - (starIndex - 1)));
        const clipId = `star-clip-${starIndex}-${size}-${Math.round(fillAmount * 10)}`;

        return (
          <span
            key={starIndex}
            className="star-btn-wrap"
            style={{ width: size, height: size }}
          >
            {interactive && (
              <>
                <button
                  type="button"
                  className="star-hit-half left"
                  aria-label={`Rate ${starIndex - 0.5} stars`}
                  onMouseEnter={() => setHovered(starIndex - 0.5)}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelect(starIndex - 0.5);
                  }}
                />
                <button
                  type="button"
                  className="star-hit-half right"
                  aria-label={`Rate ${starIndex} stars`}
                  onMouseEnter={() => setHovered(starIndex)}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelect(starIndex);
                  }}
                />
              </>
            )}
            <svg
              width={size}
              height={size}
              viewBox="0 0 24 24"
              style={{ display: 'block', flexShrink: 0 }}
            >
              <defs>
                <clipPath id={clipId}>
                  <rect x="0" y="0" width={24 * fillAmount} height="24" />
                </clipPath>
              </defs>
              {/* Empty outline */}
              <path
                d="M12 2.4l2.92 5.92 6.53.95-4.73 4.61 1.12 6.5L12 17.3l-5.84 3.08 1.12-6.5-4.73-4.61 6.53-.95L12 2.4z"
                fill="none"
                stroke="var(--border-strong)"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              {/* Filled portion */}
              {fillAmount > 0 && (
                <path
                  d="M12 2.4l2.92 5.92 6.53.95-4.73 4.61 1.12 6.5L12 17.3l-5.84 3.08 1.12-6.5-4.73-4.61 6.53-.95L12 2.4z"
                  fill="var(--star-fill)"
                  stroke="var(--star-fill)"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                  clipPath={`url(#${clipId})`}
                />
              )}
            </svg>
          </span>
        );
      })}
      {showValue && (
        <span className="rating-number">
          {hovered !== null
            ? scale === 'ten'
              ? `${formatRating(hovered, 'ten')}/10`
              : hovered.toFixed(1)
            : value !== null
              ? scale === 'ten'
                ? `${formatRating(value, 'ten')}/10`
                : value.toFixed(1)
              : '—'}
        </span>
      )}
    </div>
  );
};
