import { useState } from 'react';
import { Check, Coffee, Copy, ExternalLink, X } from 'lucide-react';

interface SaweriaModalProps {
  open: boolean;
  username: string | null;
  onClose: () => void;
}

const SAWERIA_URL =
  (import.meta.env.VITE_SAWERIA_URL as string | undefined) || 'https://saweria.co';

export function SaweriaModal({ open, username, onClose }: SaweriaModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const noteCode = `BEANS:${username || 'username_anda'}`;

  const handleCopy = () => {
    navigator.clipboard.writeText(noteCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        className="pixel-box relative w-full max-w-md bg-[#1f1714] p-6"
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
            <Coffee className="h-6 w-6" />
          </div>
          <h2 className="font-display mt-3 text-2xl font-bold text-white">Top-Up BEANS</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">
            Top-up <strong className="text-amber-300">BEANS</strong> lewat{' '}
            <strong className="text-amber-300">Saweria.co</strong> untuk ditukar ke BCoin (1 BEANS =
            10 BCoin) atau beli booster kedai. Konversi:{' '}
            <strong className="text-white">Rp 1.000 = 100 BEANS</strong>.
          </p>
        </div>

        <div className="pixel-panel mt-4 space-y-3 bg-[#140f0d] p-4 text-xs text-slate-300">
          <p className="font-semibold text-white">Cara Top-up Otomatis:</p>
          <ol className="list-inside list-decimal space-y-1 text-slate-400">
            <li>Salin kode pesan di bawah ini.</li>
            <li>Buka Saweria, pilih nominal (misal Rp 1.000 = 100 BEANS).</li>
            <li>
              Tempel kode pada kolom <strong className="text-slate-200">Pesan / Dukungan</strong>.
            </li>
          </ol>

          <div className="flex items-center justify-between rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2">
            <code className="font-mono text-sm font-bold text-amber-200">{noteCode}</code>
            <button
              onClick={handleCopy}
              className="flex items-center gap-1 rounded-lg bg-amber-400/20 px-2.5 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-400/35"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Disalin' : 'Salin'}
            </button>
          </div>
        </div>

        <div className="mt-3 rounded-2xl border border-rose-400/20 bg-rose-500/5 p-3 text-[11px] leading-relaxed text-slate-300">
          <p className="font-semibold text-rose-200">Ketentuan Transaksi:</p>
          <ul className="mt-1 list-inside list-disc space-y-0.5 text-slate-400">
            <li>Konversi: Rp 1.000 = 100 BEANS (pembulatan ke bawah per Rp 10 = 1 BEANS).</li>
            <li>
              Wajib menyertakan kode {noteCode} di Pesan/Dukungan (huruf besar/kecil &amp; spasi
              setelah &ldquo;:&rdquo; bebas).
            </li>
            <li>Saldo BEANS bersifat digital dan non-refundable.</li>
          </ul>
        </div>

        <a
          href={SAWERIA_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-display pixel-btn mt-4 flex w-full items-center justify-center gap-2 bg-amber-400 px-4 py-3 text-xs font-bold text-slate-950"
        >
          <span>Buka Saweria.co</span>
          <ExternalLink className="h-4 w-4" />
        </a>
      </div>
    </div>
  );
}
