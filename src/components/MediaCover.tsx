import React, { useEffect, useState } from 'react';
import { MediaEntry } from '../types';

interface Palette {
  bg: string;
  accent: string;
  accent2: string;
  text: string;
  muted: string;
}

const PALETTES: Palette[] = [
  { bg: '#22333B', accent: '#C6AC8F', accent2: '#EAE0D5', text: '#F4EFE6', muted: '#B8B0A4' },
  { bg: '#8C3B2B', accent: '#E8B87D', accent2: '#F5E7D3', text: '#FAF4EA', muted: '#E4C4B4' },
  { bg: '#1E2D40', accent: '#D97236', accent2: '#F2C57C', text: '#F4F1EA', muted: '#A9B8C9' },
  { bg: '#263829', accent: '#D4A373', accent2: '#E9EDC9', text: '#F3F2E9', muted: '#A8BCA9' },
  { bg: '#5C2232', accent: '#E09F7D', accent2: '#F5D6BA', text: '#FBF3EC', muted: '#D9AEB8' },
  { bg: '#D8CFC0', accent: '#B84A2E', accent2: '#1F1E1B', text: '#1A1917', muted: '#5F594F' },
  { bg: '#2B2826', accent: '#D4A039', accent2: '#EDE6D6', text: '#F6F2E9', muted: '#A8A095' },
  { bg: '#384E54', accent: '#E07A5F', accent2: '#F2CC8F', text: '#F4F1DE', muted: '#B5C5C8' },
  { bg: '#3B2F4A', accent: '#E29578', accent2: '#FFDDD2', text: '#F7F2F9', muted: '#C4B6D4' },
  { bg: '#C5B89E', accent: '#234461', accent2: '#8F3D2E', text: '#1C1A17', muted: '#575044' },
  { bg: '#1B3B36', accent: '#E7B16A', accent2: '#C8553D', text: '#F2F0E6', muted: '#9DB8B2' },
  { bg: '#4E3829', accent: '#D9AE61', accent2: '#E5D3B3', text: '#FAF3E7', muted: '#CCB6A2' },
];

interface MediaCoverProps {
  entry: Pick<
    MediaEntry,
    'title' | 'creator' | 'year' | 'type' | 'coverUrl' | 'coverSeed' | 'subtitleMeta'
  >;
  compact?: boolean;
  showVinyl?: boolean;
  forceAspect?: 'portrait' | 'square';
}

export const MediaCover: React.FC<MediaCoverProps> = ({
  entry,
  compact = false,
  showVinyl = false,
  forceAspect,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [entry.coverUrl]);

  const seed = Math.abs(entry.coverSeed || 7);
  const palette = PALETTES[seed % PALETTES.length];
  const motif = seed % 5;
  const isMusic = entry.type === 'music';
  const isSquare = forceAspect ? forceAspect === 'square' : isMusic;
  const useMixedAlbumMat = isMusic && forceAspect === 'portrait' && !compact;

  const hasValidUrl = Boolean(entry.coverUrl && !imgFailed);

  const renderArtwork = () => {
    if (hasValidUrl) {
      return (
        <img
          src={entry.coverUrl}
          alt={`${entry.title} cover`}
          className="card-cover-img"
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
        />
      );
    }

    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          backgroundColor: palette.bg,
          color: palette.text,
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: compact ? '6px' : isSquare ? '14px' : '15px 14px',
          overflow: 'hidden',
          userSelect: 'none',
        }}
      >
        <svg
          viewBox={isSquare ? '0 0 200 200' : '0 0 200 300'}
          preserveAspectRatio="xMidYMid slice"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
          }}
        >
          {entry.type === 'music' && motif === 0 && (
            <>
              <circle cx="145" cy="60" r="78" fill={palette.accent} opacity="0.28" />
              <circle
                cx="145"
                cy="60"
                r="44"
                fill="none"
                stroke={palette.accent2}
                strokeWidth="1.5"
                opacity="0.5"
              />
              <circle cx="145" cy="60" r="14" fill={palette.accent} opacity="0.7" />
            </>
          )}
          {entry.type === 'music' && motif !== 0 && (
            <>
              <rect x="0" y="112" width="200" height="88" fill={palette.accent} opacity="0.2" />
              <circle cx="100" cy="112" r="56" fill={palette.accent} opacity="0.34" />
              <line
                x1="16"
                y1="112"
                x2="184"
                y2="112"
                stroke={palette.accent2}
                strokeWidth="1"
                opacity="0.55"
              />
            </>
          )}

          {entry.type === 'book' && (
            <>
              {motif % 2 === 0 ? (
                <>
                  <path
                    d="M 40 245 L 40 135 A 60 60 0 0 1 160 135 L 160 245 Z"
                    fill={palette.accent}
                    opacity="0.22"
                  />
                  <path
                    d="M 55 245 L 55 140 A 45 45 0 0 1 145 140 L 145 245"
                    fill="none"
                    stroke={palette.accent2}
                    strokeWidth="1.2"
                    opacity="0.45"
                  />
                </>
              ) : (
                <>
                  <rect
                    x="18"
                    y="18"
                    width="164"
                    height="264"
                    fill="none"
                    stroke={palette.accent}
                    strokeWidth="1.2"
                    opacity="0.45"
                  />
                  <circle cx="100" cy="175" r="46" fill={palette.accent} opacity="0.26" />
                  <circle cx="100" cy="175" r="24" fill={palette.accent2} opacity="0.22" />
                </>
              )}
            </>
          )}

          {entry.type === 'movie' && (
            <>
              <rect x="14" y="88" width="172" height="106" fill={palette.accent} opacity="0.2" />
              <circle cx="100" cy="141" r="38" fill={palette.accent} opacity="0.42" />
              <line
                x1="14"
                y1="88"
                x2="186"
                y2="88"
                stroke={palette.accent2}
                strokeWidth="1"
                opacity="0.5"
              />
              <line
                x1="14"
                y1="194"
                x2="186"
                y2="194"
                stroke={palette.accent2}
                strokeWidth="1"
                opacity="0.5"
              />
            </>
          )}

          {entry.type === 'tv' && (
            <>
              <rect
                x="16"
                y="16"
                width="168"
                height="268"
                rx="10"
                fill="none"
                stroke={palette.accent}
                strokeWidth="1.2"
                opacity="0.35"
              />
              <path
                d="M 16 205 Q 100 155 184 205 L 184 284 L 16 284 Z"
                fill={palette.accent}
                opacity="0.25"
              />
              <circle cx="144" cy="86" r="26" fill={palette.accent2} opacity="0.24" />
            </>
          )}
        </svg>

        {!compact ? (
          <>
            <div
              style={{
                position: 'relative',
                zIndex: 1,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.58rem',
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: palette.muted,
                paddingTop: entry.type === 'book' ? '2px' : '0',
                paddingLeft: entry.type === 'book' ? '6px' : '0',
              }}
            >
              <span>
                {entry.type === 'movie'
                  ? 'ARCHIVE FILM'
                  : entry.type === 'tv'
                    ? entry.subtitleMeta || 'SERIES'
                    : entry.type === 'music'
                      ? 'ALBUM · EP'
                      : 'EDITION'}
              </span>
              {entry.year && <span>{entry.year}</span>}
            </div>

            <div
              style={{
                position: 'relative',
                zIndex: 1,
                paddingLeft: entry.type === 'book' ? '6px' : '0',
              }}
            >
              <div
                style={{
                  fontFamily: 'var(--font-serif)',
                  fontSize: isSquare ? '1.15rem' : '1.22rem',
                  fontWeight: 500,
                  lineHeight: 1.12,
                  letterSpacing: '-0.02em',
                  display: '-webkit-box',
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                  marginBottom: '6px',
                }}
              >
                {entry.title}
              </div>
              <div
                style={{
                  fontFamily: 'var(--font-sans)',
                  fontSize: '0.72rem',
                  color: palette.muted,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {entry.creator}
              </div>
            </div>
          </>
        ) : (
          <div
            style={{
              position: 'relative',
              zIndex: 1,
              margin: 'auto',
              fontFamily: 'var(--font-serif)',
              fontSize: '0.8rem',
              fontWeight: 600,
              textAlign: 'center',
              lineHeight: 1,
            }}
          >
            {entry.title.slice(0, 2).toUpperCase()}
          </div>
        )}
      </div>
    );
  };

  if (useMixedAlbumMat) {
    return (
      <div className="card-cover-frame portrait">
        <div
          className="mixed-album-mat"
          style={{ backgroundColor: palette.bg }}
        >
          {hasValidUrl && (
            <img
              src={entry.coverUrl}
              alt=""
              aria-hidden="true"
              className="mixed-album-blur"
              referrerPolicy="no-referrer"
            />
          )}
          <div className="mixed-album-inner">{renderArtwork()}</div>
        </div>
      </div>
    );
  }

  if (showVinyl && isSquare) {
    return (
      <div style={{ position: 'relative', width: '100%' }}>
        <div
          className="vinyl-disc"
          style={{ ['--disc-label' as string]: palette.accent }}
          aria-hidden="true"
        />
        <div className="card-cover-frame square">{renderArtwork()}</div>
      </div>
    );
  }

  return (
    <div
      className={`card-cover-frame ${isSquare ? 'square' : 'portrait'} ${
        entry.type === 'book' ? 'book' : ''
      }`}
    >
      {renderArtwork()}
    </div>
  );
};
