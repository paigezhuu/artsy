import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Disc3,
  EyeOff,
  Film,
  Globe,
  LayoutGrid,
  Loader2,
  Lock,
  Music,
  Pencil,
  Plus,
  Search,
  Share2,
  Trash2,
  Tv,
  Users,
  X,
} from 'lucide-react';
import {
  MEDIA_META,
  MediaEntry,
  RatingScale,
  formatRating,
  isMediaInLibrary,
} from '../types';
import {
  AttachedPostMedia,
  BoardItem,
  BoardRecord,
  PublicProfileRecord,
  deleteBoard,
  updateBoard,
} from '../services/cloudService';
import { searchMediaOnline, searchSongsOnline } from '../services/lookupService';
import { MediaCover } from './MediaCover';

type LinkSearchKind = 'book' | 'song' | 'music' | 'movie' | 'tv';
type PickerTab = 'search' | 'shelf';

const LINK_SEARCH_KINDS: {
  value: LinkSearchKind;
  label: string;
  placeholder: string;
  icon: React.ReactNode;
}[] = [
  { value: 'book', label: 'Book', placeholder: 'Search books or authors...', icon: <BookOpen size={12} /> },
  { value: 'song', label: 'Song', placeholder: 'Search songs or artists...', icon: <Music size={12} /> },
  { value: 'music', label: 'Album', placeholder: 'Search albums or EPs...', icon: <Disc3 size={12} /> },
  { value: 'movie', label: 'Movie', placeholder: 'Search movies...', icon: <Film size={12} /> },
  { value: 'tv', label: 'TV Show', placeholder: 'Search TV shows...', icon: <Tv size={12} /> },
];

const MAX_BOARD_ITEMS = 40;

function seedFromString(input: string): number {
  let hash = 7;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) % 997;
  }
  return Math.max(1, hash);
}

function getInitials(name?: string): string {
  return (name || 'C')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function itemMatchKey(item: Pick<BoardItem, 'type' | 'isSong' | 'title' | 'creator'>): string {
  return `${item.type}::${item.isSong ? 'song' : 'work'}::${item.title.toLowerCase()}::${item.creator.toLowerCase()}`;
}

export interface BoardPreviewCardProps {
  board: BoardRecord;
  owner?: PublicProfileRecord;
  showOwner?: boolean;
  onClick: () => void;
}

export const BoardPreviewCard: React.FC<BoardPreviewCardProps> = ({
  board,
  owner,
  showOwner = false,
  onClick,
}) => {
  const previewItems = board.items.slice(0, 4);
  const slots = [0, 1, 2, 3];

  return (
    <button type="button" className="board-card" onClick={onClick}>
      <div className={`board-collage-preview count-${Math.min(4, previewItems.length)}`}>
        {previewItems.length === 0 ? (
          <div className="board-collage-empty">
            <LayoutGrid size={22} />
            <span>Empty collage</span>
          </div>
        ) : (
          slots.map((slotIdx) => {
            const item = previewItems[slotIdx];
            if (!item) {
              return <div key={slotIdx} className="board-collage-placeholder" />;
            }
            return (
              <div key={item.id || slotIdx} className="board-collage-tile">
                <MediaCover
                  entry={{
                    title: item.albumTitle || item.title,
                    creator: item.creator,
                    year: item.year,
                    type: item.type,
                    coverUrl: item.coverUrl || undefined,
                    coverSeed: item.coverSeed,
                  }}
                  compact
                  forceAspect="portrait"
                />
              </div>
            );
          })
        )}
      </div>

      <div className="board-card-body">
        <div className="board-card-title-row">
          <h3 className="board-card-title">{board.title}</h3>
          <span className="board-card-count">
            {board.items.length} {board.items.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        {board.description && (
          <p className="board-card-desc">{board.description}</p>
        )}

        <div className="board-card-meta">
          {board.visibility === 'public' ? (
            <span className="board-vis-pill public">
              {board.showOnProfile ? <Globe size={11} /> : <EyeOff size={11} />}
              {board.showOnProfile ? 'Public · On Profile' : 'Public · Off Profile'}
            </span>
          ) : (
            <span className="board-vis-pill private">
              <Lock size={11} />
              {board.sharedWithUids.length > 0
                ? `Private · Shared (${board.sharedWithUids.length})`
                : 'Private'}
            </span>
          )}

          {showOwner && owner && (
            <span className="board-owner-chip">
              <span
                className="profile-avatar-sm"
                style={{
                  width: 18,
                  height: 18,
                  fontSize: '0.56rem',
                  backgroundColor: owner.avatarColor,
                }}
              >
                {owner.avatarUrl ? (
                  <img src={owner.avatarUrl} alt={owner.name} />
                ) : (
                  getInitials(owner.name)
                )}
              </span>
              <span>@{owner.handle}</span>
            </span>
          )}
        </div>
      </div>
    </button>
  );
};

interface BoardsViewProps {
  myBoards: BoardRecord[];
  sharedBoards: BoardRecord[];
  activeBoard: BoardRecord | null;
  loadingBoard: boolean;
  entries: MediaEntry[];
  profilesMap: Map<string, PublicProfileRecord>;
  currentUid?: string;
  scale: RatingScale;
  onSelectBoard: (board: BoardRecord) => void;
  onCloseBoard: () => void;
  onOpenCreateModal: () => void;
  onOpenEditModal: (board: BoardRecord) => void;
  onBoardUpdated: (board: BoardRecord) => void;
  onBoardDeleted: (boardId: string) => void;
  onAddItemToLibrary: (media: AttachedPostMedia) => void;
  onSelectProfile: (profile: PublicProfileRecord) => void;
  onCopyBoardLink: (boardId: string) => void;
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
  onNotify: (msg: string) => void;
}

export const BoardsView: React.FC<BoardsViewProps> = ({
  myBoards,
  sharedBoards,
  activeBoard,
  loadingBoard,
  entries,
  profilesMap,
  currentUid,
  scale,
  onSelectBoard,
  onCloseBoard,
  onOpenCreateModal,
  onOpenEditModal,
  onBoardUpdated,
  onBoardDeleted,
  onAddItemToLibrary,
  onSelectProfile,
  onCopyBoardLink,
  onOpenAuth,
  onNotify,
}) => {
  const [tab, setTab] = useState<'mine' | 'shared'>('mine');

  // Add Media to Board inline panel state
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<PickerTab>('search');
  const [searchKind, setSearchKind] = useState<LinkSearchKind>('book');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<BoardItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [shelfQuery, setShelfQuery] = useState('');

  const [busyMutation, setBusyMutation] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Reset sub-panel state when switching active board
  useEffect(() => {
    setPickerOpen(false);
    setEditingNoteId(null);
    setConfirmDelete(false);
  }, [activeBoard?.id]);

  // Debounced catalog search for adding media to a board
  useEffect(() => {
    if (!pickerOpen || pickerTab !== 'search') return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        if (searchKind === 'song') {
          const songs = await searchSongsOnline(trimmed, controller.signal);
          if (!controller.signal.aborted) {
            setSearchResults(
              songs.map((s) => ({
                id: `bi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                type: 'music',
                isSong: true,
                title: s.title,
                creator: s.creator,
                albumTitle: s.albumTitle || null,
                year: s.year,
                rating: null,
                coverUrl: s.coverUrl || null,
                coverSeed: seedFromString(`${s.title}-${s.creator}`),
                deezerAlbumId: s.deezerAlbumId ?? null,
                itunesCollectionId: s.itunesCollectionId ?? null,
              }))
            );
          }
        } else {
          const items = await searchMediaOnline(searchKind, trimmed, controller.signal);
          if (!controller.signal.aborted) {
            setSearchResults(
              items.map((r) => ({
                id: `bi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                type: r.type,
                isSong: false,
                title: r.title,
                creator: r.creator,
                albumTitle: null,
                year: r.year,
                rating: null,
                coverUrl: r.coverUrl || null,
                coverSeed: seedFromString(`${r.title}-${r.creator}`),
                deezerAlbumId: r.deezerAlbumId ?? null,
                itunesCollectionId: r.itunesCollectionId ?? null,
              }))
            );
          }
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.error('Board catalog search error:', err);
          setSearchResults([]);
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [pickerOpen, pickerTab, searchKind, searchQuery]);

  const shelfCandidates = useMemo<BoardItem[]>(() => {
    const q = shelfQuery.trim().toLowerCase();
    const list: BoardItem[] = [];

    for (const e of entries) {
      const entryMatches =
        !q ||
        e.title.toLowerCase().includes(q) ||
        e.creator.toLowerCase().includes(q) ||
        MEDIA_META[e.type].label.toLowerCase().includes(q);
      if (entryMatches) {
        list.push({
          id: `bi-entry-${e.id}`,
          type: e.type,
          isSong: false,
          title: e.title,
          creator: e.creator,
          albumTitle: null,
          year: e.year,
          rating: e.rating,
          coverUrl: e.coverUrl || null,
          coverSeed: e.coverSeed,
          deezerAlbumId: e.deezerAlbumId ?? null,
          itunesCollectionId: e.itunesCollectionId ?? null,
        });
      }
      if (e.type === 'music' && e.tracks) {
        for (const t of e.tracks) {
          const trackMatches = q
            ? t.title.toLowerCase().includes(q) ||
              e.creator.toLowerCase().includes(q) ||
              e.title.toLowerCase().includes(q)
            : Boolean(t.favorite || t.rating !== null);
          if (trackMatches) {
            list.push({
              id: `bi-trk-${e.id}-${t.id}`,
              type: 'music',
              isSong: true,
              title: t.title,
              creator: e.creator,
              albumTitle: e.title,
              year: e.year,
              rating: t.rating,
              coverUrl: e.coverUrl || null,
              coverSeed: e.coverSeed,
              deezerAlbumId: e.deezerAlbumId ?? null,
              itunesCollectionId: e.itunesCollectionId ?? null,
            });
          }
        }
      }
    }
    return list.slice(0, 32);
  }, [entries, shelfQuery]);

  const activeBoardItemKeys = useMemo(
    () => new Set((activeBoard?.items || []).map(itemMatchKey)),
    [activeBoard]
  );

  const saveBoardItems = async (nextItems: BoardItem[], toastMsg?: string) => {
    if (!activeBoard) return;
    setBusyMutation(true);
    try {
      const updated = await updateBoard(activeBoard, { items: nextItems });
      onBoardUpdated(updated);
      if (toastMsg) onNotify(toastMsg);
    } catch (err) {
      console.error('Update board items failed:', err);
      onNotify('Could not update board');
    } finally {
      setBusyMutation(false);
    }
  };

  const handleTogglePinItem = async (candidate: BoardItem) => {
    if (!activeBoard) return;
    const key = itemMatchKey(candidate);
    if (activeBoardItemKeys.has(key)) {
      const next = activeBoard.items.filter((i) => itemMatchKey(i) !== key);
      await saveBoardItems(next, `Removed "${candidate.title}"`);
      return;
    }
    if (activeBoard.items.length >= MAX_BOARD_ITEMS) {
      onNotify(`Boards can hold up to ${MAX_BOARD_ITEMS} items`);
      return;
    }
    const freshItem: BoardItem = {
      ...candidate,
      id: `bi-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    };
    await saveBoardItems([...activeBoard.items, freshItem], `Added "${candidate.title}" to board`);
  };

  const handleMoveItem = async (index: number, delta: -1 | 1) => {
    if (!activeBoard) return;
    const target = index + delta;
    if (target < 0 || target >= activeBoard.items.length) return;
    const next = [...activeBoard.items];
    [next[index], next[target]] = [next[target], next[index]];
    await saveBoardItems(next);
  };

  const handleSaveNote = async (itemId: string) => {
    if (!activeBoard) return;
    const next = activeBoard.items.map((it) =>
      it.id === itemId ? { ...it, note: noteDraft.trim().slice(0, 300) } : it
    );
    setEditingNoteId(null);
    await saveBoardItems(next, 'Caption saved');
  };

  const handleDeleteBoard = async () => {
    if (!activeBoard) return;
    setBusyMutation(true);
    try {
      await deleteBoard(activeBoard.id);
      onBoardDeleted(activeBoard.id);
      onNotify(`Deleted "${activeBoard.title}"`);
    } catch (err) {
      console.error('Delete board failed:', err);
      onNotify('Could not delete board');
    } finally {
      setBusyMutation(false);
    }
  };

  // =========================================================================
  // LOADING STATE (e.g. opening shared ?board= link)
  // =========================================================================
  if (loadingBoard) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          padding: '80px 0',
          color: 'var(--ink-muted)',
        }}
      >
        <Loader2 size={18} className="spin" /> Loading board...
      </div>
    );
  }

  // =========================================================================
  // EXPANDED BOARD COLLAGE DETAIL VIEW
  // =========================================================================
  if (activeBoard) {
    const isOwner = Boolean(currentUid && activeBoard.ownerUid === currentUid);
    const owner = profilesMap.get(activeBoard.ownerUid);
    const activeSearchMeta =
      LINK_SEARCH_KINDS.find((k) => k.value === searchKind) || LINK_SEARCH_KINDS[0];

    return (
      <div className="board-detail-page">
        <div className="board-detail-top-bar">
          <button type="button" className="icon-btn" onClick={onCloseBoard}>
            <ArrowLeft size={14} /> Back to Boards
          </button>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {isOwner ? (
              <>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => setPickerOpen((v) => !v)}
                >
                  <Plus size={14} />
                  <span>{pickerOpen ? 'Done Adding' : 'Add Media'}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onOpenEditModal(activeBoard)}
                >
                  <Share2 size={13} />
                  <span>Share & Privacy</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onCopyBoardLink(activeBoard.id)}
                >
                  <Copy size={13} />
                  <span>Copy Link</span>
                </button>
                {!confirmDelete ? (
                  <button
                    type="button"
                    className="icon-btn square"
                    title="Delete board"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={14} />
                  </button>
                ) : (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="friend-mini-btn danger"
                      disabled={busyMutation}
                      onClick={handleDeleteBoard}
                    >
                      {busyMutation ? <Loader2 size={12} className="spin" /> : 'Confirm Delete'}
                    </button>
                    <button
                      type="button"
                      className="friend-mini-btn"
                      onClick={() => setConfirmDelete(false)}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </>
            ) : (
              <button
                type="button"
                className="icon-btn"
                onClick={() => onCopyBoardLink(activeBoard.id)}
              >
                <Copy size={13} />
                <span>Copy Link</span>
              </button>
            )}
          </div>
        </div>

        {/* Board Hero */}
        <section className="board-detail-hero">
          <div className="board-detail-title-line">
            <h1>{activeBoard.title}</h1>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              {activeBoard.visibility === 'public' ? (
                <span className="board-vis-pill public">
                  {activeBoard.showOnProfile ? <Globe size={11} /> : <EyeOff size={11} />}
                  {activeBoard.showOnProfile ? 'Public · On Profile' : 'Public · Hidden from Profile'}
                </span>
              ) : (
                <span className="board-vis-pill private">
                  <Lock size={11} />
                  {activeBoard.sharedWithUids.length > 0
                    ? `Private · Shared with ${activeBoard.sharedWithUids.length}`
                    : 'Private'}
                </span>
              )}
              <span className="shelf-bar-total">
                {activeBoard.items.length} {activeBoard.items.length === 1 ? 'item' : 'items'}
              </span>
            </div>
          </div>

          {activeBoard.description && (
            <p className="board-detail-desc">{activeBoard.description}</p>
          )}

          {owner && (
            <button
              type="button"
              className="notif-sender-btn"
              onClick={() => onSelectProfile(owner)}
              style={{ marginTop: 4 }}
            >
              <span
                className="profile-avatar-sm"
                style={{
                  width: 24,
                  height: 24,
                  fontSize: '0.64rem',
                  backgroundColor: owner.avatarColor,
                }}
              >
                {owner.avatarUrl ? (
                  <img src={owner.avatarUrl} alt={owner.name} />
                ) : (
                  getInitials(owner.name)
                )}
              </span>
              <span>
                Curated by <strong>{owner.name}</strong>{' '}
                <span className="feed-handle">@{owner.handle}</span>
              </span>
            </button>
          )}
        </section>

        {/* Owner Inline Add-to-Board Picker */}
        {isOwner && pickerOpen && (
          <section className="feed-attach-picker" style={{ marginBottom: 20 }}>
            <div className="feed-linker-top">
              <div className="music-subtoggle" role="tablist" aria-label="Add media source">
                <button
                  type="button"
                  role="tab"
                  aria-selected={pickerTab === 'search'}
                  className={pickerTab === 'search' ? 'active' : ''}
                  onClick={() => setPickerTab('search')}
                >
                  Search Catalog
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={pickerTab === 'shelf'}
                  className={pickerTab === 'shelf' ? 'active' : ''}
                  onClick={() => setPickerTab('shelf')}
                >
                  My Shelf ({entries.length})
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="feed-count-label">
                  {activeBoard.items.length}/{MAX_BOARD_ITEMS} pinned
                </span>
                <button
                  type="button"
                  className="track-icon-btn"
                  onClick={() => setPickerOpen(false)}
                  aria-label="Close picker"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {pickerTab === 'search' ? (
              <>
                <div className="feed-linker-kinds">
                  {LINK_SEARCH_KINDS.map((k) => (
                    <button
                      key={k.value}
                      type="button"
                      className={`filter-pill ${searchKind === k.value ? 'active' : ''}`}
                      onClick={() => {
                        setSearchKind(k.value);
                        setSearchResults([]);
                      }}
                    >
                      {k.icon}
                      {k.label}
                    </button>
                  ))}
                </div>

                <div className="feed-linker-search-wrap">
                  <Search size={14} className="feed-linker-search-icon" />
                  <input
                    type="text"
                    className="field-input"
                    style={{ paddingLeft: 32 }}
                    placeholder={activeSearchMeta.placeholder}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    autoFocus
                  />
                  {searching && <Loader2 size={14} className="spin feed-linker-spinner" />}
                </div>

                {searchQuery.trim().length < 2 ? (
                  <div className="feed-linker-hint">
                    Search any book, song, album, movie, or TV show to pin onto this board.
                  </div>
                ) : !searching && searchResults.length === 0 ? (
                  <div className="feed-linker-hint">
                    No results found for “{searchQuery.trim()}”.
                  </div>
                ) : (
                  <div className="feed-attach-grid">
                    {searchResults.map((cand) => {
                      const key = itemMatchKey(cand);
                      const isPinned = activeBoardItemKeys.has(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={busyMutation}
                          className={`feed-attach-option ${isPinned ? 'selected' : ''}`}
                          onClick={() => handleTogglePinItem(cand)}
                        >
                          <div style={{ width: 32, flexShrink: 0 }}>
                            <MediaCover
                              entry={{
                                title: cand.albumTitle || cand.title,
                                creator: cand.creator,
                                year: cand.year,
                                type: cand.type,
                                coverUrl: cand.coverUrl || undefined,
                                coverSeed: cand.coverSeed,
                              }}
                              compact
                              forceAspect="portrait"
                            />
                          </div>
                          <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                            <div className="shelf-picker-title">{cand.title}</div>
                            <div className="shelf-picker-sub">
                              {cand.isSong ? 'Song' : MEDIA_META[cand.type].label} ·{' '}
                              {cand.creator}
                              {cand.isSong && cand.albumTitle ? ` · ${cand.albumTitle}` : ''}
                            </div>
                          </div>
                          <span className="feed-attach-state">
                            {isPinned ? 'Pinned' : '+ Pin'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="feed-linker-search-wrap">
                  <Search size={14} className="feed-linker-search-icon" />
                  <input
                    type="text"
                    className="field-input"
                    style={{ paddingLeft: 32 }}
                    placeholder="Filter your shelf & songs..."
                    value={shelfQuery}
                    onChange={(e) => setShelfQuery(e.target.value)}
                    autoFocus
                  />
                </div>
                {entries.length === 0 ? (
                  <div className="feed-linker-hint">
                    Your shelf is empty — switch to <strong>Search Catalog</strong> to pin any title.
                  </div>
                ) : (
                  <div className="feed-attach-grid">
                    {shelfCandidates.map((cand) => {
                      const key = itemMatchKey(cand);
                      const isPinned = activeBoardItemKeys.has(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={busyMutation}
                          className={`feed-attach-option ${isPinned ? 'selected' : ''}`}
                          onClick={() => handleTogglePinItem(cand)}
                        >
                          <div style={{ width: 32, flexShrink: 0 }}>
                            <MediaCover
                              entry={{
                                title: cand.albumTitle || cand.title,
                                creator: cand.creator,
                                year: cand.year,
                                type: cand.type,
                                coverUrl: cand.coverUrl || undefined,
                                coverSeed: cand.coverSeed,
                              }}
                              compact
                              forceAspect="portrait"
                            />
                          </div>
                          <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                            <div className="shelf-picker-title">{cand.title}</div>
                            <div className="shelf-picker-sub">
                              {cand.isSong ? 'Song' : MEDIA_META[cand.type].label} ·{' '}
                              {cand.creator}
                              {cand.rating !== null && cand.rating !== undefined
                                ? ` · ${formatRating(cand.rating, scale)}${scale === 'ten' ? '/10' : '★'}`
                                : ''}
                            </div>
                          </div>
                          <span className="feed-attach-state">
                            {isPinned ? 'Pinned' : '+ Pin'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* Pinterest-Style Collage Grid */}
        {activeBoard.items.length === 0 ? (
          <div className="empty-state">
            <LayoutGrid size={28} color="var(--ink-muted)" />
            <h3>This board is empty</h3>
            <p>
              {isOwner
                ? 'Start collaging books, songs, albums, movies, and TV shows together into this board.'
                : 'No items have been pinned to this board yet.'}
            </p>
            {isOwner && (
              <button
                type="button"
                className="primary-btn"
                onClick={() => setPickerOpen(true)}
              >
                <Plus size={14} /> Add Media to Board
              </button>
            )}
          </div>
        ) : (
          <div className="board-items-grid">
            {activeBoard.items.map((item, idx) => {
              const alreadyAdded = isMediaInLibrary(entries, {
                type: item.type,
                isSong: item.isSong,
                title: item.title,
                creator: item.creator,
                albumTitle: item.albumTitle,
                deezerAlbumId: item.deezerAlbumId,
                itunesCollectionId: item.itunesCollectionId,
              });
              const isEditingNote = editingNoteId === item.id;

              return (
                <article key={item.id} className="board-pin-card">
                  <div className="board-pin-cover-stage">
                    <MediaCover
                      entry={{
                        title: item.albumTitle || item.title,
                        creator: item.creator,
                        year: item.year,
                        type: item.type,
                        coverUrl: item.coverUrl || undefined,
                        coverSeed: item.coverSeed,
                      }}
                      forceAspect="portrait"
                    />
                    <div className="card-floating-badges">
                      <span className="type-pill">
                        {item.isSong ? 'Song' : MEDIA_META[item.type].label}
                      </span>
                    </div>

                    {isOwner && (
                      <div className="shelf-edit-overlay">
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button
                            type="button"
                            className="shelf-ctrl-btn"
                            title="Move left"
                            disabled={idx === 0 || busyMutation}
                            onClick={() => handleMoveItem(idx, -1)}
                          >
                            <ChevronLeft size={14} />
                          </button>
                          <button
                            type="button"
                            className="shelf-ctrl-btn"
                            title="Move right"
                            disabled={idx === activeBoard.items.length - 1 || busyMutation}
                            onClick={() => handleMoveItem(idx, 1)}
                          >
                            <ChevronRight size={14} />
                          </button>
                        </div>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button
                            type="button"
                            className="shelf-ctrl-btn"
                            title="Add or edit caption"
                            onClick={() => {
                              setEditingNoteId(item.id);
                              setNoteDraft(item.note || '');
                            }}
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            className="shelf-ctrl-btn remove"
                            title="Remove from board"
                            disabled={busyMutation}
                            onClick={() =>
                              saveBoardItems(
                                activeBoard.items.filter((x) => x.id !== item.id),
                                `Removed "${item.title}"`
                              )
                            }
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="board-pin-info">
                    <div className="board-pin-title">{item.title}</div>
                    <div className="board-pin-sub">
                      {item.creator}
                      {item.isSong && item.albumTitle ? ` · ${item.albumTitle}` : ''}
                      {item.year ? ` · ${item.year}` : ''}
                    </div>

                    {isEditingNote ? (
                      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                        <input
                          type="text"
                          className="field-input"
                          style={{ padding: '5px 8px', fontSize: '0.78rem' }}
                          placeholder="Add a short note..."
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          maxLength={300}
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveNote(item.id);
                            if (e.key === 'Escape') setEditingNoteId(null);
                          }}
                        />
                        <button
                          type="button"
                          className="friend-mini-btn primary"
                          onClick={() => handleSaveNote(item.id)}
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      item.note && <p className="board-pin-note">“{item.note}”</p>
                    )}

                    <div className="board-pin-footer">
                      {alreadyAdded ? (
                        <span className="friend-mini-btn added-pill">
                          <Check size={11} /> Added
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="friend-mini-btn"
                          onClick={() =>
                            onAddItemToLibrary({
                              type: item.type,
                              isSong: item.isSong,
                              title: item.title,
                              creator: item.creator,
                              albumTitle: item.albumTitle,
                              year: item.year,
                              rating: null,
                              coverUrl: item.coverUrl,
                              coverSeed: item.coverSeed,
                              deezerAlbumId: item.deezerAlbumId,
                              itunesCollectionId: item.itunesCollectionId,
                            })
                          }
                        >
                          <Plus size={11} /> Add
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // BOARDS INDEX VIEW (MY BOARDS + SHARED WITH ME)
  // =========================================================================
  if (!currentUid) {
    return (
      <div className="empty-state" style={{ marginTop: 12 }}>
        <LayoutGrid size={28} color="var(--ink-muted)" />
        <h3>Media Boards</h3>
        <p>
          Sign in to create Pinterest-style boards collaging books, songs, albums, movies, and TV shows — keep them private, share with friends, or showcase them on your profile.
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
    );
  }

  const visibleBoards = tab === 'mine' ? myBoards : sharedBoards;

  return (
    <div className="boards-page">
      <div className="section-header" style={{ marginBottom: 16 }}>
        <div className="section-title-group">
          <h1>Boards</h1>
        </div>
        <button type="button" className="primary-btn" onClick={onOpenCreateModal}>
          <Plus size={15} />
          <span>New Board</span>
        </button>
      </div>

      <div className="filter-bar" style={{ marginBottom: 20 }}>
        <div className="filter-pills">
          <button
            type="button"
            className={`filter-pill ${tab === 'mine' ? 'active' : ''}`}
            onClick={() => setTab('mine')}
          >
            <LayoutGrid size={12} />
            My Boards ({myBoards.length})
          </button>
          <button
            type="button"
            className={`filter-pill ${tab === 'shared' ? 'active' : ''}`}
            onClick={() => setTab('shared')}
          >
            <Users size={12} />
            Shared with Me ({sharedBoards.length})
          </button>
        </div>
      </div>

      {visibleBoards.length === 0 ? (
        <div className="empty-state">
          <LayoutGrid size={28} color="var(--ink-muted)" />
          <h3>
            {tab === 'mine' ? 'Create your first board' : 'No shared boards yet'}
          </h3>
          <p>
            {tab === 'mine'
              ? 'Collage books, songs, albums, movies, and TV shows into themed moodboards. Choose whether each board is public (on or off your profile) or private & shareable.'
              : 'When a friend or Coda member shares a private board with you, it will appear right here.'}
          </p>
          {tab === 'mine' && (
            <button type="button" className="primary-btn" onClick={onOpenCreateModal}>
              <Plus size={15} /> Create Board
            </button>
          )}
        </div>
      ) : (
        <div className="boards-grid">
          {visibleBoards.map((board) => (
            <BoardPreviewCard
              key={board.id}
              board={board}
              owner={profilesMap.get(board.ownerUid)}
              showOwner={tab === 'shared'}
              onClick={() => onSelectBoard(board)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
