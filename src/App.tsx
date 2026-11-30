import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  Award,
  Coins,
  Crown,
  FastForward,
  LogIn,
  LogOut,
  MapPin,
  Newspaper,
  Play,
  ShoppingBag,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { SaweriaModal } from './components/SaweriaModal';
import { StandScene, type SimEventBubble } from './components/StandScene';
import { UsernameModal } from './components/UsernameModal';
import {
  evaluateRecipeScore,
  getWeatherDemandForMode,
  LOCATIONS,
  rollDailyNews,
  rollWeather,
  UPGRADES,
  type DailyNews,
  type Ingredients,
  type Recipe,
  type ServeMode,
  type WeatherInfo,
} from './data/gameData';
import { supabase, supabaseLemonade } from './lib/supabase';

const LOCAL_SAVE_KEY = 'eskopi-save-v1';

type GamePhase = 'prep' | 'selling' | 'report';
type PrepTab = 'shop' | 'recipe' | 'location';

interface DayReport {
  day: number;
  cupsSold: number;
  customersVisited: number;
  revenue: number;
  rentPaid: number;
  netProfit: number;
  milkSpoiled: number;
  reputationDelta: number;
}

interface SaveState {
  day: number;
  beansBalance: number;
  reputation: number;
  popularity: number;
  locationId: string;
  ingredients: Ingredients;
  recipe: Recipe;
  pricePerCup: number;
  upgrades: string[];
  totalCupsSold: number;
  totalProfit: number;
}

const DEFAULT_SAVE: SaveState = {
  day: 1,
  beansBalance: 150,
  reputation: 20,
  popularity: 15,
  locationId: 'suburb',
  ingredients: { coffee: 12, milk: 12, sugar: 16, cups: 20 },
  recipe: { mode: 'cold', coffee: 2, milk: 2, sugar: 2 },
  pricePerCup: 12,
  upgrades: [],
  totalCupsSold: 0,
  totalProfit: 0,
};

export function App() {
  const [save, setSave] = useState<SaveState>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_SAVE_KEY);
      if (raw) return { ...DEFAULT_SAVE, ...(JSON.parse(raw) as Partial<SaveState>) };
    } catch {
      // ignore
    }
    return DEFAULT_SAVE;
  });

  const [user, setUser] = useState<User | null>(null);
  const [username, setUsername] = useState<string | null>(null);

  const [phase, setPhase] = useState<GamePhase>('prep');
  const [prepTab, setPrepTab] = useState<PrepTab>('shop');
  const [weather, setWeather] = useState<WeatherInfo>(() => rollWeather());
  const [news, setNews] = useState<DailyNews>(() => rollDailyNews());

  // Simulation state
  const [simProgress, setSimProgress] = useState(0);
  const [simFast, setSimFast] = useState(false);
  const [bubbles, setBubbles] = useState<SimEventBubble[]>([]);
  const [dayReport, setDayReport] = useState<DayReport | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Modals
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [usernameModalOpen, setUsernameModalOpen] = useState(false);
  const [saweriaModalOpen, setSaweriaModalOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);

  const simTimerRef = useRef<number | null>(null);

  const activeLocation = useMemo(
    () => LOCATIONS.find((l) => l.id === save.locationId) ?? LOCATIONS[0],
    [save.locationId]
  );

  const serveMode: ServeMode = save.recipe.mode ?? 'cold';

  const recipeEval = useMemo(
    () => evaluateRecipeScore(save.recipe),
    [save.recipe]
  );

  const weatherDemand = useMemo(
    () => getWeatherDemandForMode(weather, serveMode),
    [weather, serveMode]
  );

  const maxCupsPossible = useMemo(() => {
    const byCoffee = Math.floor(save.ingredients.coffee / Math.max(1, save.recipe.coffee));
    const byMilk =
      save.recipe.milk === 0 ? 999 : Math.floor(save.ingredients.milk / save.recipe.milk);
    const bySugar =
      save.recipe.sugar === 0 ? 999 : Math.floor(save.ingredients.sugar / save.recipe.sugar);
    return Math.max(0, Math.min(byCoffee, byMilk, bySugar, save.ingredients.cups));
  }, [save.ingredients, save.recipe]);

  // Persist locally when guest
  useEffect(() => {
    if (user) return;
    try {
      localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(save));
    } catch {
      // ignore
    }
  }, [save, user]);

  // Sync cloud save to `lemonade.saves`
  const persistCloudSave = useCallback(
    async (next: SaveState, loggedUser: User | null) => {
      if (!supabaseLemonade || !loggedUser) return;
      await supabaseLemonade.from('saves').upsert(
        {
          user_id: loggedUser.id,
          day: next.day,
          beans_balance: next.beansBalance,
          reputation: next.reputation,
          popularity: next.popularity,
          location_id: next.locationId,
          ingredients: next.ingredients,
          recipe: next.recipe,
          price_per_cup: next.pricePerCup,
          upgrades: next.upgrades,
          total_cups_sold: next.totalCupsSold,
          total_profit: next.totalProfit,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
    },
    []
  );

  const syncUserData = useCallback(async (loggedUser: User) => {
    if (!supabase || !supabaseLemonade) return;

    // 1. Fetch shared profile in public.profiles
    const { data: existingProfile } = await supabase
      .from('profiles')
      .select('username')
      .eq('id', loggedUser.id)
      .maybeSingle();

    if (!existingProfile) {
      await supabase.from('profiles').insert({
        id: loggedUser.id,
        email: loggedUser.email ?? null,
        avatar_url:
          (loggedUser.user_metadata?.avatar_url as string | undefined) ||
          (loggedUser.user_metadata?.picture as string | undefined) ||
          null,
      });
    }

    const currentUsername = (existingProfile?.username as string | null) ?? null;
    setUsername(currentUsername);
    if (!currentUsername) {
      setUsernameModalOpen(true);
    } else {
      setUsernameModalOpen(false);
    }

    // 2. Fetch or create lemonade.saves
    const { data: cloudSave } = await supabaseLemonade
      .from('saves')
      .select('*')
      .eq('user_id', loggedUser.id)
      .maybeSingle();

    if (cloudSave) {
      setSave({
        day: Number(cloudSave.day ?? 1),
        beansBalance: Number(cloudSave.beans_balance ?? 150),
        reputation: Number(cloudSave.reputation ?? 20),
        popularity: Number(cloudSave.popularity ?? 15),
        locationId: String(cloudSave.location_id ?? 'suburb'),
        ingredients: (cloudSave.ingredients as Ingredients) ?? DEFAULT_SAVE.ingredients,
        recipe: (cloudSave.recipe as Recipe) ?? DEFAULT_SAVE.recipe,
        pricePerCup: Number(cloudSave.price_per_cup ?? 12),
        upgrades: (cloudSave.upgrades as string[]) ?? [],
        totalCupsSold: Number(cloudSave.total_cups_sold ?? 0),
        totalProfit: Number(cloudSave.total_profit ?? 0),
      });
    } else {
      await supabaseLemonade.from('saves').insert({ user_id: loggedUser.id });
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      const current = data.session?.user ?? null;
      setUser(current);
      if (current) syncUserData(current);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user ?? null;
      setUser(next);
      if (next) {
        setAuthModalOpen(false);
        syncUserData(next);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [syncUserData]);

  useEffect(() => {
    if (!statusMsg) return;
    const t = setTimeout(() => setStatusMsg(null), 2600);
    return () => clearTimeout(t);
  }, [statusMsg]);

  const handleSaveUsername = async (newUsername: string): Promise<string | null> => {
    if (!supabase || !user) return 'Belum login';
    const cleaned = newUsername.toLowerCase().replace(/[^a-z0-9]/g, '');
    const { data, error } = await supabase.rpc('set_username', { new_username: cleaned });
    if (error) return error.message;
    setUsername((data as string) || cleaned);
    setUsernameModalOpen(false);
    setStatusMsg(`Username "@${cleaned}" tersimpan!`);
    return null;
  };

  const buyIngredient = (key: keyof Ingredients, amount: number, cost: number) => {
    if (save.beansBalance < cost) {
      setStatusMsg('BEANS tidak cukup!');
      if (user) setSaweriaModalOpen(true);
      return;
    }
    const next: SaveState = {
      ...save,
      beansBalance: save.beansBalance - cost,
      ingredients: {
        ...save.ingredients,
        [key]: save.ingredients[key] + amount,
      },
    };
    setSave(next);
    persistCloudSave(next, user);
  };

  const buyUpgrade = (id: string, cost: number) => {
    if (save.upgrades.includes(id)) return;
    if (save.beansBalance < cost) {
      setStatusMsg('BEANS tidak cukup untuk upgrade!');
      if (user) setSaweriaModalOpen(true);
      return;
    }
    const next: SaveState = {
      ...save,
      beansBalance: save.beansBalance - cost,
      upgrades: [...save.upgrades, id],
    };
    setSave(next);
    persistCloudSave(next, user);
    setStatusMsg('Upgrade berhasil dipasang!');
  };

  const startDaySimulation = () => {
    if (save.beansBalance < activeLocation.rent) {
      setStatusMsg(`BEANS tidak cukup untuk sewa ${activeLocation.name} (${activeLocation.rent} BEANS)!`);
      return;
    }
    if (maxCupsPossible <= 0) {
      setStatusMsg('Stok bahan tidak cukup untuk membuat 1 gelas pun! Belanja dulu.');
      setPrepTab('shop');
      return;
    }

    const rentPaid = activeLocation.rent;
    let workingBalance = save.beansBalance - rentPaid;
    const workingIng = { ...save.ingredients };

    const modeDemand = getWeatherDemandForMode(weather, serveMode);
    const weatherFactor =
      weather.id === 'rainy' && activeLocation.rainResistant
        ? Math.max(modeDemand, 0.95)
        : modeDemand;
    const newsBoost =
      news.targetLocationId === activeLocation.id && news.trafficBoost ? news.trafficBoost : 1;
    const promoBoost = save.upgrades.includes('promo') ? 1.25 : 1;
    const popFactor = 0.75 + save.popularity / 120;

    const totalCustomers = Math.max(
      10,
      Math.round(activeLocation.baseCustomers * weatherFactor * newsBoost * promoBoost * popFactor)
    );

    const hasEspresso = save.upgrades.includes('espresso');
    const hasCanopy = save.upgrades.includes('canopy');
    const hasCooler = save.upgrades.includes('cooler');

    setPhase('selling');
    setSimProgress(0);
    setBubbles([]);

    let step = 0;
    let cupsSold = 0;
    let revenue = 0;
    let satisfied = 0;
    let unhappy = 0;
    let bubbleId = 1;

    const finishDay = () => {
      if (simTimerRef.current) {
        window.clearInterval(simTimerRef.current);
        simTimerRef.current = null;
      }

      // Fresh milk spoils overnight (50% saved with Kulkas Susu / cooler)
      const milkLeft = workingIng.milk;
      const milkKept = hasCooler ? Math.floor(milkLeft * 0.5) : 0;
      const milkSpoiled = milkLeft - milkKept;
      workingIng.milk = milkKept;

      const netProfit = revenue - rentPaid;
      const repDelta = Math.round((satisfied * 0.6 - unhappy * 0.5) * 10) / 10;
      const nextRep = Math.max(0, Math.min(100, Math.round((save.reputation + repDelta) * 10) / 10));
      const nextPop = Math.max(
        5,
        Math.min(100, Math.round((save.popularity + (cupsSold > 10 ? 2 : -1)) * 10) / 10)
      );

      const nextSave: SaveState = {
        ...save,
        day: save.day + 1,
        beansBalance: workingBalance,
        reputation: nextRep,
        popularity: nextPop,
        ingredients: workingIng,
        totalCupsSold: save.totalCupsSold + cupsSold,
        totalProfit: save.totalProfit + netProfit,
      };

      setSave(nextSave);
      persistCloudSave(nextSave, user);
      setDayReport({
        day: save.day,
        cupsSold,
        customersVisited: totalCustomers,
        revenue,
        rentPaid,
        netProfit,
        milkSpoiled,
        reputationDelta: repDelta,
      });
      setPhase('report');
    };

    const tickMs = simFast ? 45 : 135;
    simTimerRef.current = window.setInterval(() => {
      step += 1;
      const pct = Math.min(100, (step / totalCustomers) * 100);
      setSimProgress(pct);

      // Check stock for 1 cup
      const canMake =
        workingIng.coffee >= save.recipe.coffee &&
        workingIng.milk >= save.recipe.milk &&
        workingIng.sugar >= save.recipe.sugar &&
        workingIng.cups >= 1;

      if (!canMake) {
        unhappy += 1;
        if (step % 3 === 0) {
          setBubbles((b) => [...b.slice(-2), { id: bubbleId++, text: '☕ Stok Habis!', positive: false }]);
        }
      } else {
        const maxWillingPrice =
          activeLocation.idealPrice *
          (hasCanopy ? 1.15 : 1) *
          (0.85 + save.reputation / 250);
        const priceOk = save.pricePerCup <= maxWillingPrice * (0.9 + Math.random() * 0.35);

        // Queue skip risk reduced by Mesin Espresso
        const queueSkip = !hasEspresso && Math.random() < 0.12;

        if (queueSkip) {
          unhappy += 1;
          if (step % 4 === 0) {
            setBubbles((b) => [...b.slice(-2), { id: bubbleId++, text: '⏱️ Antrean Lama!', positive: false }]);
          }
        } else if (!priceOk) {
          unhappy += 1;
          if (step % 3 === 0) {
            setBubbles((b) => [...b.slice(-2), { id: bubbleId++, text: '💸 Kemahalan!', positive: false }]);
          }
        } else {
          // Purchase!
          workingIng.coffee -= save.recipe.coffee;
          workingIng.milk -= save.recipe.milk;
          workingIng.sugar -= save.recipe.sugar;
          workingIng.cups -= 1;

          workingBalance += save.pricePerCup;
          revenue += save.pricePerCup;
          cupsSold += 1;

          const goodTaste = recipeEval.score >= 0.78 && Math.random() < recipeEval.score;
          if (goodTaste) {
            satisfied += 1;
            if (step % 2 === 0) {
              setBubbles((b) => [
                ...b.slice(-2),
                { id: bubbleId++, text: `😋 +${save.pricePerCup} BEANS`, positive: true },
              ]);
            }
          } else {
            if (step % 3 === 0) {
              setBubbles((b) => [
                ...b.slice(-2),
                {
                  id: bubbleId++,
                  text: `${serveMode === 'hot' ? '☕' : '🧊'} +${save.pricePerCup} BEANS`,
                  positive: true,
                },
              ]);
            }
          }
        }
      }

      // Live balance preview
      setSave((curr) => ({ ...curr, beansBalance: workingBalance, ingredients: { ...workingIng } }));

      if (step >= totalCustomers) {
        finishDay();
      }
    }, tickMs);
  };

  useEffect(() => {
    return () => {
      if (simTimerRef.current) window.clearInterval(simTimerRef.current);
    };
  }, []);

  const handleNextDay = () => {
    setDayReport(null);
    setWeather(rollWeather());
    setNews(rollDailyNews());
    setPhase('prep');
  };

  const handleLogout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null);
    setUsername(null);
    setStatusMsg('Keluar berhasil (mode tamu).');
  };

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-slate-950 text-white">
      {/* Top Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-slate-950 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="font-display bg-gradient-to-r from-amber-200 to-amber-500 bg-clip-text text-lg font-bold text-transparent">
            🧊 ES KOPI
          </span>
          <span className="rounded-lg bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-sky-200">
            Hari {save.day} • {weather.emoji} {weather.tempC}°C
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-300">
            <Coins className="h-3.5 w-3.5" />
            <span>{save.beansBalance.toLocaleString()} BEANS</span>
            {user && (
              <button
                onClick={() => setSaweriaModalOpen(true)}
                className="ml-1 rounded-md bg-amber-400/25 px-1.5 py-0.5 text-[10px] text-amber-100 hover:bg-amber-400/40"
              >
                +
              </button>
            )}
          </div>

          <button
            onClick={() => setLeaderboardOpen(true)}
            className="rounded-xl border border-white/15 bg-white/5 p-1.5 text-amber-300 hover:bg-white/10"
            title="Leaderboard"
          >
            <Crown className="h-4 w-4" />
          </button>

          {user ? (
            <button
              onClick={handleLogout}
              className="flex items-center gap-1 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-200"
              title="Keluar"
            >
              <span>@{username || '...'}</span>
              <LogOut className="h-3 w-3" />
            </button>
          ) : (
            <button
              onClick={() => setAuthModalOpen(true)}
              className="flex items-center gap-1 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Login</span>
            </button>
          )}
        </div>
      </header>

      {/* Visual Stand Scene */}
      <div className="relative shrink-0 border-b border-white/10">
        <StandScene
          weatherId={weather.id}
          locationId={save.locationId}
          serveMode={serveMode}
          upgrades={save.upgrades}
          isSelling={phase === 'selling'}
          progress={simProgress}
          bubbles={bubbles}
          cupsLeftEstimate={maxCupsPossible}
        />

        {statusMsg && (
          <div className="pointer-events-none absolute inset-x-0 top-2 flex justify-center px-3">
            <span className="rounded-full bg-slate-950/90 px-3.5 py-1 text-xs font-semibold text-amber-200 shadow">
              {statusMsg}
            </span>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <main className="flex flex-1 flex-col overflow-hidden bg-slate-900/60">
        {phase === 'prep' && (
          <>
            {/* News & Quick Stats */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/60 px-3 py-2 text-[11px]">
              <div className="flex items-center gap-1.5 text-amber-200">
                <Newspaper className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>
                  <strong>{news.title}</strong> — {news.effectText}
                </span>
              </div>
              <div className="flex items-center gap-3 text-slate-300">
                <span>⭐ Rep: {save.reputation}%</span>
                <span>🥤 Siap Jual: <strong>{maxCupsPossible}</strong> gelas</span>
              </div>
            </div>

            {/* Tabs */}
            <div className="grid shrink-0 grid-cols-3 border-b border-white/10 bg-slate-950/40 text-xs font-semibold">
              <button
                onClick={() => setPrepTab('shop')}
                className={`flex items-center justify-center gap-1.5 py-2.5 ${
                  prepTab === 'shop' ? 'border-b-2 border-amber-400 text-amber-300' : 'text-slate-400'
                }`}
              >
                <ShoppingBag className="h-3.5 w-3.5" /> Belanja
              </button>
              <button
                onClick={() => setPrepTab('recipe')}
                className={`flex items-center justify-center gap-1.5 py-2.5 ${
                  prepTab === 'recipe' ? 'border-b-2 border-amber-400 text-amber-300' : 'text-slate-400'
                }`}
              >
                <Sliders className="h-3.5 w-3.5" /> Resep & Harga
              </button>
              <button
                onClick={() => setPrepTab('location')}
                className={`flex items-center justify-center gap-1.5 py-2.5 ${
                  prepTab === 'location'
                    ? 'border-b-2 border-amber-400 text-amber-300'
                    : 'text-slate-400'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" /> Lokasi & Upgrade
              </button>
            </div>

            {/* Tab Body */}
            <div className="flex-1 overflow-y-auto p-3">
              {prepTab === 'shop' && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {[
                    {
                      key: 'coffee' as const,
                      label: '☕ Biji Kopi',
                      stock: save.ingredients.coffee,
                      unitAmt: 5,
                      unitCost: 12,
                      bulkAmt: 20,
                      bulkCost: 42,
                    },
                    {
                      key: 'milk' as const,
                      label: '🥛 Susu Segar (basi malam hari)',
                      stock: save.ingredients.milk,
                      unitAmt: 5,
                      unitCost: 6,
                      bulkAmt: 20,
                      bulkCost: 20,
                    },
                    {
                      key: 'sugar' as const,
                      label: '🍯 Gula Aren',
                      stock: save.ingredients.sugar,
                      unitAmt: 8,
                      unitCost: 5,
                      bulkAmt: 32,
                      bulkCost: 16,
                    },
                    {
                      key: 'cups' as const,
                      label: '🥤 Gelas Cup',
                      stock: save.ingredients.cups,
                      unitAmt: 10,
                      unitCost: 8,
                      bulkAmt: 40,
                      bulkCost: 28,
                    },
                  ].map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 p-3"
                    >
                      <div>
                        <p className="text-xs font-bold text-white">{item.label}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Stok: <strong className="text-amber-300">{item.stock}</strong>
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => buyIngredient(item.key, item.unitAmt, item.unitCost)}
                          className="rounded-xl bg-amber-400/20 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-400/35 active:scale-95"
                        >
                          +{item.unitAmt} ({item.unitCost}B)
                        </button>
                        <button
                          onClick={() => buyIngredient(item.key, item.bulkAmt, item.bulkCost)}
                          className="rounded-xl bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/35 active:scale-95"
                        >
                          +{item.bulkAmt} ({item.bulkCost}B)
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {prepTab === 'recipe' && (
                <div className="mx-auto max-w-md space-y-3">
                  {/* Hot vs Cold Mode Selector */}
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="font-bold text-white">Sajian Menu Hari Ini</span>
                      <span
                        className={`font-semibold ${
                          weatherDemand >= 1.15
                            ? 'text-emerald-300'
                            : weatherDemand < 0.8
                              ? 'text-rose-300'
                              : 'text-amber-300'
                        }`}
                      >
                        Minat ({weather.label}): {Math.round(weatherDemand * 100)}%
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() =>
                          setSave((s) => ({ ...s, recipe: { ...s.recipe, mode: 'cold' } }))
                        }
                        className={`rounded-xl border px-3 py-2 text-left transition ${
                          serveMode === 'cold'
                            ? 'border-cyan-400 bg-cyan-500/20 text-white'
                            : 'border-white/10 bg-slate-900/60 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <p className="text-xs font-bold">🧊 Es Kopi (Cold)</p>
                        <p className="mt-0.5 text-[10px] text-slate-300">
                          Laris saat Cerah & Panas Terik
                        </p>
                      </button>
                      <button
                        onClick={() =>
                          setSave((s) => ({ ...s, recipe: { ...s.recipe, mode: 'hot' } }))
                        }
                        className={`rounded-xl border px-3 py-2 text-left transition ${
                          serveMode === 'hot'
                            ? 'border-amber-400 bg-amber-500/20 text-white'
                            : 'border-white/10 bg-slate-900/60 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <p className="text-xs font-bold">☕ Kopi Panas (Hot)</p>
                        <p className="mt-0.5 text-[10px] text-slate-300">
                          Laris saat Hujan & Berawan
                        </p>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs">
                    <span className="text-slate-300">
                      Kualitas Racikan ({serveMode === 'hot' ? 'Kopi Panas' : 'Es Kopi'}):
                    </span>
                    <span className="font-bold text-amber-300">{recipeEval.label}</span>
                  </div>

                  {[
                    { key: 'coffee' as const, label: '☕ Biji Kopi / Gelas', min: 1, max: 5 },
                    { key: 'milk' as const, label: '🥛 Susu Segar / Gelas', min: 0, max: 5 },
                    { key: 'sugar' as const, label: '🍯 Gula Aren / Gelas', min: 0, max: 5 },
                  ].map((r) => (
                    <div
                      key={r.key}
                      className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-2.5"
                    >
                      <span className="text-xs font-semibold text-white">{r.label}</span>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() =>
                            setSave((s) => ({
                              ...s,
                              recipe: { ...s.recipe, [r.key]: Math.max(r.min, s.recipe[r.key] - 1) },
                            }))
                          }
                          className="h-8 w-8 rounded-lg bg-white/10 font-bold text-white"
                        >
                          -
                        </button>
                        <span className="w-5 text-center text-sm font-bold text-amber-300">
                          {save.recipe[r.key]}
                        </span>
                        <button
                          onClick={() =>
                            setSave((s) => ({
                              ...s,
                              recipe: { ...s.recipe, [r.key]: Math.min(r.max, s.recipe[r.key] + 1) },
                            }))
                          }
                          className="h-8 w-8 rounded-lg bg-white/10 font-bold text-white"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}

                  <div className="flex items-center justify-between rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3">
                    <div>
                      <p className="text-xs font-bold text-white">💰 Harga Jual / Gelas</p>
                      <p className="text-[10px] text-slate-300">
                        Saran {activeLocation.name}: ~{activeLocation.idealPrice} BEANS
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() =>
                          setSave((s) => ({ ...s, pricePerCup: Math.max(2, s.pricePerCup - 1) }))
                        }
                        className="h-8 w-8 rounded-lg bg-white/10 font-bold text-white"
                      >
                        -
                      </button>
                      <span className="w-10 text-center text-sm font-bold text-amber-300">
                        {save.pricePerCup}B
                      </span>
                      <button
                        onClick={() =>
                          setSave((s) => ({ ...s, pricePerCup: Math.min(45, s.pricePerCup + 1) }))
                        }
                        className="h-8 w-8 rounded-lg bg-white/10 font-bold text-white"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {prepTab === 'location' && (
                <div className="space-y-4">
                  <div>
                    <p className="mb-2 text-xs font-bold text-slate-300">Pilih Lokasi Berjualan:</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {LOCATIONS.map((loc) => {
                        const selected = save.locationId === loc.id;
                        return (
                          <button
                            key={loc.id}
                            onClick={() => setSave((s) => ({ ...s, locationId: loc.id }))}
                            className={`flex items-center justify-between rounded-2xl border p-3 text-left transition ${
                              selected
                                ? 'border-amber-400 bg-amber-500/15'
                                : 'border-white/10 bg-white/5 hover:bg-white/10'
                            }`}
                          >
                            <div>
                              <p className="text-xs font-bold text-white">
                                {loc.emoji} {loc.name}
                              </p>
                              <p className="mt-0.5 text-[10px] text-slate-400">{loc.description}</p>
                            </div>
                            <span className="rounded-lg bg-slate-950/70 px-2 py-1 text-[11px] font-bold text-amber-300">
                              {loc.rent === 0 ? 'Gratis' : `${loc.rent}B`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 flex items-center gap-1 text-xs font-bold text-slate-300">
                      <Sparkles className="h-3.5 w-3.5 text-amber-300" /> Upgrade Permanen:
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {UPGRADES.map((upg) => {
                        const owned = save.upgrades.includes(upg.id);
                        return (
                          <div
                            key={upg.id}
                            className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 p-3"
                          >
                            <div className="pr-2">
                              <p className="text-xs font-bold text-white">
                                {upg.emoji} {upg.name}
                              </p>
                              <p className="mt-0.5 text-[10px] text-slate-400">{upg.description}</p>
                            </div>
                            <button
                              onClick={() => buyUpgrade(upg.id, upg.cost)}
                              disabled={owned}
                              className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-bold ${
                                owned
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-amber-400 text-slate-950 hover:brightness-110'
                              }`}
                            >
                              {owned ? 'Dimiliki' : `${upg.cost}B`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Start Day CTA */}
            <div className="shrink-0 border-t border-white/10 bg-slate-950 p-3">
              <button
                onClick={startDaySimulation}
                className="font-display flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-500 py-3 text-base font-bold text-slate-950 shadow-lg transition hover:brightness-110 active:scale-95"
              >
                <Play className="h-4 w-4 fill-current" />
                BUKA KEDAI — HARI KE-{save.day}
                {activeLocation.rent > 0 ? ` (Sewa ${activeLocation.rent} BEANS)` : ''}
              </button>
            </div>
          </>
        )}

        {phase === 'selling' && (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
            <p className="font-display text-xl font-bold text-amber-300">
              Sedang Menyeduh {serveMode === 'hot' ? '☕ Kopi Panas' : '🧊 Es Kopi'} di{' '}
              {activeLocation.emoji} {activeLocation.name}...
            </p>
            <p className="text-xs text-slate-400">
              Harga: {save.pricePerCup} BEANS/gelas • Racikan: {recipeEval.label}
            </p>
            <button
              onClick={() => setSimFast((f) => !f)}
              className={`flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold ${
                simFast
                  ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                  : 'border-white/15 bg-white/10 text-white'
              }`}
            >
              <FastForward className="h-4 w-4" />
              {simFast ? 'Kecepatan 3x Aktif' : 'Percepat (3x)'}
            </button>
          </div>
        )}

        {phase === 'report' && dayReport && (
          <div className="flex flex-1 flex-col justify-between overflow-y-auto p-4">
            <div className="mx-auto w-full max-w-md rounded-3xl border border-amber-400/30 bg-slate-950 p-5 shadow-xl">
              <div className="flex items-center gap-2 text-amber-300">
                <Award className="h-5 w-5" />
                <h2 className="font-display text-xl font-bold text-white">
                  Laporan Hari Ke-{dayReport.day}
                </h2>
              </div>

              <div className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span>Pelanggan Lewat / Terjual</span>
                  <strong className="text-white">
                    {dayReport.cupsSold} / {dayReport.customersVisited} gelas
                  </strong>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Pendapatan Kotor</span>
                  <strong className="text-emerald-300">+{dayReport.revenue} BEANS</strong>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Biaya Sewa Lokasi</span>
                  <strong className="text-rose-300">-{dayReport.rentPaid} BEANS</strong>
                </div>
                <div className="flex justify-between border-t border-white/10 pt-2 text-sm">
                  <span className="font-bold text-white">Laba Bersih</span>
                  <strong
                    className={dayReport.netProfit >= 0 ? 'text-emerald-300' : 'text-rose-400'}
                  >
                    {dayReport.netProfit >= 0 ? '+' : ''}
                    {dayReport.netProfit} BEANS
                  </strong>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Susu Segar Basi</span>
                  <span>{dayReport.milkSpoiled} susu</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Perubahan Reputasi</span>
                  <span>
                    {dayReport.reputationDelta >= 0 ? '+' : ''}
                    {dayReport.reputationDelta}%
                  </span>
                </div>
              </div>

              <button
                onClick={handleNextDay}
                className="font-display mt-5 w-full rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-500 py-3 text-sm font-bold text-slate-950 shadow-lg transition hover:brightness-110 active:scale-95"
              >
                Lanjut ke Hari Ke-{save.day}
              </button>
            </div>
          </div>
        )}
      </main>

      <AuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
      <UsernameModal open={usernameModalOpen} onSave={handleSaveUsername} />
      <SaweriaModal
        open={saweriaModalOpen}
        username={username}
        onClose={() => setSaweriaModalOpen(false)}
      />
      <LeaderboardModal
        open={leaderboardOpen}
        currentUsername={username}
        onClose={() => setLeaderboardOpen(false)}
      />
    </div>
  );
}

export default App;
