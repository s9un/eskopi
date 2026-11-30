import { useState } from 'react';
import { LogIn, X } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

export function AuthModal({ open, onClose }: AuthModalProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
        className="relative w-full max-w-sm rounded-3xl border border-white/15 bg-slate-900 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full bg-white/10 p-1.5 text-slate-300 hover:bg-white/20 hover:text-white"
          aria-label="Tutup"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300">
            <LogIn className="h-6 w-6" />
          </div>
          <h2 className="font-display mt-3 text-2xl font-bold text-white">Masuk ke ES KOPI</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Gunakan akun Google (terhubung ke sgun-core) untuk menyimpan progres kedai es kopi, saldo
            BEANS, dan bersaing di Leaderboard.
          </p>
        </div>

        {!isSupabaseConfigured ? (
          <div className="mt-5 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs text-amber-200">
            Tambahkan <code className="rounded bg-black/30 px-1">VITE_SUPABASE_URL</code> dan{' '}
            <code className="rounded bg-black/30 px-1">VITE_SUPABASE_ANON_KEY</code> di{' '}
            <code className="rounded bg-black/30 px-1">.env</code> untuk mengaktifkan login Google.
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            <button
              onClick={handleGoogleLogin}
              disabled={loading}
              className="flex w-full items-center justify-center gap-3 rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-slate-900 shadow transition hover:bg-slate-100 active:scale-95 disabled:opacity-60"
            >
              <span>{loading ? 'Menghubungkan...' : 'Lanjutkan dengan Google'}</span>
            </button>

            {errorMsg && (
              <p className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-center text-xs text-rose-300">
                {errorMsg}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
