import type { ServeMode, WeatherId } from '../data/gameData';

export interface SimEventBubble {
  id: number;
  text: string;
  positive: boolean;
}

interface StandSceneProps {
  weatherId: WeatherId;
  locationId: string;
  serveMode: ServeMode;
  upgrades: string[];
  isSelling: boolean;
  progress: number;
  bubbles: SimEventBubble[];
  cupsLeftEstimate: number;
}

export function StandScene({
  weatherId,
  locationId,
  serveMode,
  upgrades,
  isSelling,
  progress,
  bubbles,
  cupsLeftEstimate,
}: StandSceneProps) {
  const skyGradient = {
    'sunny-hot': 'from-sky-400 via-amber-200/70 to-amber-100',
    sunny: 'from-sky-500 via-sky-300 to-cyan-100',
    cloudy: 'from-slate-500 via-slate-400 to-slate-200',
    rainy: 'from-slate-800 via-slate-700 to-slate-500',
  }[weatherId];

  const groundColor =
    locationId === 'office' || locationId === 'mall' || locationId === 'station'
      ? 'bg-slate-400'
      : 'bg-emerald-600';

  return (
    <div className={`relative h-48 w-full overflow-hidden bg-gradient-to-b sm:h-56 ${skyGradient}`}>
      {(weatherId === 'sunny-hot' || weatherId === 'sunny') && (
        <div
          className={`absolute right-6 top-4 h-12 w-12 rounded-full ${
            weatherId === 'sunny-hot'
              ? 'bg-amber-300 shadow-[0_0_35px_rgba(251,191,36,0.9)]'
              : 'bg-yellow-200 shadow-[0_0_24px_rgba(254,240,138,0.8)]'
          }`}
        />
      )}

      <div className="animate-float-cloud pointer-events-none absolute left-6 top-5 flex gap-1 opacity-85">
        <div className="h-6 w-14 rounded-full bg-white/80" />
        <div className="-ml-6 -mt-2 h-7 w-10 rounded-full bg-white/80" />
      </div>
      <div className="animate-float-cloud pointer-events-none absolute left-1/2 top-8 flex gap-1 opacity-70">
        <div className="h-5 w-12 rounded-full bg-white/75" />
      </div>

      {weatherId === 'rainy' && (
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'repeating-linear-gradient(105deg, transparent, transparent 14px, rgba(186,230,253,0.7) 14px, rgba(186,230,253,0.7) 15px)',
          }}
        />
      )}

      {(locationId === 'office' || locationId === 'mall' || locationId === 'station') && (
        <div className="pointer-events-none absolute inset-x-0 bottom-12 flex justify-around opacity-45">
          <div className="h-24 w-14 rounded-t-md bg-slate-700" />
          <div className="h-28 w-20 rounded-t-md bg-slate-800" />
          <div className="h-20 w-16 rounded-t-md bg-slate-700" />
        </div>
      )}
      {(locationId === 'campus' || locationId === 'suburb') && (
        <div className="pointer-events-none absolute inset-x-0 bottom-12 flex justify-between px-8 opacity-80">
          <div className="flex flex-col items-center">
            <div className="h-10 w-10 rounded-full bg-emerald-700" />
            <div className="h-5 w-2 bg-amber-900" />
          </div>
          <div className="flex flex-col items-center">
            <div className="h-12 w-12 rounded-full bg-emerald-800" />
            <div className="h-5 w-2.5 bg-amber-900" />
          </div>
        </div>
      )}

      <div className={`absolute inset-x-0 bottom-0 h-14 border-t-4 border-black/15 ${groundColor}`} />

      {/* Center Coffee Booth SVG */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2">
        <svg width="184" height="130" viewBox="0 0 184 130" fill="none">
          {/* Booth Kafe Kayu / Canopy Upgrade */}
          {upgrades.includes('canopy') && (
            <g>
              <rect x="90" y="2" width="4" height="50" fill="#78350f" />
              <path d="M20 26 Q92 -6 164 26 Z" fill="#92400e" />
              <path d="M56 26 Q92 2 128 26 Z" fill="#fef3c7" />
            </g>
          )}

          {/* Awning Roof */}
          <rect x="28" y="22" width="128" height="20" rx="6" fill="#78350f" />
          <path d="M28 36 H156 V42 H28 Z" fill="#fde68a" />

          {/* Wooden Posts */}
          <rect x="36" y="42" width="7" height="42" fill="#451a03" />
          <rect x="141" y="42" width="7" height="42" fill="#451a03" />

          {/* Counter Base */}
          <rect x="26" y="76" width="132" height="46" rx="8" fill="#451a03" />
          <rect x="30" y="80" width="124" height="38" rx="5" fill="#92400e" />
          <rect x="46" y="88" width="92" height="22" rx="6" fill="#fef3c7" />
          <text
            x="92"
            y="103"
            textAnchor="middle"
            fill="#451a03"
            fontSize="12"
            fontWeight="800"
            fontFamily="Fredoka, sans-serif"
          >
            {serveMode === 'hot' ? 'KOPI PANAS' : 'ES KOPI'}
          </text>

          {/* Coffee Pitcher: Iced (Cold) vs Steaming Pot (Hot) */}
          {serveMode === 'cold' ? (
            <>
              <rect x="64" y="54" width="22" height="22" rx="4" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="2" />
              <rect x="66" y="61" width="18" height="13" rx="2" fill="#78350f" />
              <rect x="68" y="57" width="6" height="6" rx="1" fill="#ffffff" opacity="0.9" />
              <rect x="76" y="58" width="5" height="5" rx="1" fill="#e0f2fe" opacity="0.9" />
            </>
          ) : (
            <>
              <rect x="64" y="54" width="22" height="22" rx="4" fill="#334155" stroke="#cbd5e1" strokeWidth="2" />
              <rect x="66" y="61" width="18" height="13" rx="2" fill="#451a03" />
              <path d="M71 48 Q73 43 71 39" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
              <path d="M79 48 Q81 43 79 39" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
            </>
          )}

          {/* Espresso Machine Pro Upgrade */}
          {upgrades.includes('espresso') && (
            <rect x="94" y="52" width="20" height="24" rx="3" fill="#e2e8f0" stroke="#64748b" strokeWidth="2" />
          )}

          {/* Milk Cooler Upgrade */}
          {upgrades.includes('cooler') && (
            <rect x="118" y="58" width="20" height="18" rx="3" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="2" />
          )}

          {/* Neon Coffee Promo Sign */}
          {upgrades.includes('promo') && (
            <rect x="64" y="6" width="56" height="13" rx="6" fill="#f59e0b" stroke="#fef3c7" strokeWidth="1.5" />
          )}
        </svg>
      </div>

      {isSelling && (
        <div className="pointer-events-none absolute inset-x-0 top-2 flex flex-col items-center gap-1.5 px-4">
          <div className="flex items-center gap-2 rounded-full bg-slate-950/85 px-3 py-1 text-[11px] font-bold text-amber-200">
            <span>Menyeduh... {Math.round(progress)}%</span>
            <span className="text-slate-400">•</span>
            <span className="text-cyan-300">Stok: ~{cupsLeftEstimate} gelas</span>
          </div>
          <div className="h-1.5 w-48 overflow-hidden rounded-full bg-slate-950/60">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute bottom-16 right-4 flex flex-col items-end gap-1">
        {bubbles.map((b) => (
          <div
            key={b.id}
            className={`animate-pop-bubble rounded-full px-2.5 py-1 text-[11px] font-bold shadow ${
              b.positive ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
            }`}
          >
            {b.text}
          </div>
        ))}
      </div>
    </div>
  );
}
