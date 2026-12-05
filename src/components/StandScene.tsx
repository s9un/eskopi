import { useEffect, useRef, useState, type MouseEvent } from 'react';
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
  upgradeLevels?: Record<string, number>;
  isSelling: boolean;
  progress: number;
  bubbles: SimEventBubble[];
  serveIntervalSec: number;
  trafficMultiplier?: number;
  buyInterestScore?: number;
  onServeCustomer: () => void;
  onSceneTap?: () => void;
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

const ACTOR_SLOTS = Array.from({ length: 18 }, (_, i) => i);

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
  upgradeLevels = {},
  isSelling,
  progress,
  bubbles,
  serveIntervalSec,
  trafficMultiplier = 1,
  buyInterestScore = 1,
  onServeCustomer,
  onSceneTap,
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

  const queueStepX = loc.charScale === 'building' ? 3.55 : 5.25;
  const queueStepY = loc.id === 'bigstore' ? 0.68 : 0.15;

  // Unified Actor Pool (up to 18 characters so 2x / 4x Rush Hour visibly crowds the sidewalk)
  const actorsRef = useRef<Actor[]>([
    { id: 0, charIndex: 0, state: 'queuing', x: queueBaseX, y: queueBaseBottom, dir: 'back', walkDir: 1, speed: 12, queueSlot: 0, hasCup: false },
    { id: 1, charIndex: 2, state: 'queuing', x: queueBaseX + queueStepX, y: queueBaseBottom + queueStepY, dir: 'left', walkDir: 1, speed: 12, queueSlot: 1, hasCup: false },
    { id: 2, charIndex: 5, state: 'passby', x: 74, y: getSidewalkBottom(loc.id, 74), dir: 'left', walkDir: -1, speed: 11, queueSlot: -1, hasCup: false },
    { id: 3, charIndex: 1, state: 'passby', x: 8, y: getSidewalkBottom(loc.id, 8), dir: 'right', walkDir: 1, speed: 10.5, queueSlot: -1, hasCup: false },
    { id: 4, charIndex: 4, state: 'passby', x: 82, y: getSidewalkBottom(loc.id, 82), dir: 'left', walkDir: -1, speed: 9.5, queueSlot: -1, hasCup: false },
    { id: 5, charIndex: 6, state: 'passby', x: 45, y: getSidewalkBottom(loc.id, 45), dir: 'right', walkDir: 1, speed: 11, queueSlot: -1, hasCup: false },
    { id: 6, charIndex: 3, state: 'passby', x: -6, y: getSidewalkBottom(loc.id, 0), dir: 'right', walkDir: 1, speed: 13, queueSlot: -1, hasCup: false },
    { id: 7, charIndex: 7, state: 'passby', x: 106, y: getSidewalkBottom(loc.id, 100), dir: 'left', walkDir: -1, speed: 11, queueSlot: -1, hasCup: false },
    { id: 8, charIndex: 1, state: 'passby', x: -4, y: getSidewalkBottom(loc.id, 0), dir: 'right', walkDir: 1, speed: 14, queueSlot: -1, hasCup: false },
    { id: 9, charIndex: 4, state: 'passby', x: 104, y: getSidewalkBottom(loc.id, 100), dir: 'left', walkDir: -1, speed: 12, queueSlot: -1, hasCup: false },
    { id: 10, charIndex: 0, state: 'passby', x: -8, y: getSidewalkBottom(loc.id, 0), dir: 'right', walkDir: 1, speed: 15, queueSlot: -1, hasCup: false },
    { id: 11, charIndex: 2, state: 'passby', x: 108, y: getSidewalkBottom(loc.id, 100), dir: 'left', walkDir: -1, speed: 13, queueSlot: -1, hasCup: false },
    { id: 12, charIndex: 5, state: 'passby', x: -5, y: getSidewalkBottom(loc.id, 0), dir: 'right', walkDir: 1, speed: 14, queueSlot: -1, hasCup: false },
    { id: 13, charIndex: 7, state: 'passby', x: 105, y: getSidewalkBottom(loc.id, 100), dir: 'left', walkDir: -1, speed: 12, queueSlot: -1, hasCup: false },
    { id: 14, charIndex: 3, state: 'passby', x: -9, y: getSidewalkBottom(loc.id, 0), dir: 'right', walkDir: 1, speed: 15, queueSlot: -1, hasCup: false },
    { id: 15, charIndex: 6, state: 'passby', x: 109, y: getSidewalkBottom(loc.id, 100), dir: 'left', walkDir: -1, speed: 13, queueSlot: -1, hasCup: false },
    { id: 16, charIndex: 2, state: 'passby', x: -7, y: getSidewalkBottom(loc.id, 0), dir: 'right', walkDir: 1, speed: 14, queueSlot: -1, hasCup: false },
    { id: 17, charIndex: 4, state: 'passby', x: 107, y: getSidewalkBottom(loc.id, 100), dir: 'left', walkDir: -1, speed: 15, queueSlot: -1, hasCup: false },
  ]);

  const actorDomRefs = useRef<(HTMLDivElement | null)[]>([]);
  const spriteDomRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cupDomRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const lastBubbleIdRef = useRef<number>(0);
  const serveAccRef = useRef<number>(0);
  const lastTapAtRef = useRef<number>(0);
  const onServeRef = useRef(onServeCustomer);
  const onTapRef = useRef(onSceneTap);
  const serveIntervalRef = useRef(serveIntervalSec);
  const trafficRef = useRef(trafficMultiplier);
  const interestRef = useRef(buyInterestScore);
  const tapIdRef = useRef(1);
  const [tapBursts, setTapBursts] = useState<Array<{ id: number; xPct: number; yPct: number }>>([]);

  useEffect(() => {
    onServeRef.current = onServeCustomer;
    onTapRef.current = onSceneTap;
    serveIntervalRef.current = serveIntervalSec;
    trafficRef.current = trafficMultiplier;
    interestRef.current = buyInterestScore;
  }, [onServeCustomer, onSceneTap, serveIntervalSec, trafficMultiplier, buyInterestScore]);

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

      const activeWalkerCap = Math.max(
        3,
        Math.min(actors.length, Math.round(5 * Math.min(3.6, trafficRef.current)))
      );
      const rushSpeedMult =
        trafficRef.current >= 3 ? 1.45 : trafficRef.current >= 1.8 ? 1.25 : 1;

      for (let i = 0; i < actors.length; i++) {
        const a = actors[i];

        if (a.state === 'queuing') {
          const targetX = qX + a.queueSlot * queueStepX;
          const targetY = qY + a.queueSlot * queueStepY;
          const dx = targetX - a.x;
          const dy = targetY - a.y;
          const stepDist = 65 * rushSpeedMult * dt;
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
          normalizeQueueSlots(actors, qX);
          const targetX = qX + a.queueSlot * queueStepX;
          const sidewalkY = getSidewalkBottom(loc.id, a.x);
          const dx = targetX - a.x;

          if (Math.abs(dx) > 1.5) {
            // Walk along sidewalk toward its assigned queue slot
            const stepDir: -1 | 1 = dx > 0 ? 1 : -1;
            a.walkDir = stepDir;
            a.dir = stepDir === 1 ? 'right' : 'left';
            a.x += stepDir * Math.max(22, a.speed) * rushSpeedMult * dt;
            a.y += (sidewalkY - a.y) * Math.min(1, dt * 10);
          } else {
            // Arrived at its assigned slot!
            a.state = 'queuing';
            a.x = targetX;
            a.y = qY + a.queueSlot * queueStepY;
            a.dir = a.queueSlot === 0 ? 'back' : 'left';
          }
        } else if (a.state === 'leaving') {
          // Step from shop doorway down onto sidewalk, then walk off-screen left or right
          a.x += a.walkDir * a.speed * rushSpeedMult * dt;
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
          if (i >= activeWalkerCap && (a.x < -12 || a.x > 112)) {
            const elHidden = actorDomRefs.current[i];
            if (elHidden) elHidden.style.display = 'none';
            continue;
          }
          const elShown = actorDomRefs.current[i];
          if (elShown) elShown.style.display = 'block';

          a.x += a.walkDir * a.speed * rushSpeedMult * dt;
          a.y = getSidewalkBottom(loc.id, Math.max(0, Math.min(100, a.x)));
          a.dir = a.walkDir === 1 ? 'right' : 'left';

          const activeCount = actors.filter(
            (act) => act.state === 'queuing' || act.state === 'entering'
          ).length;
          if (isSelling && activeCount < 10) {
            const tailSlot = getNextTailSlot(actors);
            const tailX = qX + tailSlot * queueStepX;
            const turnRadius = 18;
            const softCap = Math.min(10, Math.max(1, Math.round(2.4 * interestRef.current)));
            const joinRatePerSec =
              activeCount < softCap
                ? Math.min(1.6, 0.42 * interestRef.current)
                : 0.06 * interestRef.current;
            if (Math.abs(a.x - tailX) <= turnRadius && Math.random() < joinRatePerSec * dt) {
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
            a.state === 'queuing' ? String(19 - Math.min(9, a.queueSlot)) : '10';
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

  const handleSceneTap = (e: MouseEvent<HTMLDivElement>) => {
    if (!isSelling) return;
    const now = performance.now();
    if (now - lastTapAtRef.current < 200) return;
    lastTapAtRef.current = now;

    // Visual tap feedback di posisi klik/tap
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(10, Math.min(90, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100));
    const yPct = Math.max(18, Math.min(82, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100));
    const burstId = tapIdRef.current++;
    setTapBursts((prev) => [...prev.slice(-4), { id: burstId, xPct, yPct }]);
    window.setTimeout(() => {
      setTapBursts((prev) => prev.filter((b) => b.id !== burstId));
    }, 550);

    // Percepat proses seduh di kasir saat layar di-tap (ala Tahu Bulat)
    serveAccRef.current += 0.45;
    onTapRef.current?.();

    // Panggil 1 pejalan kaki terdekat masuk antrean jika slot antrean masih < 10
    const actors = actorsRef.current;
    const activeInQueue = actors.filter(
      (a) => a.state === 'queuing' || a.state === 'entering'
    ).length;
    if (activeInQueue < 10) {
      const tailSlot = getNextTailSlot(actors);
      const tailX = queueBaseX + tailSlot * queueStepX;
      const nearby = actors
        .filter((a) => a.state === 'passby' && a.x >= 0 && a.x <= 100)
        .sort((a, b) => Math.abs(a.x - tailX) - Math.abs(b.x - tailX));
      if (nearby[0]) {
        nearby[0].state = 'entering';
        nearby[0].queueSlot = tailSlot;
        nearby[0].speed = 24;
        nearby[0].hasCup = false;
        normalizeQueueSlots(actors, queueBaseX);
      }
    }
  };

  return (
    <div
      onClick={handleSceneTap}
      title="Tap kedai untuk panggil pembeli & percepat seduhan!"
      className={`relative mx-auto aspect-video w-full cursor-pointer select-none overflow-hidden bg-[#140f0d] ${fullHeight ? 'max-h-full' : 'max-h-[48dvh]'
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
            <span className="pixel-panel bg-[#1a1412]/90 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
              ☕{upgradeLevels.espresso ?? 1}
            </span>
          )}
          {upgrades.includes('promo') && (
            <span className="pixel-panel bg-[#1a1412]/90 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
              📣{upgradeLevels.promo ?? 1}
            </span>
          )}
          {upgrades.includes('cooler') && (
            <span className="pixel-panel bg-[#1a1412]/90 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
              ❄️{upgradeLevels.cooler ?? 1}
            </span>
          )}
          {upgrades.includes('canopy') && (
            <span className="pixel-panel bg-[#1a1412]/90 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
              ⛺{upgradeLevels.canopy ?? 1}
            </span>
          )}
        </div>
      )}

      {/* Tap Visual Feedback */}
      {tapBursts.map((b) => (
        <div
          key={b.id}
          className="animate-pop-bubble pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${b.xPct}%`, top: `${b.yPct}%` }}
        >
          <span className="pixel-box bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
            ⚡ Seduh!
          </span>
        </div>
      ))}

      {/* Day Cycle Progress Bar + Tap Hint (Bottom-Right) */}
      {isSelling && (
        <div className="pointer-events-none absolute bottom-2 right-2 z-20 flex flex-col items-end gap-1">
          <div className="flex items-center gap-1">
            <span className="pixel-box hidden bg-[#1a1412]/85 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300 sm:inline">
              👆 Tap kedai
            </span>
            <div className="pixel-box bg-[#1a1412]/90 px-2 py-0.5 text-[9px] font-bold text-amber-200">
              HARI {Math.round(progress)}%
            </div>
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
