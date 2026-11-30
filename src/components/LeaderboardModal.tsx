import { useEffect, useState } from 'react';
import { Crown, X } from 'lucide-react';
import { supabaseLemonade } from '../lib/supabase';

interface LeaderboardRow {
  username: string;
  beans_balance: number;
  day: number;
  total_cups_sold: number;
}

interface LeaderboardModalProps {
  open: boolean;
  currentUsername: string | null;
  onClose: () => void;
}

export function LeaderboardModal({
  open,
  currentUsername,
  onClose,
}: LeaderboardModalProps) {
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);

  useEffect(() => {
    if (!open || !supabaseLemonade) return;
    let active = true;
    supabaseLemonade.rpc('get_leaderboard').then(({ data }) => {
      if (!active) return;
      setRows((data as LeaderboardRow[]) ?? []);
    });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/15 bg-slate-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">Leaderboard Barista</h2>
              <p className="text-[11px] text-slate-400">Peringkat berdasarkan saldo BEANS</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="rounded-full bg-white/10 p-2 text-slate-300 hover:bg-white/20 hover:text-white"
            aria-label="Tutup leaderboard"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto p-5">
          {rows === null ? (
            <p className="py-10 text-center text-xs text-slate-400">Memuat peringkat...</p>
          ) : rows.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">Belum ada data barista.</p>
          ) : (
            rows.map((row, idx) => {
              const isMe = currentUsername && row.username === currentUsername;
              return (
                <div
                  key={row.username}
                  className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 ${
                    isMe ? 'border-amber-400/60 bg-amber-500/15' : 'border-white/10 bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-display flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-xs font-bold text-amber-300">
                      #{idx + 1}
                    </span>
                    <div>
                      <p className="text-xs font-bold text-white">@{row.username}</p>
                      <p className="text-[10px] text-slate-400">
                        Hari {row.day} • {row.total_cups_sold} gelas terjual
                      </p>
                    </div>
                  </div>
                  <span className="font-display text-sm font-bold text-amber-300">
                    {row.beans_balance.toLocaleString()} BEANS
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
