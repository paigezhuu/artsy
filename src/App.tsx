import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  Search,
  X,
  Plus,
  Sun,
  Moon,
  LayoutGrid,
  List,
  Heart,
  BookOpen,
  Loader2,
  Users,
  Cloud,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  PublicProfileRecord,
  deleteAllCloudUserData,
  deleteCloudEntry,
  ensureUsernameReserved,
  fetchPublicEntries,
  fetchPublicProfileByHandle,
  getCloudProfile,
  pickAvailableHandle,
  replaceCloudEntries,
  saveCloudEntry,
  saveCloudProfile,
  saveCloudProfileWithUniqueHandle,
  subscribeToCloudEntries,
  subscribeToCloudProfile,
} from './services/cloudService';
import {
  MEDIA_META,
  MediaEntry,
  MediaType,
  RatingScale,
  SortOption,
  UserProfile,
  ViewMode,
  formatRating,
} from './types';
import {
  DEFAULT_PROFILE,
  ThemeMode,
  loadEntries,
  loadProfile,
  loadRatingScale,
  loadTheme,
  saveEntries,
  saveProfile,
  saveRatingScale,
  saveTheme,
} from './utils/storage';
import { resolveCoverForEntry } from './services/lookupService';
import { ArchiveGrid } from './components/ArchiveGrid';
import { CatalogTable } from './components/CatalogTable';
import { ProfileView } from './components/ProfileView';
import { EntryDrawer } from './components/EntryDrawer';
import { EntryModal } from './components/EntryModal';
import { AuthModal } from './components/AuthModal';
import { PeopleModal } from './components/PeopleModal';

type CategoryFilter = 'all' | MediaType;

interface PendingSignupContext {
  isNewAccount: boolean;
  displayName?: string;
  handle?: string;
}

export default function App() {
  // Firebase Auth state
  const [authUser, setAuthUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Local / Cloud-synced user state
  const [entries, setEntries] = useState<MediaEntry[]>(() => loadEntries());
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [scale, setScale] = useState<RatingScale>(() => loadRatingScale());

  // Viewing another user's public profile
  const [viewedProfile, setViewedProfile] = useState<PublicProfileRecord | null>(null);
  const [viewedEntries, setViewedEntries] = useState<MediaEntry[]>([]);
  const [loadingPublicProfile, setLoadingPublicProfile] = useState(false);

  // Filters & navigation
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [minRating, setMinRating] = useState<number>(0);
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [search, setSearch] = useState('');

  // Modals & drawers
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<MediaEntry | null>(null);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup' | null>(null);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [hydratingCovers, setHydratingCovers] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const attemptedCoverIdsRef = useRef<Set<string>>(new Set());
  const pendingSignupRef = useRef<PendingSignupContext | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  }, []);

  // Persist local fallback whenever signed out
  useEffect(() => {
    if (!authUser) {
      saveEntries(entries);
    }
  }, [entries, authUser]);

  useEffect(() => {
    if (!authUser) {
      saveProfile(profile);
    }
  }, [profile, authUser]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveRatingScale(scale);
  }, [scale]);

  // Listen to Firebase Auth state & sync with Firestore
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubEntries: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      unsubProfile?.();
      unsubEntries?.();
      unsubProfile = null;
      unsubEntries = null;

      setAuthUser(user);
      setAuthReady(true);

      if (!user) {
        setEntries(loadEntries());
        setProfile(loadProfile());
        return;
      }

      try {
        const existingCloudProfile = await getCloudProfile(user.uid);
        const pending = pendingSignupRef.current;
        pendingSignupRef.current = null;

        if (!existingCloudProfile) {
          // Brand new account: ALWAYS starts completely empty (0 ratings, empty shelf, unique @handle)
          const fallbackName =
            pending?.displayName ||
            user.displayName ||
            user.email?.split('@')[0] ||
            'Listener';

          const uniqueHandle = await pickAvailableHandle(
            pending?.handle || fallbackName,
            user.uid
          );

          const initialProfile: UserProfile = {
            name: fallbackName,
            handle: uniqueHandle,
            bio: '',
            avatarUrl: user.photoURL || undefined,
            avatarColor: DEFAULT_PROFILE.avatarColor,
            shelfIds: [],
          };

          const savedProfile = await saveCloudProfileWithUniqueHandle(
            user.uid,
            initialProfile,
            0
          );
          setProfile(savedProfile);
          setEntries([]);
        } else {
          // Ensure pre-existing accounts have their handle reserved in `usernames/{handle}`
          ensureUsernameReserved(user.uid, existingCloudProfile.handle).catch(() => {});
        }

        unsubProfile = subscribeToCloudProfile(
          user.uid,
          (cloudProf) => {
            if (cloudProf) {
              setProfile({
                name: cloudProf.name,
                handle: cloudProf.handle,
                bio: cloudProf.bio,
                avatarUrl: cloudProf.avatarUrl,
                avatarColor: cloudProf.avatarColor,
                shelfIds: cloudProf.shelfIds ?? [],
              });
            }
          },
          (err) => console.error('Profile sync error:', err)
        );

        unsubEntries = subscribeToCloudEntries(
          user.uid,
          (cloudEntries) => {
            setEntries(cloudEntries);
          },
          (err) => console.error('Entries sync error:', err)
        );
      } catch (err) {
        console.error('Cloud initialization error:', err);
        showToast('Could not connect to cloud sync — please refresh');
      }
    });

    return () => {
      unsubAuth();
      unsubProfile?.();
      unsubEntries?.();
    };
  }, [showToast]);

  // Support opening a shared public profile URL (?u=handle)
  const openPublicProfile = useCallback(
    async (record: PublicProfileRecord) => {
      if (authUser && record.uid === authUser.uid) {
        setViewedProfile(null);
        setViewedEntries([]);
        setViewMode('profile');
        return;
      }
      setLoadingPublicProfile(true);
      setViewedProfile(record);
      setViewMode('profile');
      try {
        const pubEntries = await fetchPublicEntries(record.uid);
        setViewedEntries(pubEntries);
      } catch {
        setViewedEntries([]);
        showToast('Could not load public ratings for this user');
      } finally {
        setLoadingPublicProfile(false);
      }
    },
    [authUser, showToast]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedHandle = params.get('u');
    if (sharedHandle) {
      fetchPublicProfileByHandle(sharedHandle)
        .then((found) => {
          if (found) {
            openPublicProfile(found);
          } else {
            showToast(`Profile @${sharedHandle} not found`);
          }
        })
        .catch(() => {
          // ignore
        });
    }
  }, [openPublicProfile, showToast]);

  // Automatically fetch real cover art for any entry missing a coverUrl
  const hydrateMissingCovers = useCallback(
    async (targetEntries: MediaEntry[], forceRetry = false) => {
      const missing = targetEntries.filter((e) => {
        if (e.coverUrl) return false;
        if (!forceRetry && attemptedCoverIdsRef.current.has(e.id)) return false;
        return true;
      });
      if (missing.length === 0) return;

      missing.forEach((e) => attemptedCoverIdsRef.current.add(e.id));
      setHydratingCovers(true);

      let foundCount = 0;
      const batchSize = 4;
      for (let i = 0; i < missing.length; i += batchSize) {
        const batch = missing.slice(i, i + batchSize);
        const results = await Promise.all(
          batch.map(async (item) => {
            const resolved = await resolveCoverForEntry(item);
            return { id: item.id, ...resolved };
          })
        );

        const updates = new Map(
          results.filter((r) => Boolean(r.coverUrl)).map((r) => [r.id, r])
        );

        if (updates.size > 0) {
          foundCount += updates.size;
          const uid = auth.currentUser?.uid;
          setEntries((prev) =>
            prev.map((e) => {
              const hit = updates.get(e.id);
              if (!hit || e.coverUrl) return e;
              const nextEntry: MediaEntry = {
                ...e,
                coverUrl: hit.coverUrl,
                deezerAlbumId: hit.deezerAlbumId ?? e.deezerAlbumId,
                itunesCollectionId: hit.itunesCollectionId ?? e.itunesCollectionId,
              };
              if (uid) {
                saveCloudEntry(uid, nextEntry).catch(console.error);
              }
              return nextEntry;
            })
          );
        }
      }

      setHydratingCovers(false);
      if (forceRetry) {
        showToast(
          foundCount > 0
            ? `Loaded ${foundCount} official cover${foundCount === 1 ? '' : 's'}`
            : 'All available covers are already up to date'
        );
      }
    },
    [showToast]
  );

  useEffect(() => {
    const hasPending = entries.some(
      (e) => !e.coverUrl && !attemptedCoverIdsRef.current.has(e.id)
    );
    if (hasPending) {
      hydrateMissingCovers(entries, false);
    }
  }, [entries, hydrateMissingCovers]);

  // Keyboard shortcuts: / or Cmd+K for search, N for new entry
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (!isTyping && e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (
        !isTyping &&
        !modalOpen &&
        !authModalMode &&
        !peopleOpen &&
        !selectedId &&
        e.key.toLowerCase() === 'n'
      ) {
        e.preventDefault();
        setEditingEntry(null);
        setModalOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, authModalMode, peopleOpen, selectedId]);

  const isViewingOtherProfile = Boolean(viewedProfile && viewMode === 'profile');

  const selectedEntry = useMemo(() => {
    if (!selectedId) return null;
    if (isViewingOtherProfile) {
      return viewedEntries.find((e) => e.id === selectedId) || null;
    }
    return entries.find((e) => e.id === selectedId) || null;
  }, [entries, viewedEntries, selectedId, isViewingOtherProfile]);

  const counts = useMemo(() => {
    const map = { all: entries.length, book: 0, music: 0, movie: 0, tv: 0 };
    for (const e of entries) map[e.type]++;
    return map;
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();

    return entries
      .filter((e) => {
        if (category !== 'all' && e.type !== category) return false;
        if (favoritesOnly && !e.favorite) return false;
        if (minRating > 0 && (e.rating === null || e.rating < minRating)) return false;
        if (q) {
          const trackNames = (e.tracks || []).map((t) => t.title);
          const hay = [
            e.title,
            e.creator,
            e.notes,
            e.subtitleMeta,
            ...trackNames,
            e.year ? String(e.year) : '',
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'rating_desc':
            return (b.rating ?? -1) - (a.rating ?? -1) || b.addedAt - a.addedAt;
          case 'rating_asc':
            return (a.rating ?? 99) - (b.rating ?? 99) || b.addedAt - a.addedAt;
          case 'title_asc':
            return a.title.localeCompare(b.title);
          case 'favorites_first':
            return Number(b.favorite) - Number(a.favorite) || (b.rating ?? -1) - (a.rating ?? -1);
          case 'recent':
          default:
            return b.addedAt - a.addedAt;
        }
      });
  }, [entries, category, favoritesOnly, minRating, sortBy, search]);

  const scopeStats = useMemo(() => {
    const scope = category === 'all' ? entries : entries.filter((e) => e.type === category);
    const rated = scope.filter((e) => e.rating !== null);
    const avg =
      rated.length > 0
        ? rated.reduce((s, e) => s + (e.rating || 0), 0) / rated.length
        : null;
    const favorites = scope.filter((e) => e.favorite).length;
    return {
      total: scope.length,
      avg,
      favorites,
    };
  }, [entries, category]);

  const syncCountIfSignedIn = (nextCount: number) => {
    if (authUser) {
      saveCloudProfile(authUser.uid, profile, nextCount).catch(console.error);
    }
  };

  const handleSaveEntry = (saved: MediaEntry) => {
    if (!saved.coverUrl) {
      attemptedCoverIdsRef.current.delete(saved.id);
    }
    const exists = entries.some((e) => e.id === saved.id);
    const nextCount = exists ? entries.length : entries.length + 1;

    setEntries((prev) =>
      exists ? prev.map((e) => (e.id === saved.id ? saved : e)) : [saved, ...prev]
    );

    if (authUser) {
      saveCloudEntry(authUser.uid, saved).catch((err) => {
        console.error('Failed to save entry to cloud:', err);
        showToast('Cloud save failed — please try again');
      });
      syncCountIfSignedIn(nextCount);
    }

    setModalOpen(false);
    setEditingEntry(null);
    setSelectedId(saved.id);
    showToast(editingEntry ? `Updated "${saved.title}"` : `Added "${saved.title}"`);
  };

  const handleUpdateEntry = (updated: MediaEntry) => {
    setEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    if (authUser) {
      saveCloudEntry(authUser.uid, updated).catch(console.error);
    }
  };

  const handleToggleFavorite = (id: string) => {
    const target = entries.find((e) => e.id === id);
    if (!target) return;
    handleUpdateEntry({ ...target, favorite: !target.favorite });
  };

  const handleDeleteEntry = (id: string) => {
    const target = entries.find((e) => e.id === id);
    const nextCount = Math.max(0, entries.length - 1);
    setEntries((prev) => prev.filter((e) => e.id !== id));
    setSelectedId(null);
    if (authUser) {
      deleteCloudEntry(authUser.uid, id).catch(console.error);
      syncCountIfSignedIn(nextCount);
    }
    if (target) showToast(`Removed "${target.title}"`);
  };

  const handleUpdateProfile = async (
    next: UserProfile,
    silent?: boolean
  ): Promise<string | null> => {
    if (authUser) {
      try {
        const saved = await saveCloudProfileWithUniqueHandle(
          authUser.uid,
          next,
          entries.length,
          profile.handle
        );
        setProfile(saved);
        if (!silent) showToast('Profile updated');
        return null;
      } catch (err: any) {
        if (err?.message === 'HANDLE_TAKEN') {
          return `Username @${next.handle} is already taken. Please pick another one.`;
        }
        console.error('Failed to update cloud profile:', err);
        return err?.message || 'Could not save profile to cloud.';
      }
    }

    setProfile(next);
    if (!silent) showToast('Profile updated');
    return null;
  };

  const handleImport = async (
    imported: MediaEntry[],
    mode: 'merge' | 'replace',
    importedProfile?: UserProfile
  ) => {
    let nextEntries: MediaEntry[];
    if (mode === 'replace') {
      attemptedCoverIdsRef.current.clear();
      nextEntries = imported;
    } else {
      const existingIds = new Set(entries.map((e) => e.id));
      const fresh = imported.filter((e) => !existingIds.has(e.id));
      nextEntries = [...fresh, ...entries];
    }

    setEntries(nextEntries);
    const nextProfile =
      importedProfile && mode === 'replace'
        ? { ...importedProfile, handle: profile.handle }
        : profile;
    if (importedProfile && mode === 'replace') {
      setProfile(nextProfile);
    }

    if (authUser) {
      try {
        await replaceCloudEntries(authUser.uid, nextEntries);
        await saveCloudProfile(authUser.uid, nextProfile, nextEntries.length);
      } catch (err) {
        console.error('Import cloud sync error:', err);
      }
    }

    showToast(
      mode === 'replace'
        ? `Imported ${imported.length} entries`
        : `Merged backup into your library`
    );
  };

  const handleClearAll = async () => {
    setEntries([]);
    if (authUser) {
      await replaceCloudEntries(authUser.uid, []).catch(console.error);
      syncCountIfSignedIn(0);
    }
    showToast('Library cleared');
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setViewedProfile(null);
    setViewedEntries([]);
    setViewMode('grid');
    showToast('Signed out');
  };

  const usesPasswordAuth = useMemo(() => {
    if (!authUser) return false;
    return authUser.providerData.some((p) => p.providerId === 'password');
  }, [authUser]);

  const handleDeleteAccount = async (password?: string): Promise<string | null> => {
    const user = auth.currentUser;
    if (!user) return 'You are not signed in.';

    try {
      // 1. Re-authenticate first so Firebase Auth permits permanent account deletion
      if (usesPasswordAuth) {
        if (!user.email || !password) {
          return 'Please enter your password to confirm deletion.';
        }
        const cred = EmailAuthProvider.credential(user.email, password);
        await reauthenticateWithCredential(user, cred);
      } else {
        await reauthenticateWithPopup(user, googleProvider);
      }

      // 2. Delete all Firestore entries, public profile, and release unique username
      await deleteAllCloudUserData(user.uid, profile.handle);

      // 3. Permanently delete Firebase Auth user
      await deleteUser(user);

      // 4. Reset local state cleanly
      saveEntries([]);
      saveProfile(DEFAULT_PROFILE);
      setEntries([]);
      setProfile(DEFAULT_PROFILE);
      setViewedProfile(null);
      setViewedEntries([]);
      setViewMode('grid');
      showToast('Your account has been permanently deleted');
      return null;
    } catch (err: any) {
      console.error('Account deletion failed:', err);
      switch (err?.code) {
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
          return 'Incorrect password. Please try again.';
        case 'auth/popup-closed-by-user':
          return 'Google verification popup was closed. Please try again.';
        case 'auth/requires-recent-login':
          return 'Please sign out and sign back in, then try deleting again.';
        default:
          return err?.message || 'Could not delete account right now. Please try again.';
      }
    }
  };

  const handleCopyProfileLink = (targetHandle: string) => {
    const url = `${window.location.origin}/?u=${encodeURIComponent(targetHandle)}`;
    navigator.clipboard
      ?.writeText(url)
      .then(() => showToast(`Copied profile link (@${targetHandle})`))
      .catch(() => showToast(url));
  };

  const resetFilters = () => {
    setFavoritesOnly(false);
    setMinRating(0);
    setSearch('');
  };

  const hasActiveFilters = favoritesOnly || minRating > 0 || search.trim().length > 0;

  const currentHeading =
    category === 'all'
      ? 'Your Collection'
      : category === 'book'
        ? 'Books'
        : category === 'music'
          ? 'Music'
          : category === 'movie'
            ? 'Movies'
            : 'TV Shows';

  const currentSubtitle =
    category === 'all'
      ? 'Books, albums, movies, and TV shows — all in one place.'
      : category === 'book'
        ? 'Books you’ve read and rated.'
        : category === 'music'
          ? 'Albums, EPs, and releases — with 5-star ratings for every song.'
          : category === 'movie'
            ? 'Films you’ve watched and rated.'
            : 'TV series you’ve watched and rated.';

  const profileInitials = (profile.name || 'C')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="app-shell">
      {/* Editorial Masthead */}
      <header className="masthead">
        <div className="container">
          <div className="masthead-top">
            <button
              type="button"
              className="brand-lockup"
              onClick={() => {
                setCategory('all');
                setViewedProfile(null);
                setViewMode('grid');
                resetFilters();
              }}
            >
              <span className="brand-wordmark">Coda</span>
            </button>

            <div className="search-box">
              <Search size={15} className="search-icon" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search titles, creators, songs..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (viewMode === 'profile' && e.target.value.trim()) {
                    setViewedProfile(null);
                    setViewMode('grid');
                  }
                }}
                aria-label="Search Coda"
              />
              {search ? (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              ) : (
                <span className="search-kbd">/</span>
              )}
            </div>

            <div className="masthead-actions">
              {hydratingCovers && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.7rem',
                    color: 'var(--ink-muted)',
                    padding: '0 6px',
                  }}
                >
                  <Loader2 size={13} className="spin" /> Covers
                </span>
              )}

              <button
                type="button"
                className="icon-btn"
                title="Search other Coda profiles"
                onClick={() => setPeopleOpen(true)}
              >
                <Users size={14} />
                <span>Profiles</span>
              </button>

              <button
                type="button"
                className="icon-btn"
                title="Switch rating display between 5-star and 10-point"
                onClick={() => setScale((s) => (s === 'stars' ? 'ten' : 'stars'))}
              >
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.76rem' }}>
                  {scale === 'stars' ? '5★' : '/10'}
                </span>
              </button>

              <button
                type="button"
                className="icon-btn square"
                title={theme === 'paper' ? 'Switch to Darkroom theme' : 'Switch to Paper theme'}
                aria-label="Toggle color theme"
                onClick={() => setTheme((t) => (t === 'paper' ? 'darkroom' : 'paper'))}
              >
                {theme === 'paper' ? <Moon size={15} /> : <Sun size={15} />}
              </button>

              <button
                type="button"
                className="primary-btn"
                onClick={() => {
                  setEditingEntry(null);
                  setModalOpen(true);
                }}
              >
                <Plus size={15} />
                <span>Add</span>
              </button>

              {authReady && !authUser ? (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setAuthModalMode('signin')}
                  style={{ borderColor: 'var(--ink)', color: 'var(--ink)' }}
                >
                  <Cloud size={14} />
                  <span>Sign In</span>
                </button>
              ) : (
                <button
                  type="button"
                  className={`profile-pill ${viewMode === 'profile' && !viewedProfile ? 'active' : ''}`}
                  onClick={() => {
                    if (viewMode === 'profile' && !viewedProfile) {
                      setViewMode('grid');
                    } else {
                      setViewedProfile(null);
                      setViewMode('profile');
                    }
                  }}
                  title="View & edit your profile"
                >
                  <span
                    className="profile-avatar-sm"
                    style={{ backgroundColor: profile.avatarColor }}
                  >
                    {profile.avatarUrl ? (
                      <img src={profile.avatarUrl} alt={profile.name} />
                    ) : (
                      profileInitials
                    )}
                  </span>
                  <span>{profile.name}</span>
                </button>
              )}
            </div>
          </div>

          {/* Category Tabs & View Switcher */}
          <div className="category-strip">
            <nav className="category-tabs" aria-label="Media categories">
              <button
                type="button"
                className={`category-tab ${viewMode !== 'profile' && category === 'all' ? 'active' : ''}`}
                onClick={() => {
                  setCategory('all');
                  setViewedProfile(null);
                  if (viewMode === 'profile') setViewMode('grid');
                }}
              >
                <span>All</span>
                <span className="tab-count">{counts.all}</span>
              </button>

              {(['book', 'music', 'movie', 'tv'] as MediaType[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`category-tab ${viewMode !== 'profile' && category === m ? 'active' : ''}`}
                  onClick={() => {
                    setCategory(m);
                    setViewedProfile(null);
                    if (viewMode === 'profile') setViewMode('grid');
                  }}
                >
                  <span
                    className="category-dot"
                    style={{ backgroundColor: MEDIA_META[m].accentVar }}
                  />
                  <span>{MEDIA_META[m].plural}</span>
                  <span className="tab-count">{counts[m]}</span>
                </button>
              ))}
            </nav>

            <div className="view-switcher" role="tablist" aria-label="Display mode">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'grid'}
                className={`view-btn ${viewMode === 'grid' ? 'active' : ''}`}
                onClick={() => {
                  setViewedProfile(null);
                  setViewMode('grid');
                }}
              >
                <LayoutGrid size={14} />
                <span>Shelf</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'table'}
                className={`view-btn ${viewMode === 'table' ? 'active' : ''}`}
                onClick={() => {
                  setViewedProfile(null);
                  setViewMode('table');
                }}
              >
                <List size={14} />
                <span>List</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="main-content">
        <div className="container">
          {viewMode === 'profile' ? (
            loadingPublicProfile ? (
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
                <Loader2 size={18} className="spin" /> Loading profile...
              </div>
            ) : (
              <ProfileView
                profile={viewedProfile || profile}
                entries={viewedProfile ? viewedEntries : entries}
                scale={scale}
                isOwner={!viewedProfile}
                isSignedIn={Boolean(authUser)}
                currentUid={authUser?.uid}
                usesPasswordAuth={usesPasswordAuth}
                onBackToMine={() => {
                  setViewedProfile(null);
                  setViewedEntries([]);
                  setViewMode('grid');
                  if (window.location.search) {
                    window.history.replaceState({}, '', window.location.pathname);
                  }
                }}
                onOpenAuth={(mode = 'signin') => setAuthModalMode(mode)}
                onSignOut={handleSignOut}
                onDeleteAccount={handleDeleteAccount}
                onCopyProfileLink={() =>
                  handleCopyProfileLink((viewedProfile || profile).handle)
                }
                onUpdateProfile={handleUpdateProfile}
                onSelectEntry={(entry) => setSelectedId(entry.id)}
                onImport={handleImport}
                onFetchAllCovers={() => hydrateMissingCovers(entries, true)}
                onClearAll={handleClearAll}
              />
            )
          ) : (
            <>
              {/* Editorial Header */}
              <div className="section-header">
                <div className="section-title-group">
                  <h1>{currentHeading}</h1>
                  <p className="section-subtitle">{currentSubtitle}</p>
                </div>

                <div className="quick-metrics">
                  <div className="metric-item">
                    <span className="metric-value">{scopeStats.total}</span>
                    <span className="metric-label">Entries</span>
                  </div>
                  <div className="metric-item">
                    <span className="metric-value">
                      {scopeStats.avg !== null ? formatRating(scopeStats.avg, scale) : '—'}
                    </span>
                    <span className="metric-label">Mean {scale === 'ten' ? '/10' : '★'}</span>
                  </div>
                  <div className="metric-item">
                    <span className="metric-value">{scopeStats.favorites}</span>
                    <span className="metric-label">Favorites</span>
                  </div>
                </div>
              </div>

              {/* Minimal Filter & Sort Toolbar */}
              <div className="filter-bar">
                <div className="filter-pills">
                  <button
                    type="button"
                    className={`filter-pill ${favoritesOnly ? 'active' : ''}`}
                    onClick={() => setFavoritesOnly(!favoritesOnly)}
                  >
                    <Heart size={12} fill={favoritesOnly ? 'currentColor' : 'none'} />
                    Favorites
                  </button>
                </div>

                <div className="filter-controls">
                  <select
                    className="compact-select"
                    aria-label="Minimum rating filter"
                    value={minRating}
                    onChange={(e) => setMinRating(Number(e.target.value))}
                  >
                    <option value={0}>Any rating</option>
                    <option value={5}>{scale === 'ten' ? '10/10 only' : '5.0★ only'}</option>
                    <option value={4.5}>{scale === 'ten' ? '9.0+ / 10' : '4.5★ & up'}</option>
                    <option value={4}>{scale === 'ten' ? '8.0+ / 10' : '4.0★ & up'}</option>
                    <option value={3}>{scale === 'ten' ? '6.0+ / 10' : '3.0★ & up'}</option>
                  </select>

                  <select
                    className="compact-select"
                    aria-label="Sort entries"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                  >
                    <option value="recent">Recently added</option>
                    <option value="rating_desc">Highest rated</option>
                    <option value="rating_asc">Lowest rated</option>
                    <option value="title_asc">Title A–Z</option>
                    <option value="favorites_first">Favorites first</option>
                  </select>
                </div>
              </div>

              {/* Active View */}
              {filteredEntries.length === 0 ? (
                <div className="empty-state">
                  <BookOpen size={28} color="var(--ink-muted)" />
                  <h3>
                    {hasActiveFilters ? 'Nothing matches this filter' : 'Your Coda shelf is empty'}
                  </h3>
                  <p>
                    {hasActiveFilters
                      ? 'Try clearing a filter or search term, or add a new title.'
                      : 'Start building your collection by searching for your first book, album, movie, or TV show.'}
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
                    {hasActiveFilters && (
                      <button type="button" className="icon-btn" onClick={resetFilters}>
                        Reset Filters
                      </button>
                    )}
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={() => {
                        setEditingEntry(null);
                        setModalOpen(true);
                      }}
                    >
                      <Plus size={15} /> Add to Coda
                    </button>
                  </div>
                </div>
              ) : viewMode === 'grid' ? (
                <ArchiveGrid
                  entries={filteredEntries}
                  scale={scale}
                  showMediumBadge={category === 'all'}
                  sectionAspect={category === 'music' ? 'square' : 'portrait'}
                  onSelect={(entry) => setSelectedId(entry.id)}
                  onToggleFavorite={handleToggleFavorite}
                />
              ) : (
                <CatalogTable
                  entries={filteredEntries}
                  scale={scale}
                  sectionAspect={category === 'music' ? 'square' : 'portrait'}
                  onSelect={(entry) => setSelectedId(entry.id)}
                  onToggleFavorite={handleToggleFavorite}
                />
              )}
            </>
          )}
        </div>
      </main>

      {/* Detail Slide-Over Drawer */}
      {selectedEntry && (
        <EntryDrawer
          entry={selectedEntry}
          scale={scale}
          readOnly={isViewingOtherProfile}
          onClose={() => setSelectedId(null)}
          onUpdate={handleUpdateEntry}
          onEditFull={(entry) => {
            setSelectedId(null);
            setEditingEntry(entry);
            setModalOpen(true);
          }}
          onDelete={handleDeleteEntry}
        />
      )}

      {/* Add / Edit Entry Modal */}
      {modalOpen && (
        <EntryModal
          initialEntry={editingEntry}
          defaultType={category === 'all' ? 'book' : category}
          scale={scale}
          onClose={() => {
            setModalOpen(false);
            setEditingEntry(null);
          }}
          onSave={handleSaveEntry}
        />
      )}

      {/* Sign In / Create Account Modal */}
      {authModalMode && (
        <AuthModal
          defaultMode={authModalMode}
          onClose={() => setAuthModalMode(null)}
          onAuthSuccess={(opts) => {
            pendingSignupRef.current = opts;
            showToast(
              opts.isNewAccount
                ? 'Welcome to Coda! Setting up your fresh account...'
                : 'Signed in — synced with cloud'
            );
          }}
        />
      )}

      {/* Find Coda Profiles Modal */}
      {peopleOpen && (
        <PeopleModal
          currentUid={authUser?.uid}
          onClose={() => setPeopleOpen(false)}
          onSelectProfile={openPublicProfile}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
