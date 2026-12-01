import { LOCATIONS, type ServeMode, type WeatherId } from '../data/gameData';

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
  fullHeight?: boolean;
}

type CharDir = 'front' | 'right' | 'left' | 'back';

const DIR_POS: Record<CharDir, string> = {
  front: '0% 0%',
  right: '33.3333% 0%',
  left: '66.6666% 0%',
  back: '100% 0%',
};

function PixelCharSprite({
  charIndex,
  dir,
  className = '',
}: {
  charIndex: number;
  dir: CharDir;
  className?: string;
}) {
  const idx = ((charIndex % 8) + 8) % 8 + 1;
  return (
    <div
      className={className}
      style={{
        backgroundImage: `url(./sprites/char${idx}.png)`,
        backgroundSize: '400% 100%',
        backgroundPosition: DIR_POS[dir],
        backgroundRepeat: 'no-repeat',
        imageRendering: 'pixelated',
      }}
    />
  );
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
  fullHeight = false,
}: StandSceneProps) {
  const loc = LOCATIONS.find((l) => l.id === locationId) ?? LOCATIONS[0];
  const latestBubble = bubbles[bubbles.length - 1] ?? null;
  const queueTick = latestBubble?.id ?? 0;

  const charSizeClass =
    loc.charScale === 'building'
      ? 'h-[33%] aspect-[3/5]'
      : 'h-[42%] aspect-[3/5]';

  const queueHeightClass =
    loc.charScale === 'building'
      ? 'h-full'
      : 'h-full';

  const weatherTint = {
    'sunny-hot': 'bg-amber-400/10',
    sunny: 'bg-transparent',
    cloudy: 'bg-slate-900/20',
    rainy: 'bg-slate-950/35',
  }[weatherId];

  return (
    <div
      className={`relative mx-auto aspect-video w-full overflow-hidden bg-[#140f0d] ${
        fullHeight ? 'max-h-full' : 'max-h-[48dvh]'
      }`}
    >
      {/* Main Cleaned Venue Background (locked 16:9, zero cropping) */}
      <img
        src={`./locations/${loc.id}.jpg`}
        alt={loc.name}
        className="h-full w-full object-fill"
        style={{ imageRendering: 'pixelated' }}
        draggable={false}
      />

      {/* Weather Atmosphere Tint */}
      <div className={`pointer-events-none absolute inset-0 ${weatherTint}`} />

      {/* Animated Barista Pouring Coffee Overlay (triggers when a buyer orders) */}
      {isSelling && latestBubble?.positive && (
        <div
          key={`pour-${latestBubble.id}`}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: loc.baristaSpot.left, top: loc.baristaSpot.top }}
        >
          {/* Pixel Coffee Pour Stream + Rising Steam */}
          <div className="animate-pour-splash flex flex-col items-center">
            <div className="h-2.5 w-1 bg-amber-300 shadow-[0_0_6px_rgba(251,191,36,0.9)]" />
            <div className="mt-0.5 h-1.5 w-2.5 bg-amber-900" />
          </div>
          <div className="animate-steam-rise -mt-4 flex justify-center gap-1">
            <div className="h-1.5 w-1 bg-white/90" />
            <div className="h-2 w-1 bg-amber-100/80" />
          </div>
        </div>
      )}

      {/* Active Queue of Buyers (3 Characters Stepping Forward) */}
      {isSelling && (
        <div
          className={`pointer-events-none absolute -translate-x-1/2 ${
            loc.charScale === 'building' ? 'h-[33%]' : 'h-[42%]'
          }`}
          style={{ left: loc.queueSpot.left, bottom: loc.queueSpot.bottom }}
        >
          <div key={`q-${queueTick}`} className="animate-queue-step relative flex h-full items-end">
            {[0, 1, 2].map((slot) => {
              const charId = (queueTick + slot) % 8;
              const offsetX = slot * 22;
              const offsetY = slot * 2;
              return (
                <div
                  key={slot}
                  className="animate-queue-bob relative h-full"
                  style={{
                    transform: `translate(${offsetX}px, ${offsetY}px)`,
                    animationDelay: `${slot * -0.2}s`,
                    zIndex: 10 - slot,
                  }}
                >
                  <PixelCharSprite
                    charIndex={charId}
                    dir={slot === 0 ? 'back' : 'left'}
                    className={`${queueHeightClass} aspect-[3/5]`}
                  />
                </div>
              );
            })}
          </div>

          {/* Exiting Buyer Walking Away Right With Cup */}
          {latestBubble && (
            <div
              key={`exit-${latestBubble.id}`}
              className="animate-customer-exit pointer-events-none absolute bottom-0 left-3 z-20 flex h-full items-center"
            >
              <PixelCharSprite
                charIndex={Math.max(0, latestBubble.id - 1)}
                dir="right"
                className="h-full aspect-[3/5]"
              />
              {latestBubble.positive && (
                <span className="-ml-2 mt-1 text-sm drop-shadow">
                  {serveMode === 'hot' ? '☕' : '🧊'}
                </span>
              )}
            </div>
          )}

          {/* Emoticon Bubble Above Front Buyer */}
          {latestBubble && (
            <div
              key={`bubble-${latestBubble.id}`}
              className="pointer-events-none absolute -top-7 left-5 z-30 -translate-x-1/2"
            >
              <div
                className={`animate-pop-bubble pixel-box px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                  latestBubble.positive ? 'bg-emerald-400 text-slate-950' : 'bg-rose-500 text-white'
                }`}
              >
                {latestBubble.text}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Wandering Characters Around the Venue (Using 8x 4-side Sprite Sheets) */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        <div
          className={`animate-wander-right absolute bottom-[3%] left-0 ${charSizeClass}`}
          style={{ animationDelay: '-1s' }}
        >
          <PixelCharSprite
            charIndex={1}
            dir="right"
            className="animate-queue-bob h-full w-full"
          />
        </div>
        <div
          className={`animate-wander-left absolute bottom-[1%] left-0 ${charSizeClass}`}
          style={{ animationDelay: '-4.2s' }}
        >
          <PixelCharSprite
            charIndex={4}
            dir="left"
            className="animate-queue-bob h-full w-full"
          />
        </div>
        <div
          className={`animate-wander-right absolute bottom-[4%] left-0 ${charSizeClass}`}
          style={{ animationDelay: '-6.5s', animationDuration: '11.5s' }}
        >
          <PixelCharSprite
            charIndex={6}
            dir="right"
            className="animate-queue-bob h-full w-full"
          />
        </div>
      </div>

      {/* Pixel Rain Overlay */}
      {weatherId === 'rainy' && (
        <div
          className="animate-rain-fall pointer-events-none absolute -inset-8 z-20 opacity-45"
          style={{
            backgroundImage:
              'repeating-linear-gradient(105deg, transparent, transparent 14px, rgba(186,230,253,0.75) 14px, rgba(186,230,253,0.75) 16px)',
          }}
        />
      )}

      {/* Active Upgrades Mini Strip (Bottom-Left) */}
      {upgrades.length > 0 && (
        <div className="pointer-events-none absolute bottom-2 left-2 z-20 flex gap-1">
          {upgrades.includes('espresso') && (
            <span className="pixel-panel bg-[#1a1412]/90 px-1.5 py-0.5 text-[10px]">☕</span>
          )}
          {upgrades.includes('promo') && (
            <span className="pixel-panel bg-[#1a1412]/90 px-1.5 py-0.5 text-[10px]">📣</span>
          )}
          {upgrades.includes('cooler') && (
            <span className="pixel-panel bg-[#1a1412]/90 px-1.5 py-0.5 text-[10px]">❄️</span>
          )}
          {upgrades.includes('canopy') && (
            <span className="pixel-panel bg-[#1a1412]/90 px-1.5 py-0.5 text-[10px]">⛺</span>
          )}
        </div>
      )}

      {/* Day Cycle Progress Bar (Bottom-Right) */}
      {isSelling && (
        <div className="pointer-events-none absolute bottom-2 right-2 z-20 flex flex-col items-end gap-1">
          <div className="pixel-box bg-[#1a1412]/90 px-2 py-0.5 text-[9px] font-bold text-amber-200">
            HARI {Math.round(progress)}% • STOK ~{cupsLeftEstimate}
          </div>
          <div className="pixel-box h-2 w-28 overflow-hidden bg-[#1a1412]">
            <div
              className="h-full w-full origin-left bg-emerald-400 transition-transform duration-150"
              style={{ transform: `scaleX(${Math.max(0, Math.min(1, progress / 100))})` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
