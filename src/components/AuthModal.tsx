import { useEffect, useRef, useState } from 'react';
import { LogIn, X } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const GOOGLE_CLIENT_ID = (
  (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? ''
).trim();

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: Record<string, unknown>) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

async function createGoogleNoncePair(): Promise<{ rawNonce: string; hashedNonce: string }> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const rawNonce = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawNonce));
  const hashedNonce = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return { rawNonce, hashedNonce };
}

export function AuthModal({ open, onClose }: AuthModalProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [gisReady, setGisReady] = useState(false);
  const [gisFailed, setGisFailed] = useState(false);
  const btnRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open || !isSupabaseConfigured || !supabase || !GOOGLE_CLIENT_ID) return;
    const client = supabase;
    let cancelled = false;

    const loadGis = () =>
      new Promise<void>((resolve, reject) => {
        if (window.google?.accounts?.id) return resolve();
        const existing = document.querySelector<HTMLScriptElement>(
          'script[src="https://accounts.google.com/gsi/client"]'
        );
        if (existing) {
          existing.addEventListener('load', () => resolve(), { once: true });
          existing.addEventListener('error', () => reject(new Error('GIS failed')), { once: true });
          return;
        }
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('GIS failed'));
        document.head.appendChild(script);
      });

    (async () => {
      try {
        await loadGis();
        const { rawNonce, hashedNonce } = await createGoogleNoncePair();
        if (cancelled || !btnRef.current || !window.google?.accounts?.id) return;
        btnRef.current.innerHTML = '';
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          ux_mode: 'popup',
          context: 'signin',
          nonce: hashedNonce,
          callback: async (response: { credential?: string }) => {
            if (!response.credential) {
              setErrorMsg('Login Google dibatalkan atau gagal mendapatkan token.');
              return;
            }
            setErrorMsg(null);
            setLoading(true);
            const { error } = await client.auth.signInWithIdToken({
              provider: 'google',
              token: response.credential,
              nonce: rawNonce,
            });
            setLoading(false);
            if (error) {
              setErrorMsg(error.message);
            } else {
              onCloseRef.current();
            }
          },
        });
        window.google.accounts.id.renderButton(btnRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          width: 300,
          logo_alignment: 'center',
          locale: 'id',
        });
        setGisReady(true);
        setGisFailed(false);
      } catch {
        if (!cancelled) setGisFailed(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const handleGoogleLogin = async () => {
    if (!supabase) return;
    setErrorMsg(null);
    setLoading(true);

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin + window.location.pathname,
      },
    });

    if (error) {
      setErrorMsg(error.message);
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="pixel-box relative w-full max-w-sm bg-[#1f1714] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="pixel-btn absolute right-4 top-4 bg-[#2e221d] p-1.5 text-amber-200"
          aria-label="Tutup"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center text-center">
          <div className="pixel-panel flex h-12 w-12 items-center justify-center bg-amber-500/20 text-amber-300">
            <LogIn className="h-6 w-6" />
          </div>
          <h2 className="font-display mt-3 text-base font-bold text-amber-300">MASUK KE ES KOPI</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Gunakan akun Google (terhubung ke sgun-core) untuk menyimpan progres kedai es kopi, saldo
            BEANS & BCoin, serta bersaing di Leaderboard.
          </p>
        </div>

        {!isSupabaseConfigured ? (
          <div className="mt-5 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs text-amber-200">
            Tambahkan <code className="rounded bg-black/30 px-1">VITE_SUPABASE_URL</code> dan{' '}
            <code className="rounded bg-black/30 px-1">VITE_SUPABASE_ANON_KEY</code> di{' '}
            <code className="rounded bg-black/30 px-1">.env</code> untuk mengaktifkan login Google.
          </div>
        ) : (
          <div className="mt-6 flex flex-col items-center space-y-3">
            {GOOGLE_CLIENT_ID && (
              <div
                ref={btnRef}
                style={{ colorScheme: 'light' }}
                className="flex min-h-[40px] w-[300px] justify-center overflow-hidden rounded-full"
              />
            )}

            {(!GOOGLE_CLIENT_ID || gisFailed || !gisReady) && (
              <button
                onClick={handleGoogleLogin}
                disabled={loading}
                className="pixel-btn flex w-full items-center justify-center gap-3 bg-amber-100 px-4 py-3 text-xs font-bold text-slate-950 disabled:opacity-60"
              >
                <span>{loading ? 'Menghubungkan...' : 'Lanjutkan dengan Google'}</span>
              </button>
            )}

            {errorMsg && (
              <p className="w-full rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-center text-xs text-rose-300">
                {errorMsg}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
