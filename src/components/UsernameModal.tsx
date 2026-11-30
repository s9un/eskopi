import { useState } from 'react';
import { UserCheck } from 'lucide-react';

interface UsernameModalProps {
  open: boolean;
  onSave: (username: string) => Promise<string | null>;
}

export function UsernameModal({ open, onSave }: UsernameModalProps) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleChange = (raw: string) => {
    setValue(raw.toLowerCase().replace(/[^a-z0-9]/g, ''));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = value.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!/^[a-z0-9]{3,20}$/.test(cleaned)) {
      setError('Username harus 3–20 karakter (hanya huruf kecil a-z dan angka 0-9).');
      return;
    }

    setError(null);
    setSaving(true);
    const err = await onSave(cleaned);
    setSaving(false);
    if (err) setError(err);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="relative w-full max-w-sm rounded-3xl border border-white/15 bg-slate-900 p-6 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300">
            <UserCheck className="h-6 w-6" />
          </div>
          <h2 className="font-display mt-3 text-xl font-bold text-white">Buat Username Baru</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Gunakan huruf kecil &amp; angka saja (3–20 karakter, tanpa spasi/tanda baca).{' '}
            <strong className="text-amber-300">
              Username bersifat permanen untuk seluruh game sgun-core.
            </strong>
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          <input
            type="text"
            value={value}
            onChange={(e) => handleChange(e.target.value)}
            placeholder="contoh: kopiboss99"
            maxLength={20}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            className="w-full rounded-2xl border border-white/15 bg-slate-950 px-4 py-3 text-sm lowercase text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
          />

          {error && (
            <p className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="font-display w-full rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-500 py-3 text-sm font-bold text-slate-950 shadow-lg transition hover:brightness-110 active:scale-95 disabled:opacity-60"
          >
            {saving ? 'Menyimpan...' : 'Simpan Username'}
          </button>
        </form>
      </div>
    </div>
  );
}
