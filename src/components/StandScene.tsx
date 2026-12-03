import { useEffect, useRef } from 'react';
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
  serveIntervalSec: number;
  onServeCustomer: () => void;
  fullHeight?: boolean;
}

type CharDir = 'front' | 'right' | 'left' | 'back';

const DIR_POS: Record<CharDir, string> = {
  front: '0% 0%',
  right: '33.3333% 0%',
  left: '66.6666% 0%',
  back: '100% 0%',
};

type ActorState = 'passby' | 'entering' | 'queuing' | 'leaving';

interface Actor {
  id: number;
  charIndex: number;
  state: ActorState;
  x: number; // 0..100 (% of scene width)
  y: number; // bottom %
  dir: CharDir;
  walkDir: -1 | 1; // -1 = left, 1 = right
  speed: number; // % per second
  queueSlot: number; // 0, 1, 2
  hasCup: boolean;
}

const ACTOR_SLOTS = [0, 1, 2, 3, 4, 5];

function getSidewalkBottom(locId: string, x: number): number {
  if (locId === 'bigstore') {
    // Diagonal sidewalk: left (x=0) bottom ~4%, right (x=100) bottom ~25%
    return 4 + (x / 100) * 21;
  }
  return 3.5;
}

function getNextTailSlot(actors: Actor[]): number {
  let maxSlot = -1;
  for (const a of actors) {
    if ((a.state === 'queuing' || a.state === 'entering') && a.queueSlot > maxSlot) {
      maxSlot = a.queueSlot;
    }
  }
  return maxSlot + 1;
}

function normalizeQueueSlots(actors: Actor[], qX: number) {
  const active = actors
    .filter((a) => a.state === 'queuing' || a.state === 'entering')
    .sort((a, b) => {
      // Arrived ('queuing') actors ALWAYS occupy front slots before walking ('entering') actors
      if (a.state !== b.state) return a.state === 'queuing' ? -1 : 1;
      if (a.state === 'queuing') return a.queueSlot - b.queueSlot;
      return Math.abs(a.x - qX) - Math.abs(b.x - qX);
    });
  active.forEach((a, idx) => {
    a.queueSlot = idx;
  });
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
  serveIntervalSec,
  onServeCustomer,
  fullHeight = false,
}: StandSceneProps) {
  const loc = LOCATIONS.find((l) => l.id === locationId) ?? LOCATIONS[0];
  const latestBubble = bubbles[bubbles.length - 1] ?? null;

  const charSizeClass =
    loc.charScale === 'building'
      ? 'h-[24%] aspect-[4/5]'
      : 'h-[42%] aspect-[4/5]';

  const weatherTint = {
    'sunny-hot': 'bg-amber-400/10',
    sunny: 'bg-transparent',
    cloudy: 'bg-slate-900/20',
    rainy: 'bg-slate-950/35',
  }[weatherId];

  const queueBaseX = parseFloat(loc.queueSpot.left);
  const queueBaseBottom = parseFloat(loc.queueSpot.bottom);

  const queueStepX = loc.charScale === 'building' ? 7.1 : 10.5;
  const queueStepY = loc.id === 'bigstore' ? 1.35 : 0.3;

  // Unified Actor Pool (6 characters: some pass by, some enter queue, buyers exit along sidewalk)
  const actorsRef = useRef<Actor[]>([
    { id: 0, charIndex: 0, state: 'queuing', x: queueBaseX, y: queueBaseBottom, dir: 'back', walkDir: 1, speed: 12, queueSlot: 0, hasCup: false },
    { id: 1, charIndex: 2, state: 'queuing', x: queueBaseX + queueStepX, y: queueBaseBottom + queueStepY, dir: 'left', walkDir: 1, speed: 12, queueSlot: 1, hasCup: false },
    { id: 2, charIndex: 5, state: 'passby', x: 74, y: getSidewalkBottom(loc.id, 74), dir: 'left', walkDir: -1, speed: 11, queueSlot: -1, hasCup: false },
    { id: 3, charIndex: 1, state: 'passby', x: 8, y: getSidewalkBottom(loc.id, 8), dir: 'right', walkDir: 1, speed: 10.5, queueSlot: -1, hasCup: false },
    { id: 4, charIndex: 4, state: 'passby', x: 82, y: getSidewalkBottom(loc.id, 82), dir: 'left', walkDir: -1, speed: 9.5, queueSlot: -1, hasCup: false },
    { id: 5, charIndex: 6, state: 'passby', x: 45, y: getSidewalkBottom(loc.id, 45), dir: 'right', walkDir: 1, speed: 11, queueSlot: -1, hasCup: false },
  ]);

  const actorDomRefs = useRef<(HTMLDivElement | null)[]>([]);
  const spriteDomRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cupDomRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const lastBubbleIdRef = useRef<number>(0);
  const serveAccRef = useRef<number>(0);
  const onServeRef = useRef(onServeCustomer);
  const serveIntervalRef = useRef(serveIntervalSec);

  useEffect(() => {
    onServeRef.current = onServeCustomer;
    serveIntervalRef.current = serveIntervalSec;
  }, [onServeCustomer, serveIntervalSec]);

  // When a sale/rejection happens, front buyer exits along sidewalk (random left/right) & queue advances
  useEffect(() => {
    if (!latestBubble || latestBubble.id === lastBubbleIdRef.current) return;
    lastBubbleIdRef.current = latestBubble.id;

    const actors = actorsRef.current;
    // Find front queuing actor (slot 0)
    const front = actors.find((a) => a.state === 'queuing' && a.queueSlot === 0);
    if (front) {
      const randDir: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
      front.state = 'leaving';
      front.queueSlot = -1;
      front.walkDir = randDir;
      front.dir = randDir === 1 ? 'right' : 'left';
      front.hasCup = latestBubble.positive;
      front.speed = 12 + Math.random() * 3;

      // Compact remaining queue: queuing actors always come before entering actors!
      normalizeQueueSlots(actors, queueBaseX);
    }

    // Only assign the NEAREST passby pedestrian close to the queue tail (never someone far away)
    const activeInQueue = actors.filter(
      (a) => a.state === 'queuing' || a.state === 'entering'
    ).length;
    if (activeInQueue < 3) {
      const tailSlot = getNextTailSlot(actors);
      const tailX = queueBaseX + tailSlot * queueStepX;
      const nearby = actors
        .filter((a) => a.state === 'passby' && Math.abs(a.x - tailX) <= 22)
        .sort((a, b) => Math.abs(a.x - tailX) - Math.abs(b.x - tailX));
      if (nearby[0]) {
        nearby[0].state = 'entering';
        nearby[0].queueSlot = tailSlot;
        nearby[0].speed = 16;
        nearby[0].hasCup = false;
      }
    }
  }, [latestBubble, queueBaseX, queueStepX]);

  // Lightweight 20fps animation loop updating DOM transforms directly (zero React re-renders)
  useEffect(() => {
    let lastTime = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.15, (now - lastTime) / 1000);
      lastTime = now;

      const qX = parseFloat(loc.queueSpot.left);
      const qY = parseFloat(loc.queueSpot.bottom);
      const actors = actorsRef.current;

      // Always keep queue slots normalized so arrived buyers occupy front slots 0, 1, ...
      normalizeQueueSlots(actors, qX);

      // Only trigger a sale/complaint when a customer is ACTUALLY standing at slot 0 (x ≈ qX)
      const frontStanding = actors.find(
        (act) => act.state === 'queuing' && act.queueSlot === 0 && Math.abs(act.x - qX) <= 1.2
      );
      if (isSelling && frontStanding) {
        serveAccRef.current += dt;
        if (serveAccRef.current >= serveIntervalRef.current) {
          serveAccRef.current = 0;
          onServeRef.current();
        }
      } else {
        serveAccRef.current = 0;
      }

      for (let i = 0; i < actors.length; i++) {
        const a = actors[i];

        if (a.state === 'queuing') {
          const targetX = qX + a.queueSlot * queueStepX;
          const targetY = qY + a.queueSlot * queueStepY;
          const dx = targetX - a.x;
          const dy = targetY - a.y;
          const stepDist = 42 * dt;
          if (Math.abs(dx) > 0.6 || Math.abs(dy) > 0.6) {
            a.x += Math.abs(dx) <= stepDist ? dx : Math.sign(dx) * stepDist;
            a.y += Math.abs(dy) <= stepDist ? dy : Math.sign(dy) * stepDist;
            a.dir = dx >= 0 ? 'right' : 'left';
          } else {
            a.x = targetX;
            a.y = targetY;
            a.dir = a.queueSlot === 0 ? 'back' : 'left';
          }
        } else if (a.state === 'entering') {
          const standingCount = actors.filter((act) => act.state === 'queuing').length;
          // Always walk toward the exact next open standing slot (0 first, then 1, then 2)
          const targetX = qX + standingCount * queueStepX;
          const sidewalkY = getSidewalkBottom(loc.id, a.x);
          const dx = targetX - a.x;

          if (Math.abs(dx) > 2.0) {
            // Walk along sidewalk toward the first open slot
            const stepDir: -1 | 1 = dx > 0 ? 1 : -1;
            a.walkDir = stepDir;
            a.dir = stepDir === 1 ? 'right' : 'left';
            a.x += stepDir * Math.max(20, a.speed) * dt;
            a.y += (sidewalkY - a.y) * Math.min(1, dt * 8);
          } else {
            // Arrived at the exact open slot!
            a.state = 'queuing';
            a.queueSlot = standingCount;
            normalizeQueueSlots(actors, qX);
            a.dir = a.queueSlot === 0 ? 'back' : 'left';
          }
        } else if (a.state === 'leaving') {
          // Step from shop doorway down onto sidewalk, then walk off-screen left or right
          a.x += a.walkDir * a.speed * dt;
          const sidewalkY = getSidewalkBottom(loc.id, Math.max(0, Math.min(100, a.x)));
          a.y += (sidewalkY - a.y) * Math.min(1, dt * 5);
          a.dir = a.walkDir === 1 ? 'right' : 'left';

          if (a.x < -12 || a.x > 112) {
            // Respawn cleanly on either edge as a fresh passby pedestrian
            const spawnLeft = Math.random() < 0.5;
            a.x = spawnLeft ? -10 : 110;
            a.walkDir = spawnLeft ? 1 : -1;
            a.dir = spawnLeft ? 'right' : 'left';
            a.y = getSidewalkBottom(loc.id, spawnLeft ? 0 : 100);
            a.charIndex = (a.charIndex + 3) % 8;
            a.hasCup = false;
            a.state = 'passby';
            a.queueSlot = -1;
          }
        } else {
          // 'passby' along sidewalk — if passing near queue tail and queue < 3, may turn in
          a.x += a.walkDir * a.speed * dt;
          a.y = getSidewalkBottom(loc.id, Math.max(0, Math.min(100, a.x)));
          a.dir = a.walkDir === 1 ? 'right' : 'left';

          const activeCount = actors.filter(
            (act) => act.state === 'queuing' || act.state === 'entering'
          ).length;
          if (isSelling && activeCount < 3) {
            const tailSlot = getNextTailSlot(actors);
            const tailX = qX + tailSlot * queueStepX;
            const turnRadius = activeCount < 2 ? 22 : 14;
            const turnChance = activeCount < 2 ? 0.25 : 0.1;
            if (Math.abs(a.x - tailX) <= turnRadius && Math.random() < turnChance) {
              a.state = 'entering';
              a.queueSlot = tailSlot;
              a.speed = 18;
              normalizeQueueSlots(actors, qX);
            }
          }

          if (a.x < -12 || a.x > 112) {
            const spawnLeft = Math.random() < 0.5;
            a.x = spawnLeft ? -10 : 110;
            a.walkDir = spawnLeft ? 1 : -1;
            a.dir = spawnLeft ? 'right' : 'left';
            a.y = getSidewalkBottom(loc.id, spawnLeft ? 0 : 100);
            a.charIndex = (a.charIndex + 1) % 8;
            a.hasCup = false;
          }
        }

        // Apply directly to DOM
        const el = actorDomRefs.current[i];
        const sp = spriteDomRefs.current[i];
        const cup = cupDomRefs.current[i];
        if (el) {
          el.style.left = `${a.x.toFixed(2)}%`;
          el.style.bottom = `${a.y.toFixed(2)}%`;
          el.style.zIndex =
            a.state === 'queuing' ? String(15 - Math.min(4, a.queueSlot)) : '10';
        }
        if (sp) {
          sp.style.backgroundImage = `url(./sprites/char${a.charIndex + 1}.png)`;
          sp.style.backgroundPosition = DIR_POS[a.dir];
        }
        if (cup) {
          cup.style.display = a.hasCup ? 'block' : 'none';
        }
      }
    }, 50);

    return () => window.clearInterval(interval);
  }, [loc.id, loc.queueSpot.left, loc.queueSpot.bottom, queueStepX, queueStepY, isSelling]);

  return (
    <div
      className={`relative mx-auto aspect-video w-full overflow-hidden bg-[#140f0d] ${fullHeight ? 'max-h-full' : 'max-h-[48dvh]'
        }`}
    >
      {/* Main Cleaned Venue Background (locked 16:9, zero cropping) */}
      <img
        src={`./locations/${loc.id}.jpg?v=13`}
        alt={loc.name}
        className="h-full w-full object-fill"
        style={{ imageRendering: 'pixelated' }}
        draggable={false}
      />

      {/* Weather Atmosphere Tint */}
      <div className={`pointer-events-none absolute inset-0 ${weatherTint}`} />

      {/* Animated 4-Frame Barista Sprite (Per-Venue Calibrated to Counter Top) */}
      {loc.baristaSprite && (
        <div
          key={
            isSelling && latestBubble?.positive
              ? `barista-pour-${latestBubble.id}`
              : 'barista-idle'
          }
          className={`pointer-events-none absolute z-[5] aspect-square -translate-x-1/2 -translate-y-full ${loc.baristaSprite.heightClass
            } ${isSelling && latestBubble?.positive ? 'animate-barista-sprite' : ''}`}
          style={{
            left: loc.baristaSprite.left,
            top: loc.baristaSprite.top,
            backgroundImage: 'url(./sprites/barista.png?v=2)',
            backgroundSize: '400% 100%',
            backgroundPosition: '0% 0%',
            backgroundRepeat: 'no-repeat',
            imageRendering: 'pixelated',
          }}
        />
      )}

      {isSelling && latestBubble?.positive && (
        <div
          key={`pour-${latestBubble.id}`}
          className="pointer-events-none absolute z-[8] -translate-x-1/2 -translate-y-1/2"
          style={{ left: loc.baristaSpot.left, top: loc.baristaSpot.top }}
        >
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

      {/* Unified Streamlined Actors (Sidewalk Pedestrians + Buyers + Leaving Buyers, z-10) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {ACTOR_SLOTS.map((idx) => (
          <div
            key={idx}
            ref={(el) => {
              actorDomRefs.current[idx] = el;
            }}
            className={`pointer-events-none absolute -translate-x-1/2 ${charSizeClass}`}
            style={{
              left: '-15%',
              bottom: '4%',
              zIndex: 10,
            }}
          >
            <div className="animate-queue-bob relative h-full w-full">
              <div
                ref={(el) => {
                  spriteDomRefs.current[idx] = el;
                }}
                className="h-full w-full"
                style={{
                  backgroundImage: `url(./sprites/char${(idx % 8) + 1}.png)`,
                  backgroundSize: '400% 100%',
                  backgroundPosition: DIR_POS.right,
                  backgroundRepeat: 'no-repeat',
                  imageRendering: 'pixelated',
                }}
              />
              <span
                ref={(el) => {
                  cupDomRefs.current[idx] = el;
                }}
                style={{ display: 'none' }}
                className="absolute right-0 top-[46%] text-xs drop-shadow"
              >
                {serveMode === 'hot' ? '☕' : '🧊'}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Emoticon Bubble Above Front Buyer at Counter */}
      {isSelling && latestBubble && (
        <div
          key={`bubble-${latestBubble.id}`}
          className="pointer-events-none absolute z-30 -translate-x-1/2"
          style={{ left: loc.queueSpot.left, bottom: `calc(${loc.queueSpot.bottom} + 25%)` }}
        >
          <div
            className={`animate-pop-bubble pixel-box px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${latestBubble.positive ? 'bg-emerald-400 text-slate-950' : 'bg-rose-500 text-white'
              }`}
          >
            {latestBubble.text}
          </div>
        </div>
      )}

      {/* Foreground Props for Bigstore (z-20: Pedestrians & Queue Walk BEHIND Banner & Motor) */}
      {loc.id === 'bigstore' && (
        <>
          <img
            src="./locations/bigstore-banner.png?v=2"
            alt="Standing Banner Es Kopi"
            className="pointer-events-none absolute bottom-[1%] left-[40.5%] z-20 w-[11.25%]"
            style={{ imageRendering: 'pixelated' }}
            draggable={false}
          />
          <img
            src="./locations/bigstore-motor.png?v=2"
            alt="Parkir Motor"
            className="pointer-events-none absolute bottom-[3.5%] right-[0.5%] z-20 w-[28.5%]"
            style={{ imageRendering: 'pixelated' }}
            draggable={false}
          />
        </>
      )}

      {/* Foreground Props for Park (z-20: Bushes in front of walking characters) */}
      {loc.id === 'park' && (
        <>
          <img
            src="./locations/park-bush-l.png"
            alt="Semak Kiri"
            className="pointer-events-none absolute bottom-0 left-0 z-20 w-[16%]"
            style={{ imageRendering: 'pixelated' }}
            draggable={false}
          />
          <img
            src="./locations/park-bush-r.png?v=2"
            alt="Semak Kanan"
            className="pointer-events-none absolute -bottom-[3.5%] right-0 z-20 w-[18%]"
            style={{ imageRendering: 'pixelated' }}
            draggable={false}
          />
        </>
      )}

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
