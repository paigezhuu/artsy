import React, { useEffect, useState } from 'react';
import { X, Mail, Lock, User, AtSign, Loader2, Cloud, Check, AlertCircle } from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile as updateFirebaseAuthProfile,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  isHandleAvailable,
  normalizeHandle,
  validateHandleFormat,
} from '../services/cloudService';

interface AuthModalProps {
  defaultMode?: 'signin' | 'signup';
  onClose: () => void;
  onAuthSuccess: (opts: {
    isNewAccount: boolean;
    displayName?: string;
    handle?: string;
  }) => void;
}

function formatAuthError(code?: string): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Double-check your credentials or create an account.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists — try signing in instead.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    case 'auth/unauthorized-domain':
      return 'This domain is not yet authorized for Google Sign-In in Firebase Console.';
    default:
      return 'Authentication failed. Please try again.';
  }
}

export const AuthModal: React.FC<AuthModalProps> = ({
  defaultMode = 'signin',
  onClose,
  onAuthSuccess,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>(defaultMode);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [handleTouched, setHandleTouched] = useState(false);
  const [handleStatus, setHandleStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [handleMessage, setHandleMessage] = useState('');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Live unique username availability check during Sign Up
  useEffect(() => {
    if (mode !== 'signup') return;
    const clean = normalizeHandle(handle);
    if (!clean) {
      setHandleStatus('idle');
      setHandleMessage('');
      return;
    }
    const formatErr = validateHandleFormat(clean);
    if (formatErr) {
      setHandleStatus('invalid');
      setHandleMessage(formatErr);
      return;
    }

    let active = true;
    setHandleStatus('checking');
    setHandleMessage('Checking availability...');
    const timer = window.setTimeout(async () => {
      try {
        const available = await isHandleAvailable(clean);
        if (!active) return;
        if (available) {
          setHandleStatus('available');
          setHandleMessage(`@${clean} is available`);
        } else {
          setHandleStatus('taken');
          setHandleMessage(`@${clean} is already taken — pick another username`);
        }
      } catch {
        if (active) {
          setHandleStatus('idle');
          setHandleMessage('');
        }
      }
    }, 320);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [handle, mode]);

  const handleNameChange = (val: string) => {
    setName(val);
    if (!handleTouched) {
      setHandle(normalizeHandle(val).slice(0, 24));
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const isNew =
        cred.user.metadata.creationTime === cred.user.metadata.lastSignInTime;
      onAuthSuccess({
        isNewAccount: isNew,
        displayName: cred.user.displayName || undefined,
      });
      onClose();
    } catch (err: any) {
      setError(formatAuthError(err?.code));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResetSent(false);

    if (mode === 'signup') {
      const cleanHandle = normalizeHandle(handle);
      const formatErr = validateHandleFormat(cleanHandle);
      if (formatErr) {
        setError(formatErr);
        return;
      }

      setLoading(true);
      try {
        // Verify username is still available before creating Auth user
        const available = await isHandleAvailable(cleanHandle);
        if (!available) {
          setHandleStatus('taken');
          setHandleMessage(`@${cleanHandle} is already taken — pick another username`);
          setError(`Username @${cleanHandle} is already taken. Please choose another one.`);
          setLoading(false);
          return;
        }

        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const cleanName = name.trim() || cleanHandle;
        await updateFirebaseAuthProfile(cred.user, { displayName: cleanName });
        onAuthSuccess({
          isNewAccount: true,
          displayName: cleanName,
          handle: cleanHandle,
        });
        onClose();
      } catch (err: any) {
        setError(formatAuthError(err?.code));
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      onAuthSuccess({ isNewAccount: false });
      onClose();
    } catch (err: any) {
      setError(formatAuthError(err?.code));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!email.trim()) {
      setError('Enter your email above first, then click Forgot password.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setResetSent(true);
    } catch (err: any) {
      setError(formatAuthError(err?.code));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="backdrop centered" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="modal-card"
        style={{ maxWidth: 440 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Cloud size={18} />
            <h2>{mode === 'signin' ? 'Sign in to Coda' : 'Create your Coda account'}</h2>
          </div>
          <button
            type="button"
            className="icon-btn square"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
            {mode === 'signin'
              ? 'Sign in to access your saved ratings, shelf, and profile.'
              : 'Start fresh with a clean library and your own unique @username.'}
          </p>

          {/* Google Sign-In */}
          <button
            type="button"
            className="google-auth-btn"
            onClick={handleGoogleSignIn}
            disabled={loading}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          <div className="auth-divider">
            <span>or with email</span>
          </div>

          <form
            onSubmit={handleEmailSubmit}
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            {mode === 'signup' && (
              <>
                <div className="form-row-2">
                  <div className="field-group">
                    <label className="field-label">Display Name</label>
                    <div style={{ position: 'relative' }}>
                      <User
                        size={14}
                        style={{
                          position: 'absolute',
                          left: 11,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          color: 'var(--ink-muted)',
                        }}
                      />
                      <input
                        required
                        className="field-input"
                        style={{ paddingLeft: 32 }}
                        placeholder="Paige"
                        value={name}
                        onChange={(e) => handleNameChange(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="field-group">
                    <label className="field-label">Unique Username</label>
                    <div style={{ position: 'relative' }}>
                      <AtSign
                        size={14}
                        style={{
                          position: 'absolute',
                          left: 11,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          color: 'var(--ink-muted)',
                        }}
                      />
                      <input
                        required
                        minLength={3}
                        maxLength={40}
                        className="field-input"
                        style={{ paddingLeft: 32 }}
                        placeholder="paige"
                        value={handle}
                        onChange={(e) => {
                          setHandleTouched(true);
                          setHandle(normalizeHandle(e.target.value));
                        }}
                      />
                    </div>
                  </div>
                </div>

                {handleMessage && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: '0.76rem',
                      marginTop: -6,
                      color:
                        handleStatus === 'available'
                          ? 'var(--accent-tv)'
                          : handleStatus === 'taken' || handleStatus === 'invalid'
                            ? 'var(--heart-fill)'
                            : 'var(--ink-muted)',
                    }}
                  >
                    {handleStatus === 'checking' && <Loader2 size={12} className="spin" />}
                    {handleStatus === 'available' && <Check size={12} />}
                    {(handleStatus === 'taken' || handleStatus === 'invalid') && (
                      <AlertCircle size={12} />
                    )}
                    <span>{handleMessage}</span>
                  </div>
                )}
              </>
            )}

            <div className="field-group">
              <label className="field-label">Email</label>
              <div style={{ position: 'relative' }}>
                <Mail
                  size={14}
                  style={{
                    position: 'absolute',
                    left: 11,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--ink-muted)',
                  }}
                />
                <input
                  required
                  type="email"
                  className="field-input"
                  style={{ paddingLeft: 32 }}
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="field-group">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <label className="field-label">Password</label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={handleResetPassword}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      fontSize: '0.75rem',
                      color: 'var(--ink-muted)',
                      textDecoration: 'underline',
                    }}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div style={{ position: 'relative' }}>
                <Lock
                  size={14}
                  style={{
                    position: 'absolute',
                    left: 11,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--ink-muted)',
                  }}
                />
                <input
                  required
                  type="password"
                  minLength={6}
                  className="field-input"
                  style={{ paddingLeft: 32 }}
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>

            {error && (
              <div
                style={{
                  fontSize: '0.82rem',
                  color: 'var(--heart-fill)',
                  background: 'rgba(194, 59, 59, 0.09)',
                  padding: '8px 11px',
                  borderRadius: 8,
                }}
              >
                {error}
              </div>
            )}

            {resetSent && (
              <div
                style={{
                  fontSize: '0.82rem',
                  color: 'var(--accent-tv)',
                  background: 'var(--accent-tv-soft)',
                  padding: '8px 11px',
                  borderRadius: 8,
                }}
              >
                Password reset link sent to {email}. Check your inbox!
              </div>
            )}

            <button
              type="submit"
              className="primary-btn"
              style={{ width: '100%', height: 40, marginTop: 4 }}
              disabled={
                loading ||
                (mode === 'signup' &&
                  (handleStatus === 'taken' ||
                    handleStatus === 'invalid' ||
                    handleStatus === 'checking'))
              }
            >
              {loading && <Loader2 size={15} className="spin" />}
              {mode === 'signin' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <div
            style={{
              textAlign: 'center',
              fontSize: '0.84rem',
              color: 'var(--ink-secondary)',
              paddingTop: 4,
            }}
          >
            {mode === 'signin' ? (
              <>
                New to Coda?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError('');
                    setResetSent(false);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    fontWeight: 600,
                    textDecoration: 'underline',
                  }}
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError('');
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    fontWeight: 600,
                    textDecoration: 'underline',
                  }}
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
