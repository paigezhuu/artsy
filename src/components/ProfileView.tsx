import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Disc3,
  Film,
  Tv,
  Heart,
  Pencil,
  Check,
  X,
  Upload,
  Download,
  Image as ImageIcon,
  Trash2,
  Plus,
  ChevronLeft,
  ChevronRight,
  Search,
  Music,
  Cloud,
  CloudOff,
  LogOut,
  Share2,
  ArrowLeft,
  Loader2,
  AlertCircle,
  UserX,
  Users,
  UserPlus,
  UserCheck,
  Clock,
  LayoutGrid,
} from 'lucide-react';
import {
  AlbumTrack,
  MEDIA_META,
  MediaEntry,
  MediaType,
  RatingScale,
  UserProfile,
  formatRating,
  makeSongShelfRef,
  parseSongShelfRef,
} from '../types';
import {
  BoardRecord,
  PublicProfileRecord,
  isHandleAvailable,
  normalizeHandle,
  validateHandleFormat,
} from '../services/cloudService';
import { FriendRelation } from './PeopleModal';
import { BoardPreviewCard } from './BoardsView';
import { exportArchiveToJson, parseImportedEntries } from '../utils/storage';
import { MediaCover } from './MediaCover';
import { StarRating } from './StarRating';

interface ProfileViewProps {
  profile: UserProfile;
  entries: MediaEntry[];
  boards: BoardRecord[];
  friendsList: PublicProfileRecord[];
  friendRelation?: FriendRelation;
  scale: RatingScale;
  isOwner: boolean;
  isSignedIn: boolean;
  currentUid?: string | null;
  usesPasswordAuth: boolean;
  onBackToMine?: () => void;
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
  onOpenPeople?: (tab?: 'friends' | 'requests' | 'find') => void;
  onOpenBoard: (board: BoardRecord) => void;
  onManageBoards?: () => void;
  onSelectFriend?: (friend: PublicProfileRecord) => void;
  onSendFriendRequest?: () => Promise<void>;
  onAcceptFriendRequest?: () => Promise<void>;
  onRemoveFriendship?: () => Promise<void>;
  onSignOut: () => void;
  onDeleteAccount: (password?: string) => Promise<string | null>;
  onCopyProfileLink: () => void;
  onUpdateProfile: (next: UserProfile, silent?: boolean) => Promise<string | null>;
  onSelectEntry: (entry: MediaEntry) => void;
  onImport: (
    imported: MediaEntry[],
    mode: 'merge' | 'replace',
    importedProfile?: UserProfile
  ) => void;
  onFetchAllCovers: () => void;
  onClearAll: () => void;
}

type ShelfPickerFilter = 'all' | MediaType | 'songs';

interface ResolvedShelfItem {
  refId: string;
  isSong: boolean;
  entry: MediaEntry;
  track?: AlbumTrack;
  title: string;
  subtitle: string;
  badge: string;
  rating: number | null;
}

const AVATAR_SWATCHES = [
  '#2B50A1',
  '#B6462B',
  '#296B4F',
  '#B97515',
  '#5C2232',
  '#3B2F4A',
  '#22333B',
  '#181715',
];

const RATING_BUCKETS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

function formatPossessive(name: string, noun: string): string {
  const clean = (name || 'My').trim();
  if (!clean) return `My ${noun}`;
  return clean.toLowerCase().endsWith('s') ? `${clean}’ ${noun}` : `${clean}’s ${noun}`;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  entries,
  boards,
  friendsList,
  friendRelation = 'none',
  scale,
  isOwner,
  isSignedIn,
  currentUid,
  usesPasswordAuth,
  onBackToMine,
  onOpenAuth,
  onOpenPeople,
  onOpenBoard,
  onManageBoards,
  onSelectFriend,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onRemoveFriendship,
  onSignOut,
  onDeleteAccount,
  onCopyProfileLink,
  onUpdateProfile,
  onSelectEntry,
  onImport,
  onFetchAllCovers,
  onClearAll,
}) => {
  const [friendBusy, setFriendBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(profile.name);
  const [draftHandle, setDraftHandle] = useState(profile.handle);
  const [draftBio, setDraftBio] = useState(profile.bio);
  const [draftColor, setDraftColor] = useState(profile.avatarColor);
  const [draftAvatarUrl, setDraftAvatarUrl] = useState(profile.avatarUrl || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [handleCheckStatus, setHandleCheckStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [handleCheckMsg, setHandleCheckMsg] = useState('');

  // Editable personal shelf state
  const [editingShelf, setEditingShelf] = useState(false);
  const [shelfSearch, setShelfSearch] = useState('');
  const [shelfTypeFilter, setShelfTypeFilter] = useState<ShelfPickerFilter>('all');

  // Public Ratings section filter & sort
  const [ratingsCategory, setRatingsCategory] = useState<'all' | MediaType>('all');
  const [ratingsSort, setRatingsSort] = useState<'rating_desc' | 'recent'>('rating_desc');

  // Import / Clear / Delete Account states
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importError, setImportError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const startEditing = () => {
    setDraftName(profile.name);
    setDraftHandle(profile.handle);
    setDraftBio(profile.bio);
    setDraftColor(profile.avatarColor);
    setDraftAvatarUrl(profile.avatarUrl || '');
    setProfileError('');
    setHandleCheckStatus('idle');
    setHandleCheckMsg('');
    setEditing(true);
  };

  // Live username availability check when editing profile while signed in
  useEffect(() => {
    if (!editing || !isSignedIn) return;
    const clean = normalizeHandle(draftHandle);
    const currentClean = normalizeHandle(profile.handle);
    if (!clean) {
      setHandleCheckStatus('invalid');
      setHandleCheckMsg('Username is required.');
      return;
    }
    const formatErr = validateHandleFormat(clean);
    if (formatErr) {
      setHandleCheckStatus('invalid');
      setHandleCheckMsg(formatErr);
      return;
    }
    if (clean === currentClean) {
      setHandleCheckStatus('idle');
      setHandleCheckMsg('');
      return;
    }

    let active = true;
    setHandleCheckStatus('checking');
    setHandleCheckMsg('Checking username...');
    const timer = window.setTimeout(async () => {
      try {
        const available = await isHandleAvailable(clean, currentUid);
        if (!active) return;
        if (available) {
          setHandleCheckStatus('available');
          setHandleCheckMsg(`@${clean} is available`);
        } else {
          setHandleCheckStatus('taken');
          setHandleCheckMsg(`@${clean} is already taken`);
        }
      } catch {
        if (active) {
          setHandleCheckStatus('idle');
          setHandleCheckMsg('');
        }
      }
    }, 320);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [draftHandle, editing, isSignedIn, profile.handle, currentUid]);

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');

    const cleanHandle = normalizeHandle(draftHandle);
    const formatErr = validateHandleFormat(cleanHandle);
    if (formatErr) {
      setProfileError(formatErr);
      return;
    }

    setSavingProfile(true);
    const err = await onUpdateProfile({
      ...profile,
      name: draftName.trim() || 'Listener',
      handle: cleanHandle,
      bio: draftBio.trim(),
      avatarColor: draftColor,
      avatarUrl: draftAvatarUrl || undefined,
    });
    setSavingProfile(false);

    if (err) {
      setProfileError(err);
      return;
    }
    setEditing(false);
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          setDraftAvatarUrl(canvas.toDataURL('image/jpeg', 0.85));
        }
      };
      if (typeof reader.result === 'string') img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const { entries: parsedEntries, profile: parsedProfile } = parseImportedEntries(
          String(reader.result || '')
        );
        if (parsedEntries.length === 0) {
          setImportError('No valid entries found in that file.');
          return;
        }
        onImport(parsedEntries, importMode, parsedProfile);
      } catch (err: any) {
        setImportError(err?.message || 'Could not parse JSON archive.');
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError('');
    if (deleteConfirmText.trim().toLowerCase() !== 'delete') {
      setDeleteError('Type DELETE to confirm.');
      return;
    }
    if (usesPasswordAuth && !deletePassword) {
      setDeleteError('Enter your password to verify account deletion.');
      return;
    }

    setDeletingAccount(true);
    const err = await onDeleteAccount(usesPasswordAuth ? deletePassword : undefined);
    setDeletingAccount(false);

    if (err) {
      setDeleteError(err);
    } else {
      setDeleteModalOpen(false);
    }
  };

  const entryById = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);

  const resolveShelfRef = (ref: string): ResolvedShelfItem | null => {
    const songParsed = parseSongShelfRef(ref);
    if (songParsed) {
      const parent = entryById.get(songParsed.entryId);
      if (!parent || !parent.tracks) return null;
      const track = parent.tracks.find((t) => t.id === songParsed.trackId);
      if (!track) return null;
      return {
        refId: ref,
        isSong: true,
        entry: parent,
        track,
        title: track.title,
        subtitle: `${parent.creator} · ${parent.title}`,
        badge: 'Song',
        rating: track.rating,
      };
    }

    const entry = entryById.get(ref);
    if (!entry) return null;
    return {
      refId: ref,
      isSong: false,
      entry,
      title: entry.title,
      subtitle: entry.creator,
      badge: MEDIA_META[entry.type].label,
      rating: entry.rating,
    };
  };

  const effectiveShelfRefs = useMemo(() => {
    if (Array.isArray(profile.shelfIds)) {
      return profile.shelfIds.filter((ref) => Boolean(resolveShelfRef(ref)));
    }
    return [];
  }, [profile.shelfIds, entries, entryById]);

  const shelfItems = useMemo(
    () =>
      effectiveShelfRefs
        .map((ref) => resolveShelfRef(ref))
        .filter((item): item is ResolvedShelfItem => Boolean(item)),
    [effectiveShelfRefs, entryById]
  );

  const toggleOnShelf = (refId: string) => {
    const exists = effectiveShelfRefs.includes(refId);
    const nextIds = exists
      ? effectiveShelfRefs.filter((x) => x !== refId)
      : [...effectiveShelfRefs, refId];
    onUpdateProfile({ ...profile, shelfIds: nextIds }, true);
  };

  const moveOnShelf = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= effectiveShelfRefs.length) return;
    const nextIds = [...effectiveShelfRefs];
    const [moved] = nextIds.splice(index, 1);
    nextIds.splice(target, 0, moved);
    onUpdateProfile({ ...profile, shelfIds: nextIds }, true);
  };

  const allSongCandidates = useMemo<ResolvedShelfItem[]>(() => {
    const list: ResolvedShelfItem[] = [];
    for (const entry of entries) {
      if (entry.type === 'music' && entry.tracks && entry.tracks.length > 0) {
        for (const track of entry.tracks) {
          list.push({
            refId: makeSongShelfRef(entry.id, track.id),
            isSong: true,
            entry,
            track,
            title: track.title,
            subtitle: `${entry.creator} · ${entry.title}`,
            badge: 'Song',
            rating: track.rating,
          });
        }
      }
    }
    return list.sort((a, b) => {
      const favDiff = Number(Boolean(b.track?.favorite)) - Number(Boolean(a.track?.favorite));
      if (favDiff !== 0) return favDiff;
      return (b.rating ?? -1) - (a.rating ?? -1);
    });
  }, [entries]);

  const pickerCandidates = useMemo<ResolvedShelfItem[]>(() => {
    const q = shelfSearch.trim().toLowerCase();

    if (shelfTypeFilter === 'songs') {
      return allSongCandidates.filter((item) => {
        if (!q) return true;
        return `${item.title} ${item.subtitle}`.toLowerCase().includes(q);
      });
    }

    const entryItems: ResolvedShelfItem[] = entries
      .filter((e) => shelfTypeFilter === 'all' || e.type === shelfTypeFilter)
      .filter((e) => {
        if (!q) return true;
        return `${e.title} ${e.creator}`.toLowerCase().includes(q);
      })
      .map((entry) => ({
        refId: entry.id,
        isSong: false,
        entry,
        title: entry.title,
        subtitle: entry.creator,
        badge: MEDIA_META[entry.type].label,
        rating: entry.rating,
      }));

    if (shelfTypeFilter === 'all' && q.length >= 2) {
      const matchingSongs = allSongCandidates
        .filter((s) => `${s.title} ${s.subtitle}`.toLowerCase().includes(q))
        .slice(0, 12);
      return [...entryItems, ...matchingSongs];
    }

    return entryItems;
  }, [entries, allSongCandidates, shelfSearch, shelfTypeFilter]);

  const visibleRatings = useMemo(() => {
    return entries
      .filter((e) => ratingsCategory === 'all' || e.type === ratingsCategory)
      .sort((a, b) => {
        if (ratingsSort === 'recent') return b.addedAt - a.addedAt;
        return (b.rating ?? -1) - (a.rating ?? -1) || b.addedAt - a.addedAt;
      });
  }, [entries, ratingsCategory, ratingsSort]);

  const stats = useMemo(() => {
    const rated = entries.filter((e) => e.rating !== null);
    const avg =
      rated.length > 0
        ? rated.reduce((sum, e) => sum + (e.rating || 0), 0) / rated.length
        : null;
    const favorites = entries.filter((e) => e.favorite);
    const fiveStars = rated.filter((e) => e.rating === 5).length;

    const histogram = RATING_BUCKETS.map((bucket) => ({
      bucket,
      count: rated.filter((e) => e.rating === bucket).length,
    }));
    const maxBucket = Math.max(1, ...histogram.map((h) => h.count));

    const byMedium = (['book', 'music', 'movie', 'tv'] as MediaType[]).map((type) => {
      const subset = entries.filter((e) => e.type === type);
      const subRated = subset.filter((e) => e.rating !== null);
      const subAvg =
        subRated.length > 0
          ? subRated.reduce((s, e) => s + (e.rating || 0), 0) / subRated.length
          : null;
      return {
        type,
        count: subset.length,
        avg: subAvg,
      };
    });

    return {
      total: entries.length,
      ratedCount: rated.length,
      avg,
      favorites,
      fiveStars,
      histogram,
      maxBucket,
      byMedium,
    };
  }, [entries]);

  const initials = (profile.name || 'C')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const mediumIcon = (type: MediaType) => {
    switch (type) {
      case 'book':
        return <BookOpen size={15} />;
      case 'music':
        return <Disc3 size={15} />;
      case 'movie':
        return <Film size={15} />;
      case 'tv':
        return <Tv size={15} />;
    }
  };

  return (
    <div className="profile-page">
      {/* Banner when viewing someone else's public profile */}
      {!isOwner && (
        <div className="viewing-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className="icon-btn" onClick={onBackToMine}>
              <ArrowLeft size={14} /> Back to my library
            </button>
            <span style={{ color: 'var(--ink-secondary)' }}>
              Viewing <strong>@{profile.handle}</strong>’s public Coda profile
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onCopyProfileLink}>
            <Share2 size={13} /> Copy Profile Link
          </button>
        </div>
      )}

      {/* Profile Hero Card (never shows email) */}
      <section className="profile-hero-card">
        {!editing || !isOwner ? (
          <div className="profile-hero-view">
            <div
              className="profile-avatar-lg"
              style={{ backgroundColor: profile.avatarColor }}
            >
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt={profile.name} />
              ) : (
                <span>{initials}</span>
              )}
            </div>

            <div className="profile-hero-info">
              <div className="profile-name-row">
                <h1>{profile.name}</h1>
                <span className="profile-handle">@{profile.handle}</span>
                {isOwner && (
                  <span className={`cloud-badge ${isSignedIn ? '' : 'local'}`}>
                    {isSignedIn ? <Cloud size={11} /> : <CloudOff size={11} />}
                    {isSignedIn ? 'Cloud Synced' : 'Local Only'}
                  </span>
                )}
              </div>
              {profile.bio && <p className="profile-bio">{profile.bio}</p>}
              <div className="profile-inline-stats">
                <span>
                  <strong>{stats.total}</strong> rated
                </span>
                <span>·</span>
                <span>
                  <strong>{stats.favorites.length}</strong> favorites
                </span>
                <span>·</span>
                <span>
                  <strong>{friendsList.length}</strong>{' '}
                  {friendsList.length === 1 ? 'friend' : 'friends'}
                </span>
                <span>·</span>
                <span>
                  <strong>{stats.avg !== null ? formatRating(stats.avg, scale) : '—'}</strong> mean{' '}
                  {scale === 'ten' ? '/10' : '★'}
                </span>
              </div>
            </div>

            {isOwner ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                {isSignedIn ? (
                  <button type="button" className="icon-btn" onClick={onCopyProfileLink}>
                    <Share2 size={13} /> Share Profile
                  </button>
                ) : (
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => onOpenAuth('signup')}
                  >
                    <Cloud size={14} /> Sign In / Save to Cloud
                  </button>
                )}

                <button type="button" className="icon-btn" onClick={startEditing}>
                  <Pencil size={14} /> Edit Profile
                </button>

                {isSignedIn && (
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={onSignOut}
                    title="Sign out"
                  >
                    <LogOut size={14} /> Sign Out
                  </button>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                {!isSignedIn ? (
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => onOpenAuth('signin')}
                  >
                    <UserPlus size={14} /> Sign in to Add Friend
                  </button>
                ) : friendRelation === 'friends' ? (
                  <>
                    <span
                      className="icon-btn"
                      style={{
                        background: 'var(--accent-tv-soft)',
                        color: 'var(--accent-tv)',
                        borderColor: 'transparent',
                        cursor: 'default',
                      }}
                    >
                      <UserCheck size={14} /> Friends
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={friendBusy}
                      onClick={async () => {
                        if (!onRemoveFriendship) return;
                        setFriendBusy(true);
                        try {
                          await onRemoveFriendship();
                        } finally {
                          setFriendBusy(false);
                        }
                      }}
                    >
                      {friendBusy ? <Loader2 size={13} className="spin" /> : 'Unfriend'}
                    </button>
                  </>
                ) : friendRelation === 'outgoing' ? (
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={friendBusy}
                    onClick={async () => {
                      if (!onRemoveFriendship) return;
                      setFriendBusy(true);
                      try {
                        await onRemoveFriendship();
                      } finally {
                        setFriendBusy(false);
                      }
                    }}
                    title="Click to cancel friend request"
                  >
                    {friendBusy ? <Loader2 size={13} className="spin" /> : <Clock size={14} />}
                    Request Sent · Cancel
                  </button>
                ) : friendRelation === 'incoming' ? (
                  <>
                    <button
                      type="button"
                      className="primary-btn"
                      disabled={friendBusy}
                      onClick={async () => {
                        if (!onAcceptFriendRequest) return;
                        setFriendBusy(true);
                        try {
                          await onAcceptFriendRequest();
                        } finally {
                          setFriendBusy(false);
                        }
                      }}
                    >
                      {friendBusy ? <Loader2 size={13} className="spin" /> : <Check size={14} />}
                      Accept Friend Request
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={friendBusy}
                      onClick={async () => {
                        if (!onRemoveFriendship) return;
                        setFriendBusy(true);
                        try {
                          await onRemoveFriendship();
                        } finally {
                          setFriendBusy(false);
                        }
                      }}
                    >
                      Decline
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="primary-btn"
                    disabled={friendBusy}
                    onClick={async () => {
                      if (!onSendFriendRequest) return;
                      setFriendBusy(true);
                      try {
                        await onSendFriendRequest();
                      } finally {
                        setFriendBusy(false);
                      }
                    }}
                  >
                    {friendBusy ? <Loader2 size={13} className="spin" /> : <UserPlus size={14} />}
                    Add Friend
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <form className="profile-edit-form" onSubmit={saveEdit}>
            <div className="profile-edit-top">
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div
                  className="profile-avatar-lg"
                  style={{ backgroundColor: draftColor }}
                >
                  {draftAvatarUrl ? (
                    <img src={draftAvatarUrl} alt={draftName} />
                  ) : (
                    <span>
                      {(draftName || 'C')
                        .split(' ')
                        .map((w) => w[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={handleAvatarUpload}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => avatarInputRef.current?.click()}
                    >
                      <Upload size={13} /> Upload Photo
                    </button>
                    {draftAvatarUrl && (
                      <button
                        type="button"
                        className="quick-step-btn"
                        onClick={() => setDraftAvatarUrl('')}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="swatch-row">
                    {AVATAR_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`swatch-dot ${draftColor === c ? 'active' : ''}`}
                        style={{ backgroundColor: c }}
                        onClick={() => setDraftColor(c)}
                        aria-label={`Select color ${c}`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setEditing(false)}
                >
                  <X size={14} /> Cancel
                </button>
                <button
                  type="submit"
                  className="primary-btn"
                  disabled={
                    savingProfile ||
                    handleCheckStatus === 'taken' ||
                    handleCheckStatus === 'invalid' ||
                    handleCheckStatus === 'checking'
                  }
                >
                  {savingProfile ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
                  Save Profile
                </button>
              </div>
            </div>

            <div className="form-row-2">
              <div className="field-group">
                <label className="field-label">Display Name</label>
                <input
                  className="field-input"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  required
                />
              </div>
              <div className="field-group">
                <label className="field-label">Unique Username (@)</label>
                <input
                  className="field-input"
                  minLength={3}
                  maxLength={40}
                  required
                  value={draftHandle}
                  onChange={(e) => setDraftHandle(normalizeHandle(e.target.value))}
                  placeholder="username"
                />
                {handleCheckMsg && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: '0.75rem',
                      color:
                        handleCheckStatus === 'available'
                          ? 'var(--accent-tv)'
                          : handleCheckStatus === 'taken' || handleCheckStatus === 'invalid'
                            ? 'var(--heart-fill)'
                            : 'var(--ink-muted)',
                    }}
                  >
                    {handleCheckStatus === 'checking' && <Loader2 size={11} className="spin" />}
                    {handleCheckStatus === 'available' && <Check size={11} />}
                    {(handleCheckStatus === 'taken' || handleCheckStatus === 'invalid') && (
                      <AlertCircle size={11} />
                    )}
                    <span>{handleCheckMsg}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">Bio</label>
              <textarea
                rows={2}
                className="field-textarea"
                value={draftBio}
                onChange={(e) => setDraftBio(e.target.value)}
                placeholder="A short note about your taste..."
              />
            </div>

            {profileError && (
              <div style={{ fontSize: '0.82rem', color: 'var(--heart-fill)' }}>
                {profileError}
              </div>
            )}
          </form>
        )}
      </section>

      {/* Customizable Personal Shelf ("[User]'s Shelf") */}
      <section className="panel-card" style={{ marginBottom: 20 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <h3 className="panel-title" style={{ margin: 0 }}>
              {formatPossessive(profile.name, 'Shelf')}
            </h3>
            <p style={{ margin: '3px 0 0', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
              {editingShelf
                ? 'Pin your favorites to your shelf for others to see.'
                : 'Hand-picked favorites.'}
            </p>
          </div>

          {isOwner && (
            <button
              type="button"
              className={editingShelf ? 'primary-btn' : 'icon-btn'}
              onClick={() => {
                setEditingShelf((v) => !v);
                setShelfSearch('');
                setShelfTypeFilter('all');
              }}
            >
              {editingShelf ? (
                <>
                  <Check size={14} /> Done
                </>
              ) : (
                <>
                  <Pencil size={13} /> Edit Shelf
                </>
              )}
            </button>
          )}
        </div>

        {shelfItems.length > 0 ? (
          <div className="spotlight-grid">
            {shelfItems.map((item, idx) => (
              <div
                key={item.refId}
                className="media-card"
                onClick={() => !editingShelf && onSelectEntry(item.entry)}
                style={{ cursor: editingShelf ? 'default' : 'pointer' }}
              >
                <div className="card-cover-stage" style={{ marginBottom: 10 }}>
                  <MediaCover entry={item.entry} forceAspect="portrait" />
                  <div className="card-floating-badges">
                    <span className="type-pill">
                      {item.isSong && <Music size={10} />}
                      {item.badge}
                    </span>
                  </div>

                  {isOwner && editingShelf && (
                    <div className="shelf-edit-overlay">
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          className="shelf-ctrl-btn"
                          disabled={idx === 0}
                          aria-label="Move left"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveOnShelf(idx, -1);
                          }}
                        >
                          <ChevronLeft size={14} />
                        </button>
                        <button
                          type="button"
                          className="shelf-ctrl-btn"
                          disabled={idx === shelfItems.length - 1}
                          aria-label="Move right"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveOnShelf(idx, 1);
                          }}
                        >
                          <ChevronRight size={14} />
                        </button>
                      </div>

                      <button
                        type="button"
                        className="shelf-ctrl-btn remove"
                        aria-label={`Remove ${item.title} from shelf`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleOnShelf(item.refId);
                        }}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}
                </div>
                <div className="card-title" style={{ fontSize: '0.96rem' }}>
                  {item.title}
                </div>
                <div className="card-creator" style={{ fontSize: '0.78rem' }}>
                  {item.subtitle}
                </div>
                <div style={{ marginTop: 4 }}>
                  <StarRating value={item.rating} scale={scale} size={12} showValue />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div
            style={{
              textAlign: 'center',
              padding: '32px 16px',
              borderRadius: 'var(--radius-md)',
              border: '1px dashed var(--border-strong)',
              color: 'var(--ink-secondary)',
              fontSize: '0.88rem',
            }}
          >
            {isOwner
              ? entries.length === 0
                ? 'Add some books, albums, movies, or TV shows first — then pin your favorites here.'
                : 'Your shelf is empty.'
              : 'No items pinned to this shelf yet.'}
            {isOwner && entries.length > 0 && !editingShelf && (
              <button
                type="button"
                className="quick-step-btn"
                style={{ marginLeft: 8 }}
                onClick={() => setEditingShelf(true)}
              >
                Pick items
              </button>
            )}
          </div>
        )}

        {/* Inline Shelf Picker when Editing */}
        {isOwner && editingShelf && (
          <div className="shelf-picker-panel">
            <div className="shelf-picker-toolbar">
              <div className="filter-pills">
                {(
                  [
                    ['all', 'All'],
                    ['book', 'Books'],
                    ['music', 'Albums'],
                    ['songs', `Songs (${allSongCandidates.length})`],
                    ['movie', 'Movies'],
                    ['tv', 'TV Shows'],
                  ] as [ShelfPickerFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`filter-pill ${shelfTypeFilter === key ? 'active' : ''}`}
                    onClick={() => setShelfTypeFilter(key)}
                  >
                    {key === 'songs' && <Music size={11} />}
                    {label}
                  </button>
                ))}
              </div>

              <div style={{ position: 'relative', minWidth: 210, flex: '0 1 260px' }}>
                <Search
                  size={14}
                  style={{
                    position: 'absolute',
                    left: 11,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--ink-muted)',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  className="field-input"
                  style={{ paddingLeft: 32, paddingTop: 6, paddingBottom: 6, fontSize: '0.82rem' }}
                  placeholder={
                    shelfTypeFilter === 'songs'
                      ? 'Search songs from your albums...'
                      : 'Search titles or songs...'
                  }
                  value={shelfSearch}
                  onChange={(e) => setShelfSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="shelf-picker-grid">
              {pickerCandidates.map((item) => {
                const onShelf = effectiveShelfRefs.includes(item.refId);
                return (
                  <button
                    key={item.refId}
                    type="button"
                    className={`shelf-picker-item ${onShelf ? 'selected' : ''}`}
                    onClick={() => toggleOnShelf(item.refId)}
                  >
                    <div className="shelf-picker-thumb">
                      <MediaCover entry={item.entry} compact forceAspect="portrait" />
                    </div>
                    <div className="shelf-picker-info">
                      <div className="shelf-picker-title">{item.title}</div>
                      <div className="shelf-picker-sub">
                        {item.badge} · {item.subtitle}
                      </div>
                    </div>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 24,
                        height: 24,
                        borderRadius: '50%',
                        background: onShelf ? 'var(--ink)' : 'var(--bg-subtle)',
                        color: onShelf ? 'var(--ink-inverse)' : 'var(--ink-secondary)',
                        flexShrink: 0,
                      }}
                    >
                      {onShelf ? <Check size={13} /> : <Plus size={13} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Public Ratings Showcase ("[User]'s Ratings") */}
      {/* Public Boards showcased on Profile */}
      {(boards.length > 0 || (isOwner && isSignedIn)) && (
        <section className="panel-card" style={{ marginBottom: 20 }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 16,
            }}
          >
            <h3 className="panel-title" style={{ margin: 0 }}>
              <span>{formatPossessive(profile.name, 'Boards')}</span>
            </h3>
            {isOwner && onManageBoards && (
              <button type="button" className="icon-btn" onClick={onManageBoards}>
                <LayoutGrid size={13} /> Manage Boards
              </button>
            )}
          </div>

          {boards.length > 0 ? (
            <div className="boards-grid compact">
              {boards.map((board) => (
                <BoardPreviewCard
                  key={board.id}
                  board={board}
                  onClick={() => onOpenBoard(board)}
                />
              ))}
            </div>
          ) : (
            <div
              style={{
                textAlign: 'center',
                padding: '22px 14px',
                color: 'var(--ink-muted)',
                fontSize: '0.84rem',
              }}
            >
              No public boards pinned to your profile yet. Create a public board and enable “Show on my profile” to showcase it here.
            </div>
          )}
        </section>
      )}

      <section className="panel-card" style={{ marginBottom: 20 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <h3 className="panel-title" style={{ margin: 0 }}>
            {formatPossessive(profile.name, 'Ratings')}
          </h3>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <div className="filter-pills">
              {(
                [
                  ['all', `All (${entries.length})`],
                  ['book', 'Books'],
                  ['music', 'Music'],
                  ['movie', 'Movies'],
                  ['tv', 'TV Shows'],
                ] as ['all' | MediaType, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`filter-pill ${ratingsCategory === key ? 'active' : ''}`}
                  onClick={() => setRatingsCategory(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              className="compact-select"
              aria-label="Sort profile ratings"
              value={ratingsSort}
              onChange={(e) => setRatingsSort(e.target.value as 'rating_desc' | 'recent')}
            >
              <option value="rating_desc">Highest rated</option>
              <option value="recent">Recently added</option>
            </select>
          </div>
        </div>

        {visibleRatings.length > 0 ? (
          <div className="shelf-strip">
            {visibleRatings.map((entry) => {
              const sectionAspect = ratingsCategory === 'music' ? 'square' : 'portrait';
              return (
                <div
                  key={entry.id}
                  className="media-card"
                  onClick={() => onSelectEntry(entry)}
                >
                  <div className="card-cover-stage" style={{ marginBottom: 8 }}>
                    <MediaCover
                      entry={entry}
                      forceAspect={sectionAspect}
                      showVinyl={sectionAspect === 'square' && entry.type === 'music'}
                    />
                    {ratingsCategory === 'all' && (
                      <div className="card-floating-badges">
                        <span className="type-pill">{MEDIA_META[entry.type].label}</span>
                      </div>
                    )}
                  </div>
                  <div className="card-title" style={{ fontSize: '0.9rem' }}>
                    {entry.title}
                  </div>
                  <div className="card-creator" style={{ fontSize: '0.75rem' }}>
                    {entry.creator}
                  </div>
                  <div style={{ marginTop: 4 }}>
                    <StarRating value={entry.rating} scale={scale} size={11} showValue />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            style={{
              textAlign: 'center',
              padding: '28px 16px',
              color: 'var(--ink-muted)',
              fontSize: '0.86rem',
            }}
          >
            No {ratingsCategory === 'all' ? 'ratings' : MEDIA_META[ratingsCategory].plural.toLowerCase()} yet.
          </div>
        )}
      </section>

      {/* Rating Distribution & Medium Breakdown */}
      <div className="insights-two-col">
        <div className="panel-card">
          <h3 className="panel-title">
            <span>Rating Distribution</span>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.72rem',
                color: 'var(--ink-muted)',
              }}
            >
              {stats.fiveStars} PERFECT SCORES
            </span>
          </h3>

          <div className="histogram">
            {stats.histogram.map(({ bucket, count }) => {
              const pct = count > 0 ? Math.max(10, (count / stats.maxBucket) * 100) : 4;
              return (
                <div
                  key={bucket}
                  className="hist-col"
                  title={`${count} rated ${formatRating(bucket, scale)}`}
                >
                  <span className="hist-count">{count > 0 ? count : ''}</span>
                  <div className="hist-bar-track">
                    <div
                      className={`hist-bar ${count === 0 ? 'empty' : ''}`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="hist-label">{scale === 'ten' ? bucket * 2 : bucket}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel-card">
          <h3 className="panel-title">
            <span>Breakdown by Medium</span>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.72rem',
                color: 'var(--ink-muted)',
              }}
            >
              COUNT &amp; AVG
            </span>
          </h3>

          <div className="medium-breakdown-list">
            {stats.byMedium.map((m) => {
              const meta = MEDIA_META[m.type];
              const pct = stats.total > 0 ? Math.round((m.count / stats.total) * 100) : 0;
              return (
                <div key={m.type} className="medium-row">
                  <div className="medium-row-head">
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        fontWeight: 500,
                      }}
                    >
                      <span style={{ color: meta.accentVar, display: 'inline-flex' }}>
                        {mediumIcon(m.type)}
                      </span>
                      {meta.plural}
                    </span>
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.78rem',
                        color: 'var(--ink-secondary)',
                      }}
                    >
                      {m.count} ({pct}%) · avg{' '}
                      <strong>{m.avg !== null ? formatRating(m.avg, scale) : '—'}</strong>
                    </span>
                  </div>
                  <div className="medium-row-bar-bg">
                    <div
                      className="medium-row-bar-fill"
                      style={{ width: `${pct}%`, backgroundColor: meta.accentVar }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* All Favorites Shelf */}
      {stats.favorites.length > 0 && (
        <section className="panel-card" style={{ marginBottom: isOwner ? 20 : 0 }}>
          <h3 className="panel-title">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Heart size={16} color="var(--heart-fill)" fill="var(--heart-fill)" /> All Favorites
            </span>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.72rem',
                color: 'var(--ink-muted)',
              }}
            >
              {stats.favorites.length} SAVED
            </span>
          </h3>
          <div className="shelf-strip">
            {stats.favorites.map((entry) => (
              <div
                key={entry.id}
                className="media-card"
                onClick={() => onSelectEntry(entry)}
              >
                <div className="card-cover-stage" style={{ marginBottom: 8 }}>
                  <MediaCover entry={entry} forceAspect="portrait" />
                </div>
                <div className="card-title" style={{ fontSize: '0.9rem' }}>
                  {entry.title}
                </div>
                <div style={{ marginTop: 3 }}>
                  <StarRating value={entry.rating} scale={scale} size={11} showValue={false} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Friends Section ("[User]'s Friends") */}
      {(friendsList.length > 0 || (isOwner && isSignedIn)) && (
        <section className="panel-card" style={{ marginBottom: 20 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 14,
            }}
          >
            <h3 className="panel-title" style={{ margin: 0 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Users size={16} /> {formatPossessive(profile.name, 'Friends')} ({friendsList.length})
              </span>
            </h3>

            {isOwner && isSignedIn && onOpenPeople && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => onOpenPeople('find')}
              >
                <UserPlus size={13} /> Find Friends
              </button>
            )}
          </div>

          {friendsList.length > 0 ? (
            <div className="friends-chip-strip">
              {friendsList.map((friend) => {
                const fInitials = (friend.name || 'C')
                  .split(' ')
                  .map((w) => w[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();
                return (
                  <button
                    key={friend.uid}
                    type="button"
                    className="friend-chip"
                    onClick={() => onSelectFriend?.(friend)}
                  >
                    <span
                      className="profile-avatar-sm"
                      style={{ backgroundColor: friend.avatarColor }}
                    >
                      {friend.avatarUrl ? (
                        <img src={friend.avatarUrl} alt={friend.name} />
                      ) : (
                        fInitials
                      )}
                    </span>
                    <span style={{ fontWeight: 500 }}>{friend.name}</span>
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.72rem',
                        color: 'var(--ink-muted)',
                      }}
                    >
                      @{friend.handle}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div style={{ fontSize: '0.85rem', color: 'var(--ink-muted)' }}>
              No friends yet — search by @username to send a friend request.
            </div>
          )}
        </section>
      )}

      {/* Owner-only Library Backup & Account Management */}
      {isOwner && (
        <section className="panel-card">
          <h3 className="panel-title">
            <span>Account &amp; Archive Data</span>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.72rem',
                color: 'var(--ink-muted)',
              }}
            >
              {isSignedIn ? 'SYNCED TO FIREBASE CLOUD' : 'LOCAL BROWSER STORAGE'}
            </span>
          </h3>

          <div className="profile-data-actions">
            <button
              type="button"
              className="primary-btn"
              onClick={() => exportArchiveToJson(entries, profile)}
            >
              <Download size={14} /> Export JSON
            </button>

            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={handleImportFile}
            />
            <button
              type="button"
              className="icon-btn"
              onClick={() => importInputRef.current?.click()}
            >
              <Upload size={14} /> Import JSON ({importMode})
            </button>

            <div className="music-subtoggle">
              <button
                type="button"
                className={importMode === 'merge' ? 'active' : ''}
                onClick={() => setImportMode('merge')}
              >
                Merge
              </button>
              <button
                type="button"
                className={importMode === 'replace' ? 'active' : ''}
                onClick={() => setImportMode('replace')}
              >
                Replace
              </button>
            </div>

            <button type="button" className="icon-btn" onClick={onFetchAllCovers}>
              <ImageIcon size={14} /> Fetch Missing Covers
            </button>

            {!confirmClear ? (
              <button
                type="button"
                className="danger-btn"
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 size={14} /> Clear Library
              </button>
            ) : (
              <button
                type="button"
                className="danger-btn"
                style={{
                  background: 'var(--heart-fill)',
                  color: '#fff',
                  borderColor: 'var(--heart-fill)',
                }}
                onClick={() => {
                  onClearAll();
                  setConfirmClear(false);
                }}
              >
                Confirm Clear Library
              </button>
            )}

            {isSignedIn && (
              <button
                type="button"
                className="danger-btn"
                style={{ marginLeft: 'auto' }}
                onClick={() => {
                  setDeletePassword('');
                  setDeleteConfirmText('');
                  setDeleteError('');
                  setDeleteModalOpen(true);
                }}
              >
                <UserX size={14} /> Delete Account
              </button>
            )}
          </div>

          {importError && (
            <div style={{ marginTop: 10, fontSize: '0.8rem', color: 'var(--heart-fill)' }}>
              {importError}
            </div>
          )}
        </section>
      )}

      {/* Delete Account Confirmation Modal */}
      {deleteModalOpen && (
        <div
          className="backdrop centered"
          onClick={() => !deletingAccount && setDeleteModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <form
            className="modal-card"
            style={{ maxWidth: 440 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmDeleteAccount}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--heart-fill)' }}>
                <UserX size={18} />
                <h2>Delete Coda Account</h2>
              </div>
              <button
                type="button"
                className="icon-btn square"
                onClick={() => !deletingAccount && setDeleteModalOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="modal-body">
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                This permanently deletes your account, your <strong>@{profile.handle}</strong>{' '}
                username, your shelf, and all <strong>{entries.length}</strong> saved ratings.
                This cannot be undone.
              </p>

              {usesPasswordAuth ? (
                <div className="field-group">
                  <label className="field-label">Confirm your password</label>
                  <input
                    type="password"
                    required
                    className="field-input"
                    placeholder="Enter your account password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                  />
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                  You&apos;ll be asked to quickly verify with Google before deletion completes.
                </p>
              )}

              <div className="field-group">
                <label className="field-label">
                  Type <strong>DELETE</strong> to confirm
                </label>
                <input
                  required
                  className="field-input"
                  placeholder="DELETE"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                />
              </div>

              {deleteError && (
                <div
                  style={{
                    fontSize: '0.82rem',
                    color: 'var(--heart-fill)',
                    background: 'rgba(194, 59, 59, 0.09)',
                    padding: '8px 11px',
                    borderRadius: 8,
                  }}
                >
                  {deleteError}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="icon-btn"
                disabled={deletingAccount}
                onClick={() => setDeleteModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="danger-btn"
                style={{
                  background: 'var(--heart-fill)',
                  color: '#fff',
                  borderColor: 'var(--heart-fill)',
                }}
                disabled={deletingAccount}
              >
                {deletingAccount && <Loader2 size={14} className="spin" />}
                {usesPasswordAuth ? 'Permanently Delete' : 'Verify & Delete Account'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
