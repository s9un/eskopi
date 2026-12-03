import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  ChevronLeft,
  ChevronRight,
  CloudSun,
  Coins,
  Crown,
  Flame,
  Gem,
  LogIn,
  LogOut,
  MapPin,
  Newspaper,
  RotateCcw,
  ShoppingBag,
  Sliders,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { SaweriaModal } from './components/SaweriaModal';
import { StandScene, type SimEventBubble } from './components/StandScene';
import { UsernameModal } from './components/UsernameModal';
import {
  BRANCHES,
  CAREER_TIERS,
  evaluateRecipeScore,
  getBranchCost,
  getTotalBranchIncomePerMin,
  getWeatherDemandForMode,
  LOCATIONS,
  MAX_BRANCH_LEVEL,
  rollDailyNews,
  rollWeather,
  UPGRADES,
  WEATHERS,
  type CareerTier,
  type DailyNews,
  type Ingredients,
  type Recipe,
  type ServeMode,
  type WeatherId,
  type WeatherInfo,
} from './data/gameData';
import { supabase, supabaseEskopi } from './lib/supabase';

const LOCAL_SAVE_KEY = 'eskopi-save-v1';
const DAY_DURATION_SEC = 120;
const RUSH_DURATION_SEC = 30;
const RUSH_COOLDOWN_SEC = 60;
const BEANS_TO_BCOIN_RATE = 10; // Rp 1.000 = 100 BEANS = 1.000 BCoin
const INCOME_BOOST_DURATION_SEC = 300; // 5 menit
const INCOME_BOOST_COST_BEANS = 25;
const INSTANT_RUSH_COST_BEANS = 10;
const CHANGE_WEATHER_COST_BEANS = 15;

type PrepTab = 'shop' | 'recipe' | 'location' | 'upgrades' | 'beans';
type ExpansionSubTab = 'upgrade' | 'branch' | 'career';

interface OfflineReport {
  seconds: number;
  bcoinEarned: number;
}

interface SaveState {
  day: number;
  beansBalance: number;
  bcoinBalance: number;
  reputation: number;
  popularity: number;
  locationId: string;
  ingredients: Ingredients;
  recipe: Recipe;
  pricePerCup: number;
  upgrades: string[];
  branches: Record<string, number>;
  claimedTiers: number[];
  prestigeLevel: number;
  autoRestock: boolean;
  autoServeMode: boolean;
  lastActiveAt: string;
  totalCupsSold: number;
  totalProfit: number;
}

const DEFAULT_SAVE: SaveState = {
  day: 1,
  beansBalance: 0,
  bcoinBalance: 150,
  reputation: 20,
  popularity: 15,
  locationId: 'smallstore',
  ingredients: { coffee: 12, milk: 12, sugar: 16, cups: 20 },
  recipe: { mode: 'cold', coffee: 2, milk: 2, sugar: 2 },
  pricePerCup: 9,
  upgrades: [],
  branches: {},
  claimedTiers: [],
  prestigeLevel: 0,
  autoRestock: true,
  autoServeMode: true,
  lastActiveAt: new Date().toISOString(),
  totalCupsSold: 0,
  totalProfit: 0,
};

function sanitizeLocationId(id: string | undefined): string {
  if (id && LOCATIONS.some((l) => l.id === id)) return id;
  if (id === 'roadside' || id === 'suburb') return 'smallstore';
  if (id === 'campus') return 'residential';
  if (id === 'station') return 'bigstore';
  return 'smallstore';
}

function sanitizeIngredients(raw: Partial<Ingredients> | null | undefined): Ingredients {
  return {
    coffee: Number(raw?.coffee ?? DEFAULT_SAVE.ingredients.coffee),
    milk: Number(raw?.milk ?? DEFAULT_SAVE.ingredients.milk),
    sugar: Number(raw?.sugar ?? DEFAULT_SAVE.ingredients.sugar),
    cups: Number(raw?.cups ?? DEFAULT_SAVE.ingredients.cups),
  };
}

function sanitizeRecipe(raw: Partial<Recipe> | null | undefined): Recipe {
  return {
    mode: raw?.mode === 'hot' ? 'hot' : 'cold',
    coffee: Math.max(1, Number(raw?.coffee ?? DEFAULT_SAVE.recipe.coffee)),
    milk: Math.max(0, Number(raw?.milk ?? DEFAULT_SAVE.recipe.milk)),
    sugar: Math.max(0, Number(raw?.sugar ?? DEFAULT_SAVE.recipe.sugar)),
  };
}

const SHOP_ITEMS = [
  { key: 'coffee' as const, label: '☕ Biji Kopi', unitAmt: 5, unitCost: 12, bulkAmt: 20, bulkCost: 42 },
  { key: 'milk' as const, label: '🥛 Susu Segar', unitAmt: 5, unitCost: 6, bulkAmt: 20, bulkCost: 20 },
  { key: 'sugar' as const, label: '🍯 Gula Aren', unitAmt: 8, unitCost: 5, bulkAmt: 32, bulkCost: 16 },
  { key: 'cups' as const, label: '🥤 Gelas Cup', unitAmt: 10, unitCost: 8, bulkAmt: 40, bulkCost: 28 },
];

export function App() {
  const [save, setSave] = useState<SaveState>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SaveState>;
        return {
          ...DEFAULT_SAVE,
          ...parsed,
          locationId: sanitizeLocationId(parsed.locationId),
          ingredients: sanitizeIngredients(parsed.ingredients),
          recipe: sanitizeRecipe(parsed.recipe),
        };
      }
    } catch {
      // ignore
    }
    return DEFAULT_SAVE;
  });

  const [user, setUser] = useState<User | null>(null);
  const [username, setUsername] = useState<string | null>(null);

  const [prepTab, setPrepTab] = useState<PrepTab>('shop');
  const [expSubTab, setExpSubTab] = useState<ExpansionSubTab>('upgrade');
  const [showVictoryModal, setShowVictoryModal] = useState(false);
  const [offlineReport, setOfflineReport] = useState<OfflineReport | null>(null);

  const [weather, setWeather] = useState<WeatherInfo>(() => rollWeather());
  const [news, setNews] = useState<DailyNews>(() => rollDailyNews());
  const [daySec, setDaySec] = useState(0);
  const [bubbles, setBubbles] = useState<SimEventBubble[]>([]);

  // Active Rush Hour & BEANS Boosters
  const [rushSecLeft, setRushSecLeft] = useState(0);
  const [rushCooldown, setRushCooldown] = useState(0);
  const [incomeBoostSecLeft, setIncomeBoostSecLeft] = useState(0);

  // Modals
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [usernameModalOpen, setUsernameModalOpen] = useState(false);
  const [saweriaModalOpen, setSaweriaModalOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Refs for stable idle loop
  const saveRef = useRef(save);
  const weatherRef = useRef(weather);
  const newsRef = useRef(news);
  const rushRef = useRef(rushSecLeft);
  const incomeBoostRef = useRef(incomeBoostSecLeft);
  const userRef = useRef(user);

  useEffect(() => {
    saveRef.current = save;
    weatherRef.current = weather;
    newsRef.current = news;
    rushRef.current = rushSecLeft;
    incomeBoostRef.current = incomeBoostSecLeft;
    userRef.current = user;
  }, [save, weather, news, rushSecLeft, incomeBoostSecLeft, user]);

  const branchFracRef = useRef(0);
  const bubbleIdRef = useRef(1);
  const offlineCheckedRef = useRef(false);

  useEffect(() => {
    if (!statusMsg) return;
    const t = window.setTimeout(() => setStatusMsg(null), 3200);
    return () => window.clearTimeout(t);
  }, [statusMsg]);

  const activeLocation = useMemo(
    () => LOCATIONS.find((l) => l.id === save.locationId) ?? LOCATIONS[0],
    [save.locationId]
  );

  const serveMode: ServeMode = save.recipe.mode ?? 'cold';
  const recipeEval = useMemo(() => evaluateRecipeScore(save.recipe), [save.recipe]);
  const weatherDemand = useMemo(
    () => getWeatherDemandForMode(weather, serveMode),
    [weather, serveMode]
  );

  const hasCoolerDiscount = save.upgrades.includes('cooler');
  const prestigeMultiplier = 1 + save.prestigeLevel * 0.5;
  const branchIncomePerMin = useMemo(
    () => Math.round(getTotalBranchIncomePerMin(save.branches) * prestigeMultiplier),
    [save.branches, prestigeMultiplier]
  );
  const ownedBranchCount = useMemo(
    () => Object.values(save.branches).filter((lvl) => lvl > 0).length,
    [save.branches]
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

  // Sync cloud save to `eskopi.saves`
  const persistCloudSave = useCallback(
    async (next: SaveState, loggedUser: User | null) => {
      if (!supabaseEskopi || !loggedUser) return;
      await supabaseEskopi.from('saves').upsert(
        {
          user_id: loggedUser.id,
          day: next.day,
          beans_balance: next.beansBalance,
          bcoin_balance: next.bcoinBalance,
          reputation: next.reputation,
          popularity: next.popularity,
          location_id: next.locationId,
          ingredients: next.ingredients,
          recipe: next.recipe,
          price_per_cup: next.pricePerCup,
          upgrades: next.upgrades,
          branches: next.branches,
          claimed_tiers: next.claimedTiers,
          prestige_level: next.prestigeLevel,
          last_active_at: next.lastActiveAt,
          total_cups_sold: next.totalCupsSold,
          total_profit: next.totalProfit,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
    },
    []
  );

  const applyOfflineProgress = useCallback((loaded: SaveState): SaveState => {
    const lastMs = Date.parse(loaded.lastActiveAt || '');
    if (!Number.isFinite(lastMs)) return { ...loaded, lastActiveAt: new Date().toISOString() };

    const rawElapsed = Math.floor((Date.now() - lastMs) / 1000);
    const maxOffline = loaded.upgrades.includes('canopy') ? 12 * 3600 : 8 * 3600;
    const elapsed = Math.min(maxOffline, Math.max(0, rawElapsed));

    if (elapsed < 60) {
      return { ...loaded, lastActiveAt: new Date().toISOString() };
    }

    const loc = LOCATIONS.find((l) => l.id === loaded.locationId) ?? LOCATIONS[0];
    const mult = 1 + (loaded.prestigeLevel ?? 0) * 0.5;
    const branchPerMin = getTotalBranchIncomePerMin(loaded.branches ?? {}) * mult;
    const shopPerMin = Math.max(8, Math.round(loc.baseCustomers * 0.35 * loaded.pricePerCup * mult));
    const bcoinEarned = Math.floor(((branchPerMin + shopPerMin) / 60) * elapsed * 0.6);

    if (bcoinEarned > 0) {
      setOfflineReport({ seconds: elapsed, bcoinEarned });
    }

    return {
      ...loaded,
      bcoinBalance: loaded.bcoinBalance + bcoinEarned,
      totalProfit: loaded.totalProfit + bcoinEarned,
      lastActiveAt: new Date().toISOString(),
    };
  }, []);

  // Guest offline check once on mount
  useEffect(() => {
    if (offlineCheckedRef.current) return;
    offlineCheckedRef.current = true;
    setSave((prev) => applyOfflineProgress(prev));
  }, [applyOfflineProgress]);

  const syncUserData = useCallback(
    async (loggedUser: User) => {
      if (!supabase || !supabaseEskopi) return;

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
      setUsernameModalOpen(!currentUsername);

      const { data: cloudSave } = await supabaseEskopi
        .from('saves')
        .select('*')
        .eq('user_id', loggedUser.id)
        .maybeSingle();

      if (cloudSave) {
        const loaded: SaveState = {
          day: Number(cloudSave.day ?? 1),
          beansBalance: Number(cloudSave.beans_balance ?? 0),
          bcoinBalance: Number(cloudSave.bcoin_balance ?? 150),
          reputation: Number(cloudSave.reputation ?? 20),
          popularity: Number(cloudSave.popularity ?? 15),
          locationId: sanitizeLocationId(String(cloudSave.location_id ?? 'roadside')),
          ingredients: sanitizeIngredients(cloudSave.ingredients as Partial<Ingredients>),
          recipe: sanitizeRecipe(cloudSave.recipe as Partial<Recipe>),
          pricePerCup: Number(cloudSave.price_per_cup ?? 9),
          upgrades: (cloudSave.upgrades as string[]) ?? [],
          branches: (cloudSave.branches as Record<string, number>) ?? {},
          claimedTiers: (cloudSave.claimed_tiers as number[]) ?? [],
          prestigeLevel: Number(cloudSave.prestige_level ?? 0),
          autoRestock: true,
          autoServeMode: true,
          lastActiveAt: String(cloudSave.last_active_at ?? cloudSave.updated_at ?? new Date().toISOString()),
          totalCupsSold: Number(cloudSave.total_cups_sold ?? 0),
          totalProfit: Number(cloudSave.total_profit ?? 0),
        };
        const withOffline = applyOfflineProgress(loaded);
        setSave(withOffline);
        persistCloudSave(withOffline, loggedUser);
      } else {
        await supabaseEskopi.from('saves').insert({ user_id: loggedUser.id });
      }
    },
    [applyOfflineProgress, persistCloudSave]
  );

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      const current = data.session?.user ?? null;
      setUser(current);
      if (current) syncUserData(current);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const current = session?.user ?? null;
      setUser(current);
      if (current) syncUserData(current);
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [syncUserData]);

  const serveIntervalSec = useMemo(() => {
    const weatherFactor =
      weather.id === 'rainy' && activeLocation.rainResistant
        ? Math.max(weatherDemand, 0.95)
        : weatherDemand;
    const newsBoost =
      news.targetLocationId === activeLocation.id && news.trafficBoost ? news.trafficBoost : 1;
    const promoBoost = save.upgrades.includes('promo') ? 1.3 : 1;
    const espressoSpeed = save.upgrades.includes('espresso') ? 1.4 : 1;
    const rushBoost = rushSecLeft > 0 ? 2 : 1;
    const demandScore =
      (activeLocation.baseCustomers / 22) *
      weatherFactor *
      newsBoost *
      promoBoost *
      espressoSpeed *
      rushBoost;
    return Math.max(0.85, Math.min(3.5, 2.5 / Math.max(0.4, demandScore)));
  }, [activeLocation, weather.id, weatherDemand, news, save.upgrades, rushSecLeft]);

  // Called by StandScene ONLY when an actual customer character is standing at slot 0
  const serveOneCustomer = useCallback(() => {
    const s = saveRef.current;
    const loc = LOCATIONS.find((l) => l.id === s.locationId) ?? LOCATIONS[0];
    const mode: ServeMode = s.recipe.mode ?? 'cold';
    const incomeMult = incomeBoostRef.current > 0 ? 2 : 1;
    const mult = (1 + s.prestigeLevel * 0.5) * incomeMult;
    const hasEspresso = s.upgrades.includes('espresso');
    const hasCanopy = s.upgrades.includes('canopy');
    const hasCooler = s.upgrades.includes('cooler');

    let earnedFromCup = 0;
    let cupSold = 0;
    let repDelta = 0;
    let popDelta = 0;
    const nextIng = { ...s.ingredients };
    let spendOnRestock = 0;

    if (s.autoRestock) {
      const discount = hasCooler ? 0.75 : 1;
      for (const item of SHOP_ITEMS) {
        const need = item.key === 'cups' ? 1 : s.recipe[item.key];
        if (nextIng[item.key] < need) {
          const cost = Math.round(item.unitCost * discount);
          if (s.bcoinBalance - spendOnRestock >= cost) {
            nextIng[item.key] += item.unitAmt;
            spendOnRestock += cost;
          }
        }
      }
    }

    const canMake =
      nextIng.coffee >= s.recipe.coffee &&
      nextIng.milk >= s.recipe.milk &&
      nextIng.sugar >= s.recipe.sugar &&
      nextIng.cups >= 1;

    const maxWilling =
      loc.idealPrice * (hasCanopy ? 1.15 : 1) * (0.95 + s.reputation / 200);
    const priceOk = s.pricePerCup <= maxWilling * (0.95 + Math.random() * 0.4);
    const queueSkip = !hasEspresso && Math.random() < 0.09;

    if (!canMake) {
      earnedFromCup = Math.max(2, Math.round(3 * mult));
      cupSold = 1;
      setBubbles([{ id: bubbleIdRef.current++, text: `☕ +${earnedFromCup} BC`, positive: true }]);
    } else if (queueSkip) {
      repDelta = -0.2;
      setBubbles([{ id: bubbleIdRef.current++, text: '😠 Antrean Lama!', positive: false }]);
    } else if (!priceOk) {
      repDelta = -0.2;
      setBubbles([{ id: bubbleIdRef.current++, text: '😠 Kemahalan!', positive: false }]);
    } else {
      nextIng.coffee -= s.recipe.coffee;
      nextIng.milk -= s.recipe.milk;
      nextIng.sugar -= s.recipe.sugar;
      nextIng.cups -= 1;

      earnedFromCup = Math.max(1, Math.round(s.pricePerCup * mult));
      cupSold = 1;
      const evalRes = evaluateRecipeScore(s.recipe);
      const isHappy = evalRes.score >= 0.78 && Math.random() < evalRes.score;
      repDelta = isHappy ? 0.3 : 0.1;
      popDelta = 0.2;

      setBubbles([
        {
          id: bubbleIdRef.current++,
          text: isHappy
            ? `👍 +${earnedFromCup} BC`
            : `${mode === 'hot' ? '☕' : '🧊'} +${earnedFromCup} BC`,
          positive: true,
        },
      ]);
    }

    setSave((curr) => ({
      ...curr,
      bcoinBalance: Math.max(0, curr.bcoinBalance + earnedFromCup - spendOnRestock),
      ingredients: nextIng,
      reputation: Math.max(5, Math.min(100, Math.round((curr.reputation + repDelta) * 10) / 10)),
      popularity: Math.max(5, Math.min(100, Math.round((curr.popularity + popDelta) * 10) / 10)),
      totalCupsSold: curr.totalCupsSold + cupSold,
      totalProfit: curr.totalProfit + earnedFromCup,
      lastActiveAt: new Date().toISOString(),
    }));
  }, []);

  // REAL-TIME IDLE GAME LOOP (1-second heartbeat for day cycle & branch passive income)
  useEffect(() => {
    let cloudSyncCounter = 0;

    const timer = window.setInterval(() => {
      const s = saveRef.current;
      const incomeMult = incomeBoostRef.current > 0 ? 2 : 1;
      const mult = (1 + s.prestigeLevel * 0.5) * incomeMult;

      // 1. Rush & BEANS booster timers
      setRushSecLeft((r) => (r > 0 ? r - 1 : 0));
      setRushCooldown((c) => (c > 0 ? c - 1 : 0));
      setIncomeBoostSecLeft((b) => (b > 0 ? b - 1 : 0));

      // 2. Day progression (every DAY_DURATION_SEC = 120s)
      setDaySec((prev) => {
        if (prev + 1 >= DAY_DURATION_SEC) {
          const nextW = rollWeather();
          const nextN = rollDailyNews();
          setWeather(nextW);
          setNews(nextN);

          setSave((curr) => {
            const currLoc = LOCATIONS.find((l) => l.id === curr.locationId) ?? LOCATIONS[0];
            let nextLocId = curr.locationId;
            let rent = currLoc.rent;
            if (curr.bcoinBalance < rent) {
              nextLocId = 'smallstore';
              rent = 0;
              setStatusMsg('BCoin kurang untuk sewa! Kedai pindah ke Kedai Ruko.');
            } else {
              setStatusMsg(`Hari ${curr.day + 1}: ${nextW.emoji} ${nextW.label}!`);
            }

            const autoMode: ServeMode =
              nextW.id === 'rainy' || nextW.id === 'cloudy' ? 'hot' : 'cold';

            return {
              ...curr,
              day: curr.day + 1,
              locationId: nextLocId,
              bcoinBalance: Math.max(0, curr.bcoinBalance - rent),
              recipe: curr.autoServeMode ? { ...curr.recipe, mode: autoMode } : curr.recipe,
              lastActiveAt: new Date().toISOString(),
            };
          });
          return 0;
        }
        return prev + 1;
      });

      // 3. Continuous Branch Passive Income
      const branchPerSec = (getTotalBranchIncomePerMin(s.branches) * mult) / 60;
      branchFracRef.current += branchPerSec;
      const wholeBranchCoins = Math.floor(branchFracRef.current);
      if (wholeBranchCoins > 0) {
        branchFracRef.current -= wholeBranchCoins;
        setSave((curr) => ({
          ...curr,
          bcoinBalance: curr.bcoinBalance + wholeBranchCoins,
          totalProfit: curr.totalProfit + wholeBranchCoins,
          lastActiveAt: new Date().toISOString(),
        }));
      }

      cloudSyncCounter += 1;
      if (cloudSyncCounter >= 12) {
        cloudSyncCounter = 0;
        if (userRef.current) {
          persistCloudSave({ ...saveRef.current, lastActiveAt: new Date().toISOString() }, userRef.current);
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [persistCloudSave]);

  const handleSaveUsername = async (raw: string): Promise<string | null> => {
    if (!supabase || !user) return 'Supabase belum siap.';
    const cleaned = raw.trim().toLowerCase();
    if (!/^[a-z0-9]{3,20}$/.test(cleaned)) {
      return 'Username harus 3–20 karakter (hanya huruf kecil a-z dan angka 0-9).';
    }
    const { data, error } = await supabase.rpc('set_username', { new_username: cleaned });
    if (error) return error.message;
    setUsername((data as string) || cleaned);
    setUsernameModalOpen(false);
    setStatusMsg(`Username "@${cleaned}" tersimpan!`);
    return null;
  };

  const getDiscountedCost = (cost: number) =>
    hasCoolerDiscount ? Math.max(1, Math.round(cost * 0.75)) : cost;

  const buyIngredient = (key: keyof Ingredients, amount: number, rawCost: number) => {
    const cost = getDiscountedCost(rawCost);
    if (save.bcoinBalance < cost) {
      setStatusMsg('BCoin tidak cukup!');
      return;
    }
    const next: SaveState = {
      ...save,
      bcoinBalance: save.bcoinBalance - cost,
      ingredients: { ...save.ingredients, [key]: save.ingredients[key] + amount },
    };
    setSave(next);
    persistCloudSave(next, user);
  };

  const buyUpgrade = (id: string, cost: number) => {
    if (save.upgrades.includes(id)) return;
    if (save.bcoinBalance < cost) {
      setStatusMsg('BCoin tidak cukup untuk upgrade!');
      return;
    }
    const next: SaveState = {
      ...save,
      bcoinBalance: save.bcoinBalance - cost,
      upgrades: [...save.upgrades, id],
    };
    setSave(next);
    persistCloudSave(next, user);
    setStatusMsg('Upgrade berhasil dipasang!');
  };

  const buyBranch = (branchId: string) => {
    const branch = BRANCHES.find((b) => b.id === branchId);
    if (!branch) return;
    const currLvl = save.branches[branchId] ?? 0;
    if (currLvl >= MAX_BRANCH_LEVEL) return;
    const cost = getBranchCost(branch, currLvl);
    if (save.bcoinBalance < cost) {
      setStatusMsg(`BCoin tidak cukup! Butuh ${cost.toLocaleString()} BCoin.`);
      return;
    }
    const next: SaveState = {
      ...save,
      bcoinBalance: save.bcoinBalance - cost,
      branches: { ...save.branches, [branchId]: currLvl + 1 },
    };
    setSave(next);
    persistCloudSave(next, user);
    setStatusMsg(
      currLvl === 0
        ? `${branch.name} dibuka! (+${branch.incomePerMinPerLevel} BC/mnt)`
        : `${branch.name} naik ke Lv.${currLvl + 1}!`
    );
  };

  const isTierMet = (t: CareerTier) =>
    save.bcoinBalance >= t.reqBeans &&
    save.totalCupsSold >= t.reqCups &&
    save.upgrades.length >= t.reqUpgrades &&
    ownedBranchCount >= t.reqBranches &&
    save.reputation >= t.reqRep;

  const claimTier = (t: CareerTier) => {
    if (save.claimedTiers.includes(t.tier) || !isTierMet(t)) return;
    const next: SaveState = {
      ...save,
      bcoinBalance: save.bcoinBalance + t.rewardBeans,
      claimedTiers: [...save.claimedTiers, t.tier],
    };
    setSave(next);
    persistCloudSave(next, user);
    setStatusMsg(`Target "${t.title}" tercapai! +${t.rewardBeans.toLocaleString()} BCoin!`);
    if (t.isEndGame) setShowVictoryModal(true);
  };

  const handlePrestige = () => {
    if (!save.claimedTiers.includes(6)) return;
    const next: SaveState = {
      ...DEFAULT_SAVE,
      beansBalance: save.beansBalance,
      prestigeLevel: save.prestigeLevel + 1,
      totalCupsSold: save.totalCupsSold,
      totalProfit: save.totalProfit,
      lastActiveAt: new Date().toISOString(),
    };
    setSave(next);
    persistCloudSave(next, user);
    setShowVictoryModal(false);
    setStatusMsg(`Prestige Lv.${next.prestigeLevel}! Bonus Permanen +${next.prestigeLevel * 50}% BCoin!`);
  };

  const convertBeansToBCoin = (beansCost: number) => {
    if (beansCost <= 0 || save.beansBalance < beansCost) {
      setStatusMsg('BEANS tidak cukup! Top-up dulu lewat Saweria.');
      if (user) setSaweriaModalOpen(true);
      return;
    }
    const bcoinGained = beansCost * BEANS_TO_BCOIN_RATE;
    const next: SaveState = {
      ...save,
      beansBalance: save.beansBalance - beansCost,
      bcoinBalance: save.bcoinBalance + bcoinGained,
    };
    setSave(next);
    persistCloudSave(next, user);
    setStatusMsg(`💎 ${beansCost} BEANS ditukar jadi +${bcoinGained.toLocaleString()} BCoin!`);
  };

  const buyIncomeBoost = () => {
    if (save.beansBalance < INCOME_BOOST_COST_BEANS) {
      setStatusMsg('BEANS tidak cukup untuk Turbo 2x!');
      if (user) setSaweriaModalOpen(true);
      return;
    }
    const next: SaveState = {
      ...save,
      beansBalance: save.beansBalance - INCOME_BOOST_COST_BEANS,
    };
    setSave(next);
    persistCloudSave(next, user);
    setIncomeBoostSecLeft((sec) => sec + INCOME_BOOST_DURATION_SEC);
    setStatusMsg('⚡ Turbo Pendapatan 2x aktif selama 5 menit!');
  };

  const buyInstantRush = () => {
    if (save.beansBalance < INSTANT_RUSH_COST_BEANS) {
      setStatusMsg('BEANS tidak cukup untuk Instan Rush Hour!');
      if (user) setSaweriaModalOpen(true);
      return;
    }
    const next: SaveState = {
      ...save,
      beansBalance: save.beansBalance - INSTANT_RUSH_COST_BEANS,
    };
    setSave(next);
    persistCloudSave(next, user);
    setRushSecLeft(RUSH_DURATION_SEC);
    setRushCooldown(0);
    setStatusMsg('🔥 Instan Rush Hour 2x Pembeli aktif!');
  };

  const changeWeatherWithBeans = (targetId: WeatherId) => {
    if (weather.id === targetId) {
      setStatusMsg(`Cuaca saat ini sudah ${weather.label}.`);
      return;
    }
    if (save.beansBalance < CHANGE_WEATHER_COST_BEANS) {
      setStatusMsg('BEANS tidak cukup untuk ubah cuaca!');
      if (user) setSaweriaModalOpen(true);
      return;
    }
    const nextW = WEATHERS[targetId];
    const autoMode: ServeMode =
      nextW.id === 'rainy' || nextW.id === 'cloudy' ? 'hot' : 'cold';
    const next: SaveState = {
      ...save,
      beansBalance: save.beansBalance - CHANGE_WEATHER_COST_BEANS,
      recipe: save.autoServeMode ? { ...save.recipe, mode: autoMode } : save.recipe,
    };
    setSave(next);
    persistCloudSave(next, user);
    setWeather(nextW);
    setStatusMsg(`${nextW.emoji} Cuaca diubah menjadi ${nextW.label}!`);
  };

  const triggerRushHour = () => {
    if (rushSecLeft > 0 || rushCooldown > 0) return;
    setRushSecLeft(RUSH_DURATION_SEC);
    setRushCooldown(RUSH_DURATION_SEC + RUSH_COOLDOWN_SEC);
    setStatusMsg('🔥 RUSH HOUR! Pembeli 2x lebih ramai selama 30 detik!');
  };

  const cycleLocation = (dir: -1 | 1) => {
    const idx = LOCATIONS.findIndex((l) => l.id === save.locationId);
    const nextIdx = (idx + dir + LOCATIONS.length) % LOCATIONS.length;
    setSave((s) => ({ ...s, locationId: LOCATIONS[nextIdx].id }));
  };

  const handleLogout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null);
    setUsername(null);
    setStatusMsg('Keluar berhasil (mode tamu).');
  };

  return (
    <div className="flex h-dvh w-screen justify-center overflow-hidden bg-[#090706] text-amber-50">
      <div className="flex h-dvh w-full max-w-3xl flex-col overflow-hidden bg-[#140f0d] lg:border-x-4 lg:border-[#090706]">
      {/* Pixel World Stage + Floating Top HUD (Always Open Idle Shop) */}
      <div className="relative flex shrink-0 flex-col border-b-4 border-[#090706]">
        <StandScene
          weatherId={weather.id}
          locationId={save.locationId}
          serveMode={serveMode}
          upgrades={save.upgrades}
          isSelling={true}
          progress={(daySec / DAY_DURATION_SEC) * 100}
          bubbles={bubbles}
          cupsLeftEstimate={maxCupsPossible}
          serveIntervalSec={serveIntervalSec}
          onServeCustomer={serveOneCustomer}
        />

        {/* Floating Pixel Top HUD */}
        <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 p-2.5">
          <div className="pointer-events-auto flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="pixel-box flex w-fit items-center gap-1.5 bg-[#1a1412] px-2.5 py-1 text-[11px] font-bold text-amber-300">
                <Coins className="h-3.5 w-3.5" />
                <span>{save.bcoinBalance.toLocaleString()} BC</span>
                {save.prestigeLevel > 0 && (
                  <span className="bg-purple-500/30 px-1 text-[9px] text-purple-200">
                    x{prestigeMultiplier.toFixed(1)}
                  </span>
                )}
              </div>

              <div className="pixel-box flex w-fit items-center gap-1.5 bg-[#1a1412] px-2.5 py-1 text-[11px] font-bold text-cyan-300">
                <button
                  onClick={() => setPrepTab('beans')}
                  className="flex items-center gap-1 hover:text-cyan-200"
                  title="Buka menu BEANS"
                >
                  <Gem className="h-3.5 w-3.5 text-cyan-400" />
                  <span>{save.beansBalance.toLocaleString()} BEANS</span>
                </button>
                {user && (
                  <button
                    onClick={() => setSaweriaModalOpen(true)}
                    className="pixel-btn ml-0.5 bg-cyan-400 px-1.5 py-0.2 text-[10px] font-extrabold text-slate-950"
                    title="Top-Up BEANS"
                  >
                    +
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="pixel-panel flex w-fit items-center gap-2 bg-[#1a1412]/95 px-2 py-0.5 text-[10px] font-bold text-amber-100">
                <span>☕{save.ingredients.coffee}</span>
                <span>🥛{save.ingredients.milk}</span>
                <span>🍯{save.ingredients.sugar}</span>
                <span>🥤{save.ingredients.cups}</span>
              </div>

              {incomeBoostSecLeft > 0 && (
                <div className="pixel-panel flex w-fit items-center gap-1 bg-purple-950/95 px-2 py-0.5 text-[10px] font-bold text-purple-200">
                  <Zap className="h-3 w-3 text-amber-300" />
                  <span>2x ({incomeBoostSecLeft}d)</span>
                </div>
              )}

              {ownedBranchCount > 0 && (
                <div className="pixel-panel flex w-fit items-center gap-1 bg-[#1a1412]/95 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  <span>
                    🏪 {ownedBranchCount} (+{branchIncomePerMin.toLocaleString()} BC/mnt)
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            <div className="pixel-box bg-[#1a1412] px-2.5 py-1 text-[10px] font-bold text-sky-200">
              H{save.day} • {weather.emoji} {weather.tempC}°C
            </div>

            <button
              onClick={() => setLeaderboardOpen(true)}
              className="pixel-btn bg-[#1a1412] p-1.5 text-amber-300"
              title="Leaderboard"
            >
              <Crown className="h-4 w-4" />
            </button>

            {user ? (
              <button
                onClick={handleLogout}
                className="pixel-btn flex items-center gap-1 bg-[#1a1412] px-2 py-1 text-[10px] font-bold text-emerald-300"
                title="Keluar"
              >
                <span>@{username || '...'}</span>
                <LogOut className="h-3 w-3" />
              </button>
            ) : (
              <button
                onClick={() => setAuthModalOpen(true)}
                className="pixel-btn flex items-center gap-1 bg-[#1a1412] px-2.5 py-1 text-[10px] font-bold text-cyan-200"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Login</span>
              </button>
            )}
          </div>
        </header>

        {statusMsg && (
          <div className="pointer-events-none absolute inset-x-0 top-14 z-10 flex justify-center px-3">
            <span className="pixel-box bg-[#1a1412] px-3 py-1 text-[10px] font-bold text-amber-200">
              {statusMsg}
            </span>
          </div>
        )}
      </div>

      {/* Main Idle Management Area */}
      <main className="flex flex-1 flex-col overflow-hidden bg-[#1f1714]">
        {/* News & Ready Strip */}
        <div className="flex items-center justify-between gap-2 border-b-2 border-[#090706] bg-[#140f0d] px-3 py-1.5 text-[10px]">
          <div className="flex min-w-0 items-center gap-1.5 text-amber-200">
            <Newspaper className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate">
              <strong>{news.title}:</strong> {news.effectText}
            </span>
          </div>
          <span className="pixel-panel shrink-0 bg-emerald-950 px-2 py-0.5 font-bold text-emerald-300">
            {serveMode === 'hot' ? '☕' : '🧊'} {save.pricePerCup} BC
          </span>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-3">
          {prepTab === 'shop' && (
            <div className="space-y-2.5">
              {/* Auto-Restock Toggle */}
              <div className="pixel-panel flex items-center justify-between bg-[#2a201b] px-3 py-2 text-xs">
                <div>
                  <p className="font-bold text-amber-200">🤖 Auto-Restock Supplier</p>
                  <p className="text-[10px] text-amber-100/70">
                    Beli bahan otomatis saat stok habis {hasCoolerDiscount ? '(Diskon 25% aktif!)' : ''}
                  </p>
                </div>
                <button
                  onClick={() => setSave((s) => ({ ...s, autoRestock: !s.autoRestock }))}
                  className={`pixel-btn px-3 py-1 text-[11px] font-bold ${
                    save.autoRestock ? 'bg-emerald-400 text-slate-950' : 'bg-[#1a1412] text-slate-300'
                  }`}
                >
                  {save.autoRestock ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {SHOP_ITEMS.map((item) => {
                  const uCost = getDiscountedCost(item.unitCost);
                  const bCost = getDiscountedCost(item.bulkCost);
                  return (
                    <div
                      key={item.key}
                      className="pixel-panel bg-[#2a201b] flex items-center justify-between p-3"
                    >
                      <div>
                        <p className="text-xs font-bold text-white">{item.label}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Stok: <strong className="text-amber-300">{save.ingredients[item.key]}</strong>
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => buyIngredient(item.key, item.unitAmt, item.unitCost)}
                          className="pixel-btn bg-amber-500/25 px-2.5 py-1.5 text-[11px] font-bold text-amber-200"
                        >
                          +{item.unitAmt} ({uCost} BC)
                        </button>
                        <button
                          onClick={() => buyIngredient(item.key, item.bulkAmt, item.bulkCost)}
                          className="pixel-btn bg-emerald-500/25 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200"
                        >
                          +{item.bulkAmt} ({bCost} BC)
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {prepTab === 'recipe' && (
            <div className="mx-auto max-w-md space-y-2.5">
              {/* Hot vs Cold Mode + Auto Switch */}
              <div className="pixel-panel bg-[#2a201b] p-3">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-bold text-white">Sajian ({Math.round(weatherDemand * 100)}% minat)</span>
                  <button
                    onClick={() => setSave((s) => ({ ...s, autoServeMode: !s.autoServeMode }))}
                    className={`pixel-btn px-2 py-0.5 text-[10px] font-bold ${
                      save.autoServeMode ? 'bg-cyan-400 text-slate-950' : 'bg-[#1a1412] text-slate-300'
                    }`}
                  >
                    Auto Cuaca: {save.autoServeMode ? 'ON' : 'OFF'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setSave((s) => ({ ...s, recipe: { ...s.recipe, mode: 'cold' } }))}
                    className={`pixel-panel px-3 py-2 text-left ${
                      serveMode === 'cold' ? 'border-cyan-400 bg-cyan-500/20 text-white' : 'bg-[#1a1412] text-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold">🧊 Es Kopi</p>
                    <p className="text-[10px] text-slate-300">Laris saat Panas</p>
                  </button>
                  <button
                    onClick={() => setSave((s) => ({ ...s, recipe: { ...s.recipe, mode: 'hot' } }))}
                    className={`pixel-panel px-3 py-2 text-left ${
                      serveMode === 'hot' ? 'border-amber-400 bg-amber-500/20 text-white' : 'bg-[#1a1412] text-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold">☕ Kopi Panas</p>
                    <p className="text-[10px] text-slate-300">Laris saat Hujan</p>
                  </button>
                </div>
              </div>

              <div className="pixel-panel flex items-center justify-between bg-[#2a201b] px-4 py-2 text-xs">
                <span className="text-slate-300">Kualitas Racikan:</span>
                <span className="font-bold text-amber-300">{recipeEval.label}</span>
              </div>

              {[
                { key: 'coffee' as const, label: '☕ Biji Kopi / Gelas', min: 1, max: 5 },
                { key: 'milk' as const, label: '🥛 Susu Segar / Gelas', min: 0, max: 5 },
                { key: 'sugar' as const, label: '🍯 Gula Aren / Gelas', min: 0, max: 5 },
              ].map((r) => (
                <div
                  key={r.key}
                  className="pixel-panel bg-[#2a201b] flex items-center justify-between px-4 py-2"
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
                      className="pixel-btn h-8 w-8 bg-[#1a1412] font-bold text-white"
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
                      className="pixel-btn h-8 w-8 bg-[#1a1412] font-bold text-white"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}

              <div className="pixel-panel flex items-center justify-between bg-amber-950/40 px-4 py-2.5">
                <div>
                  <p className="text-xs font-bold text-white">💰 Harga Jual / Gelas</p>
                  <p className="text-[10px] text-slate-300">
                    Saran {activeLocation.name}: ~{activeLocation.idealPrice} BC
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setSave((s) => ({ ...s, pricePerCup: Math.max(2, s.pricePerCup - 1) }))}
                    className="pixel-btn h-8 w-8 bg-[#1a1412] font-bold text-white"
                  >
                    -
                  </button>
                  <span className="w-12 text-center text-sm font-bold text-amber-300">
                    {save.pricePerCup} BC
                  </span>
                  <button
                    onClick={() => setSave((s) => ({ ...s, pricePerCup: Math.min(45, s.pricePerCup + 1) }))}
                    className="pixel-btn h-8 w-8 bg-[#1a1412] font-bold text-white"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          )}

          {prepTab === 'location' && (
            <div className="mx-auto max-w-md space-y-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => cycleLocation(-1)}
                  className="pixel-btn flex h-12 w-10 shrink-0 items-center justify-center bg-[#2a201b] text-amber-300"
                  aria-label="Lokasi sebelumnya"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>

                <div className="pixel-panel flex-1 bg-[#2a201b] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-white">
                      {activeLocation.emoji} {activeLocation.name}
                    </p>
                    <span className="pixel-panel bg-[#140f0d] px-2 py-0.5 text-[11px] font-bold text-amber-300">
                      {activeLocation.rent === 0 ? 'Gratis' : `${activeLocation.rent} BC/hari`}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">{activeLocation.description}</p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 text-[10px]">
                    <div>
                      <div className="mb-1 flex justify-between text-slate-300">
                        <span>Popularitas</span>
                        <span>{save.popularity}%</span>
                      </div>
                      <div className="h-2 overflow-hidden bg-[#140f0d]">
                        <div className="h-full bg-cyan-400" style={{ width: `${save.popularity}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-slate-300">
                        <span>Reputasi</span>
                        <span>{save.reputation}%</span>
                      </div>
                      <div className="h-2 overflow-hidden bg-[#140f0d]">
                        <div className="h-full bg-emerald-400" style={{ width: `${save.reputation}%` }} />
                      </div>
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => cycleLocation(1)}
                  className="pixel-btn flex h-12 w-10 shrink-0 items-center justify-center bg-[#2a201b] text-amber-300"
                  aria-label="Lokasi berikutnya"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>

              <div className="flex flex-wrap justify-center gap-1.5">
                {LOCATIONS.map((loc) => (
                  <button
                    key={loc.id}
                    onClick={() => setSave((s) => ({ ...s, locationId: loc.id }))}
                    className={`pixel-btn px-2.5 py-1 text-[10px] font-semibold ${
                      save.locationId === loc.id ? 'bg-amber-400 text-slate-950' : 'bg-[#2a201b] text-slate-300'
                    }`}
                  >
                    {loc.emoji} {loc.name.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {prepTab === 'upgrades' && (
            <div className="space-y-3">
              <div className="pixel-panel mx-auto grid max-w-md grid-cols-3 gap-1.5 bg-[#140f0d] p-1 text-[11px] font-bold">
                <button
                  onClick={() => setExpSubTab('upgrade')}
                  className={`py-1.5 ${
                    expSubTab === 'upgrade' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  ✨ Upgrade
                </button>
                <button
                  onClick={() => setExpSubTab('branch')}
                  className={`py-1.5 ${
                    expSubTab === 'branch' ? 'bg-emerald-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  🏪 Cabang ({ownedBranchCount})
                </button>
                <button
                  onClick={() => setExpSubTab('career')}
                  className={`py-1.5 ${
                    expSubTab === 'career' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  🏆 Target ({save.claimedTiers.length}/{CAREER_TIERS.length})
                </button>
              </div>

              {expSubTab === 'upgrade' && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {UPGRADES.map((upg) => {
                    const owned = save.upgrades.includes(upg.id);
                    return (
                      <div
                        key={upg.id}
                        className="pixel-panel bg-[#2a201b] flex items-center justify-between p-3"
                      >
                        <div className="pr-2">
                          <p className="text-xs font-bold text-white">
                            {upg.emoji} {upg.name}
                          </p>
                          <p className="mt-0.5 text-[10px] text-slate-300">{upg.description}</p>
                        </div>
                        <button
                          onClick={() => buyUpgrade(upg.id, upg.cost)}
                          disabled={owned}
                          className={`pixel-btn shrink-0 px-3 py-1.5 text-[11px] font-bold ${
                            owned ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-400 text-slate-950'
                          }`}
                        >
                          {owned ? 'Dimiliki' : `${upg.cost} BC`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {expSubTab === 'branch' && (
                <div className="space-y-2">
                  <div className="pixel-panel flex items-center justify-between bg-emerald-950/40 px-3 py-2 text-[11px]">
                    <span className="text-emerald-200">Pemasukan Pasif Cabang:</span>
                    <strong className="text-emerald-300">
                      +{branchIncomePerMin.toLocaleString()} BCoin/menit
                    </strong>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {BRANCHES.map((b) => {
                      const lvl = save.branches[b.id] ?? 0;
                      const isMax = lvl >= MAX_BRANCH_LEVEL;
                      const cost = getBranchCost(b, lvl);
                      return (
                        <div
                          key={b.id}
                          className="pixel-panel bg-[#2a201b] flex items-center justify-between p-3"
                        >
                          <div className="pr-2">
                            <p className="text-xs font-bold text-white">
                              {b.emoji} {b.name}{' '}
                              <span className="text-emerald-300">
                                {lvl > 0 ? `(Lv.${lvl}/${MAX_BRANCH_LEVEL})` : ''}
                              </span>
                            </p>
                            <p className="mt-0.5 text-[10px] text-slate-300">
                              +{Math.round(b.incomePerMinPerLevel * prestigeMultiplier)} BC/mnt per level
                            </p>
                          </div>
                          <button
                            onClick={() => buyBranch(b.id)}
                            disabled={isMax}
                            className={`pixel-btn shrink-0 px-2.5 py-1.5 text-[11px] font-bold ${
                              isMax ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-400 text-slate-950'
                            }`}
                          >
                            {isMax ? 'MAX' : `${lvl === 0 ? 'Buka' : 'Up'} ${cost.toLocaleString()} BC`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {expSubTab === 'career' && (
                <div className="space-y-2">
                  {save.claimedTiers.includes(6) && (
                    <div className="pixel-panel flex items-center justify-between bg-purple-950/50 p-3">
                      <div className="pr-2">
                        <p className="text-xs font-bold text-purple-200">
                          ✨ Prestige / Pindah Kota Baru (Lv.{save.prestigeLevel})
                        </p>
                        <p className="text-[10px] text-purple-100/75">
                          Reset cabang & saldo untuk bonus permanen +50% semua pendapatan!
                        </p>
                      </div>
                      <button
                        onClick={handlePrestige}
                        className="pixel-btn flex shrink-0 items-center gap-1 bg-purple-400 px-3 py-1.5 text-[11px] font-bold text-slate-950"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Prestige
                      </button>
                    </div>
                  )}

                  {CAREER_TIERS.map((t) => {
                    const claimed = save.claimedTiers.includes(t.tier);
                    const ready = isTierMet(t);
                    return (
                      <div
                        key={t.tier}
                        className={`pixel-panel flex items-center justify-between gap-2 p-3 ${
                          claimed
                            ? 'bg-emerald-950/40'
                            : ready
                              ? 'bg-amber-950/40'
                              : 'bg-[#2a201b]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white">
                            {t.emoji} Tier {t.tier}: {t.title}
                          </p>
                          <p className="mt-0.5 text-[10px] text-slate-300">
                            {t.reqBeans.toLocaleString()} BC • {t.reqCups.toLocaleString()} gelas •{' '}
                            {t.reqUpgrades} upg • {t.reqBranches} cabang • Rep {t.reqRep}%
                          </p>
                        </div>
                        <button
                          onClick={() => claimTier(t)}
                          disabled={claimed || !ready}
                          className={`pixel-btn shrink-0 px-3 py-1.5 text-[11px] font-bold ${
                            claimed
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : ready
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-[#1a1412] text-slate-400'
                          }`}
                        >
                          {claimed
                            ? 'Selesai'
                            : ready
                              ? `Klaim +${t.rewardBeans.toLocaleString()} BC`
                              : `+${t.rewardBeans.toLocaleString()} BC`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {prepTab === 'beans' && (
            <div className="mx-auto max-w-2xl space-y-3">
              {/* Saldo BEANS + Top-Up Saweria */}
              <div className="pixel-panel flex flex-wrap items-center justify-between gap-2 bg-cyan-950/40 p-3">
                <div>
                  <p className="text-xs font-bold text-cyan-200">
                    💎 Saldo BEANS: {save.beansBalance.toLocaleString()} BEANS
                  </p>
                  <p className="text-[10px] text-cyan-100/75">
                    Kurs resmi: 1 BEANS = {BEANS_TO_BCOIN_RATE} BCoin (Rp 1.000 = 100 BEANS = 1.000
                    BCoin)
                  </p>
                </div>
                <button
                  onClick={() => setSaweriaModalOpen(true)}
                  className="pixel-btn bg-cyan-400 px-3 py-1.5 text-[11px] font-bold text-slate-950"
                >
                  + Top-Up Saweria
                </button>
              </div>

              {/* Tukar BEANS -> BCoin */}
              <div className="pixel-panel bg-[#2a201b] p-3">
                <p className="mb-2 text-xs font-bold text-amber-200">
                  🪙 Tukar BEANS ke BCoin (1 BEANS = {BEANS_TO_BCOIN_RATE} BCoin)
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[10, 50, 100, 500].map((amt) => (
                    <button
                      key={amt}
                      onClick={() => convertBeansToBCoin(amt)}
                      className="pixel-btn flex flex-col items-center bg-[#1a1412] px-2 py-2 text-center hover:bg-amber-500/20"
                    >
                      <span className="text-xs font-bold text-cyan-300">{amt} BEANS</span>
                      <span className="mt-0.5 text-[10px] font-bold text-amber-300">
                        → {(amt * BEANS_TO_BCOIN_RATE).toLocaleString()} BCoin
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Booster Kedai */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="pixel-panel flex items-center justify-between bg-[#2a201b] p-3">
                  <div className="pr-2">
                    <p className="text-xs font-bold text-white">⚡ Turbo Pendapatan 2x</p>
                    <p className="mt-0.5 text-[10px] text-slate-300">
                      {incomeBoostSecLeft > 0
                        ? `Aktif (${incomeBoostSecLeft} detik tersisa)`
                        : '2x penjualan & pasif cabang selama 5 menit'}
                    </p>
                  </div>
                  <button
                    onClick={buyIncomeBoost}
                    className="pixel-btn shrink-0 bg-purple-400 px-3 py-1.5 text-[11px] font-bold text-slate-950"
                  >
                    {INCOME_BOOST_COST_BEANS} BEANS
                  </button>
                </div>

                <div className="pixel-panel flex items-center justify-between bg-[#2a201b] p-3">
                  <div className="pr-2">
                    <p className="text-xs font-bold text-white">🔥 Instan Rush Hour 2x</p>
                    <p className="mt-0.5 text-[10px] text-slate-300">
                      Langsung 2x pembeli 30 detik (lewati cooldown)
                    </p>
                  </div>
                  <button
                    onClick={buyInstantRush}
                    className="pixel-btn shrink-0 bg-rose-400 px-3 py-1.5 text-[11px] font-bold text-slate-950"
                  >
                    {INSTANT_RUSH_COST_BEANS} BEANS
                  </button>
                </div>
              </div>

              {/* Ubah Cuaca */}
              <div className="pixel-panel bg-[#2a201b] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <CloudSun className="h-3.5 w-3.5 text-cyan-300" />
                    <span>Ubah Cuaca Sekarang ({CHANGE_WEATHER_COST_BEANS} BEANS)</span>
                  </p>
                  <span className="text-[10px] text-slate-300">
                    Saat ini: {weather.emoji} {weather.label}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(Object.values(WEATHERS) as WeatherInfo[]).map((w) => {
                    const isCurrent = weather.id === w.id;
                    return (
                      <button
                        key={w.id}
                        onClick={() => changeWeatherWithBeans(w.id)}
                        disabled={isCurrent}
                        className={`pixel-btn px-2 py-2 text-[11px] font-bold ${
                          isCurrent
                            ? 'bg-cyan-500/20 text-cyan-200'
                            : 'bg-[#1a1412] text-slate-200 hover:bg-cyan-500/20'
                        }`}
                      >
                        {w.emoji} {w.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Floating Pixel Bottom Dock + Rush Hour Boost */}
        <div className="shrink-0 space-y-2 border-t-4 border-[#090706] bg-[#140f0d] px-3 py-2.5">
          <div className="pixel-panel mx-auto grid max-w-lg grid-cols-5 gap-1 bg-[#1f1714] p-1">
            {[
              { id: 'shop' as const, label: 'Belanja', icon: ShoppingBag },
              { id: 'recipe' as const, label: 'Racikan', icon: Sliders },
              { id: 'location' as const, label: 'Lokasi', icon: MapPin },
              { id: 'upgrades' as const, label: 'Ekspansi', icon: Sparkles },
              { id: 'beans' as const, label: 'BEANS', icon: Gem },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = prepTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setPrepTab(tab.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-bold transition ${
                    active ? 'pixel-btn bg-amber-400 text-slate-950' : 'text-amber-100/60 hover:text-amber-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <button
            onClick={triggerRushHour}
            disabled={rushSecLeft > 0 || rushCooldown > 0}
            className={`font-display pixel-btn mx-auto flex w-full max-w-md items-center justify-center gap-2 py-2.5 text-xs font-bold ${
              rushSecLeft > 0
                ? 'bg-rose-500 text-white'
                : rushCooldown > 0
                  ? 'bg-[#2a201b] text-slate-400'
                  : 'bg-amber-400 text-slate-950'
            }`}
          >
            <Flame className="h-4 w-4" />
            {rushSecLeft > 0
              ? `RUSH HOUR AKTIF (${rushSecLeft}d) — 2X PEMBELI!`
              : rushCooldown > 0
                ? `PROMO RUSH HOUR (${rushCooldown}d)`
                : 'PROMO RUSH HOUR (2X PEMBELI)'}
          </button>
        </div>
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

      {/* Offline Welcome Back Modal */}
      {offlineReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setOfflineReport(null)}
        >
          <div
            className="pixel-box animate-panel-in w-full max-w-sm bg-[#1a1412] p-6 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-base font-bold text-amber-300">
              ☕ SELAMAT DATANG KEMBALI!
            </h2>
            <p className="mt-2 text-xs text-slate-300">
              Selama Anda offline ({Math.floor(offlineReport.seconds / 60)} menit), kedai & cabang
              tetap berjualan otomatis:
            </p>
            <p className="font-display mt-3 text-lg font-bold text-emerald-300">
              +{offlineReport.bcoinEarned.toLocaleString()} BCoin
            </p>
            <button
              onClick={() => setOfflineReport(null)}
              className="font-display pixel-btn mt-5 w-full bg-amber-400 py-2.5 text-xs font-bold text-slate-950"
            >
              AMBIL HASIL
            </button>
          </div>
        </div>
      )}

      {/* Victory / End Game Modal */}
      {showVictoryModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowVictoryModal(false)}
        >
          <div
            className="pixel-box animate-panel-in w-full max-w-md bg-[#1a1412] p-6 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pixel-panel mx-auto flex h-14 w-14 items-center justify-center bg-amber-400/20 text-amber-300">
              <Trophy className="h-8 w-8" />
            </div>
            <h2 className="font-display mt-3 text-base font-bold text-amber-300">
              👑 LEGENDA ES KOPI!
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-amber-100/80">
              Selamat! Anda berhasil menaklukkan Tier 6 dengan 5 Cabang Franchise dan{' '}
              {save.totalCupsSold.toLocaleString()} gelas terjual!
            </p>
            <button
              onClick={() => setShowVictoryModal(false)}
              className="font-display pixel-btn mt-5 w-full bg-amber-400 py-3 text-xs font-bold text-slate-950"
            >
              LANJUT / PRESTIGE
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

export default App;
