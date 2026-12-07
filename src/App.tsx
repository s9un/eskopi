import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  ChefHat,
  Coins,
  Crown,
  Flame,
  Gem,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Newspaper,
  RotateCcw,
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
  ACHIEVEMENTS,
  BRANCHES,
  CAREER_TIERS,
  COFFEE_MENUS,
  DAILY_QUESTS,
  DAILY_STREAK_REWARDS,
  evaluateRecipeScore,
  getBranchCost,
  getCoffeeMenu,
  getTotalBranchIncomePerMin,
  getUpgradeCost,
  getWeatherDemandForMode,
  LOCATIONS,
  MAX_BRANCH_LEVEL,
  MAX_UPGRADE_LEVEL,
  rollDailyNews,
  rollWeather,
  UPGRADES,
  type AchievementDef,
  type CareerTier,
  type DailyNews,
  type Recipe,
  type ServeMode,
  type WeatherInfo,
} from './data/gameData';
import { supabase, supabaseEskopi } from './lib/supabase';

const LOCAL_SAVE_KEY = 'eskopi-save-v1';
const LAST_USER_KEY = 'eskopi-last-uid';
const DAY_DURATION_SEC = 120;
const CLOUD_SYNC_INTERVAL_SEC = 60;
const MIN_OFFLINE_POPUP_SEC = 300; // minimal 5 menit offline agar refresh cepat tidak memicu popup
const RUSH_FREE_DAYS = 1;
const RUSH_FREE_COOLDOWN_DAYS = 3;
const MEGA_RUSH_DAYS = 3;
const BEANS_TO_BCOIN_BASE_RATE = 10; // Skala dasar: dikalikan level lokasi & prestige
const LOCATION_CONVERT_SCALE: Record<string, number> = {
  residential: 1,
  park: 3,
  office: 8,
  mall: 20,
  smallstore: 50,
  bigstore: 120,
};
const INCOME_BOOST_DURATION_SEC = 300; // 5 menit
const INCOME_BOOST_COST_BEANS = 25;
const MEGA_RUSH_COST_BEANS = 10;
const PRO_BARISTA_COST_BEANS = 20;
const PRO_BARISTA_DAYS = 180;

type PrepTab = 'recipe' | 'location' | 'upgrades' | 'beans';
type ExpansionSubTab = 'upgrade' | 'branch' | 'daily' | 'career';

interface DailyQuestState {
  date: string;
  cups: number;
  taps: number;
  upgrades: number;
  claimedIds: string[];
  bonusClaimed: boolean;
}

interface OfflineReport {
  seconds: number;
  bcoinEarned: number;
}

interface BeansConfirmAction {
  title: string;
  description: string;
  effectText: string;
  costBeans: number;
  onConfirm: () => void;
}

interface SaveState {
  day: number;
  beansBalance: number;
  bcoinBalance: number;
  reputation: number;
  popularity: number;
  locationId: string;
  unlockedLocations: string[];
  activeMenuId: string;
  discoveredRecipes: string[];
  recipe: Recipe;
  pricePerCup: number;
  upgrades: string[];
  upgradeLevels: Record<string, number>;
  branches: Record<string, number>;
  claimedTiers: number[];
  claimedAchievements: string[];
  prestigeLevel: number;
  proBaristaUntilDay: number;
  incomeBoostUntil: string | null;
  rushUntilDay: number;
  rushMultiplier: number;
  rushCooldownUntilDay: number;
  dailyStreak: number;
  lastCheckinDate: string | null;
  dailyState: DailyQuestState;
  lastActiveAt: string;
  totalCupsSold: number;
  totalProfit: number;
}

function sanitizeDiscoveredRecipes(raw: string[] | null | undefined): string[] {
  const valid = new Set(COFFEE_MENUS.map((m) => m.id));
  const out = new Set<string>();
  for (const id of raw ?? []) {
    if (valid.has(id)) out.add(id);
  }
  return Array.from(out);
}

function isExactSignatureRecipe(recipe: Recipe, menuId: string): boolean {
  const menu = getCoffeeMenu(menuId);
  const ideal = recipe.mode === 'hot' ? menu.idealHot : menu.idealCold;
  return (
    recipe.coffee === ideal.coffee &&
    recipe.milk === ideal.milk &&
    recipe.sugar === ideal.sugar
  );
}

function getWibDateString(offsetDays = 0): string {
  const target = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target);
}

function createEmptyDailyState(date = getWibDateString()): DailyQuestState {
  return {
    date,
    cups: 0,
    taps: 0,
    upgrades: 0,
    claimedIds: [],
    bonusClaimed: false,
  };
}

function sanitizeDailyState(raw: Partial<DailyQuestState> | null | undefined): DailyQuestState {
  const today = getWibDateString();
  if (!raw || raw.date !== today) {
    return createEmptyDailyState(today);
  }
  return {
    date: today,
    cups: Math.max(0, Number(raw.cups ?? 0)),
    taps: Math.max(0, Number(raw.taps ?? 0)),
    upgrades: Math.max(0, Number(raw.upgrades ?? 0)),
    claimedIds: Array.isArray(raw.claimedIds) ? raw.claimedIds : [],
    bonusClaimed: Boolean(raw.bonusClaimed),
  };
}

const DEFAULT_SAVE: SaveState = {
  day: 1,
  beansBalance: 0,
  bcoinBalance: 150,
  reputation: 20,
  popularity: 15,
  locationId: 'residential',
  unlockedLocations: ['residential'],
  activeMenuId: 'kopi-klasik',
  discoveredRecipes: [],
  recipe: { mode: 'cold', coffee: 2, milk: 2, sugar: 2 },
  pricePerCup: 9,
  upgrades: [],
  upgradeLevels: {},
  branches: {},
  claimedTiers: [],
  claimedAchievements: [],
  prestigeLevel: 0,
  proBaristaUntilDay: 0,
  incomeBoostUntil: null,
  rushUntilDay: 0,
  rushMultiplier: 1,
  rushCooldownUntilDay: 0,
  dailyStreak: 0,
  lastCheckinDate: null,
  dailyState: createEmptyDailyState(),
  lastActiveAt: new Date().toISOString(),
  totalCupsSold: 0,
  totalProfit: 0,
};

function sanitizeLocationId(id: string | undefined): string {
  if (id && LOCATIONS.some((l) => l.id === id)) return id;
  if (id === 'roadside' || id === 'suburb') return 'smallstore';
  if (id === 'campus') return 'residential';
  if (id === 'station') return 'bigstore';
  return 'residential';
}

function sanitizeRecipe(raw: Partial<Recipe> | null | undefined): Recipe {
  return {
    mode: raw?.mode === 'hot' ? 'hot' : 'cold',
    coffee: Math.max(1, Number(raw?.coffee ?? DEFAULT_SAVE.recipe.coffee)),
    milk: Math.max(0, Number(raw?.milk ?? DEFAULT_SAVE.recipe.milk)),
    sugar: Math.max(0, Number(raw?.sugar ?? DEFAULT_SAVE.recipe.sugar)),
  };
}

function sanitizeUnlockedLocations(
  raw: string[] | null | undefined,
  currentLocationId: string
): string[] {
  const set = new Set<string>(['residential', currentLocationId]);
  for (const id of raw ?? []) {
    if (LOCATIONS.some((l) => l.id === id)) set.add(id);
  }
  return Array.from(set);
}

function sanitizeUpgradeLevels(
  rawLevels: Record<string, number> | null | undefined,
  legacyUpgrades: string[] | null | undefined
): Record<string, number> {
  const result: Record<string, number> = { ...(rawLevels ?? {}) };
  for (const id of legacyUpgrades ?? []) {
    if (!result[id] || result[id] < 1) {
      result[id] = 1;
    }
  }
  return result;
}

function getUpgradeLevel(s: SaveState, id: string): number {
  return Math.max(s.upgradeLevels?.[id] ?? 0, s.upgrades.includes(id) ? 1 : 0);
}

function getRecipeCostPerCup(recipe: Recipe, coolerLevel: number, extraHpp = 0): number {
  const rawCost = recipe.coffee * 1 + recipe.milk * 0.5 + recipe.sugar * 0.5 + 0.5 + extraHpp;
  const discountRate = Math.min(0.4, coolerLevel * 0.04);
  return Math.max(1, Math.round(rawCost * (1 - discountRate)));
}

function getRemainingSeconds(untilIso: string | null | undefined): number {
  if (!untilIso) return 0;
  const ms = Date.parse(untilIso);
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.ceil((ms - Date.now()) / 1000));
}

function computeSaveChecksum(payload: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const salted = `eskopi-v2:${payload}:sgun`;
  for (let i = 0; i < salted.length; i += 1) {
    const c = salted.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}`;
}

function writeSignedLocalSave(state: SaveState): boolean {
  try {
    const dataStr = JSON.stringify(state);
    const envelope = JSON.stringify({ data: state, sig: computeSaveChecksum(dataStr) });
    localStorage.setItem(LOCAL_SAVE_KEY, envelope);
    return true;
  } catch {
    return false;
  }
}

function readSignedLocalSave(): Partial<SaveState> | null {
  try {
    const raw = localStorage.getItem(LOCAL_SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data?: Partial<SaveState>; sig?: string } | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.sig !== 'string') {
      return null;
    }
    if (computeSaveChecksum(JSON.stringify(parsed.data)) !== parsed.sig) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function hasMeaningfulProgress(s: SaveState): boolean {
  return (
    s.totalCupsSold > 0 ||
    s.day > 1 ||
    s.bcoinBalance !== DEFAULT_SAVE.bcoinBalance ||
    s.upgrades.length > 0 ||
    Object.keys(s.branches).length > 0
  );
}

export function App() {
  const [save, setSave] = useState<SaveState>(() => {
    const parsed = readSignedLocalSave();
    if (parsed) {
      return {
        ...DEFAULT_SAVE,
        ...parsed,
        locationId: sanitizeLocationId(parsed.locationId),
        unlockedLocations: sanitizeUnlockedLocations(
          parsed.unlockedLocations,
          sanitizeLocationId(parsed.locationId)
        ),
        activeMenuId: String(parsed.activeMenuId ?? 'kopi-klasik'),
        discoveredRecipes: sanitizeDiscoveredRecipes(parsed.discoveredRecipes),
        recipe: sanitizeRecipe(parsed.recipe),
        upgradeLevels: sanitizeUpgradeLevels(parsed.upgradeLevels, parsed.upgrades),
        dailyState: sanitizeDailyState(parsed.dailyState),
      };
    }
    return DEFAULT_SAVE;
  });

  const [user, setUser] = useState<User | null>(null);
  const [username, setUsername] = useState<string | null>(null);

  const [prepTab, setPrepTab] = useState<PrepTab>('recipe');
  const [expSubTab, setExpSubTab] = useState<ExpansionSubTab>('upgrade');
  const [showVictoryModal, setShowVictoryModal] = useState(false);
  const [offlineReport, setOfflineReport] = useState<OfflineReport | null>(null);
  const [cloudConflict, setCloudConflict] = useState<{
    user: User;
    cloud: SaveState;
    local: SaveState;
  } | null>(null);

  const [weather, setWeather] = useState<WeatherInfo>(() => rollWeather());
  const [news, setNews] = useState<DailyNews>(() => rollDailyNews());
  const [daySec, setDaySec] = useState(0);
  const [bubbles, setBubbles] = useState<SimEventBubble[]>([]);

  // Active BEANS Boosters (dipulihkan dari DB / localStorage agar tahan refresh)
  const [incomeBoostSecLeft, setIncomeBoostSecLeft] = useState(() =>
    getRemainingSeconds(save.incomeBoostUntil)
  );

  // Modals
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [usernameModalOpen, setUsernameModalOpen] = useState(false);
  const [saweriaModalOpen, setSaweriaModalOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [beansConfirm, setBeansConfirm] = useState<BeansConfirmAction | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Refs for stable idle loop
  const saveRef = useRef(save);
  const weatherRef = useRef(weather);
  const newsRef = useRef(news);
  const incomeBoostRef = useRef(incomeBoostSecLeft);
  const userRef = useRef(user);

  useEffect(() => {
    saveRef.current = save;
    weatherRef.current = weather;
    newsRef.current = news;
    incomeBoostRef.current = incomeBoostSecLeft;
    userRef.current = user;
  }, [save, weather, news, incomeBoostSecLeft, user]);

  const branchFracRef = useRef(0);
  const bubbleIdRef = useRef(1);
  const offlineCheckedRef = useRef(false);
  const syncedUserIdRef = useRef<string | null>(null);
  const hasPendingCloudSaveRef = useRef(false);
  const localSaveFailedRef = useRef(false);

  useEffect(() => {
    if (!statusMsg) return;
    const t = window.setTimeout(() => setStatusMsg(null), 3200);
    return () => window.clearTimeout(t);
  }, [statusMsg]);

  const activeLocation = useMemo(
    () => LOCATIONS.find((l) => l.id === save.locationId) ?? LOCATIONS[0],
    [save.locationId]
  );
  const activeMenu = useMemo(() => getCoffeeMenu(save.activeMenuId), [save.activeMenuId]);
  const idealMenuPrice = Math.round(activeLocation.idealPrice * activeMenu.priceMultiplier);

  const serveMode: ServeMode = save.recipe.mode ?? 'cold';
  const hasProBarista = save.proBaristaUntilDay >= save.day;
  const proBaristaDaysLeft = hasProBarista ? save.proBaristaUntilDay - save.day + 1 : 0;
  const isRushActive = save.rushUntilDay >= save.day && save.rushMultiplier > 1;
  const activeRushMultiplier = isRushActive ? save.rushMultiplier : 1;
  const rushDaysLeft = isRushActive ? save.rushUntilDay - save.day + 1 : 0;
  const rushCooldownDaysLeft =
    save.rushCooldownUntilDay >= save.day ? save.rushCooldownUntilDay - save.day + 1 : 0;
  const rushBuyFactor =
    activeRushMultiplier === 4 ? 2.25 : activeRushMultiplier === 2 ? 1.5 : 1;
  const recipeEval = useMemo(
    () => evaluateRecipeScore(save.recipe, save.activeMenuId),
    [save.recipe, save.activeMenuId]
  );
  const rawWeatherDemand = useMemo(
    () => getWeatherDemandForMode(weather, serveMode),
    [weather, serveMode]
  );
  // Di Mall (indoor AC), pengaruh cuaca diredam 70% (sisa 30%) & trafik pejalan kaki tetap stabil 1.0x
  const effectiveWeatherDemand = useMemo(
    () =>
      activeLocation.id === 'mall'
        ? Math.round((1 + (rawWeatherDemand - 1) * 0.3) * 100) / 100
        : rawWeatherDemand,
    [activeLocation.id, rawWeatherDemand]
  );
  const todayWib = getWibDateString();
  const activeDaily = sanitizeDailyState(save.dailyState);
  const canClaimCheckin = save.lastCheckinDate !== todayWib;
  const yesterdayWib = getWibDateString(-1);
  const effectiveStreak =
    save.lastCheckinDate === todayWib || save.lastCheckinDate === yesterdayWib
      ? save.dailyStreak
      : 0;
  const nextCheckinDay = (effectiveStreak % 7) + 1;
  const dailyReadyCount =
    (canClaimCheckin ? 1 : 0) +
    DAILY_QUESTS.filter(
      (q) => activeDaily[q.id] >= q.target && !activeDaily.claimedIds.includes(q.id)
    ).length +
    (activeDaily.claimedIds.length === DAILY_QUESTS.length && !activeDaily.bonusClaimed ? 1 : 0);

  const coolerLevel = getUpgradeLevel(save, 'cooler');
  const espressoLevel = getUpgradeLevel(save, 'espresso');
  const promoLevel = getUpgradeLevel(save, 'promo');
  const canopyLevel = getUpgradeLevel(save, 'canopy');
  const effectiveTrafficMultiplier =
    (activeLocation.id === 'mall' ? 1 : weather.trafficMultiplier) * activeRushMultiplier;
  const buyInterestScore = useMemo(() => {
    const promoBonus = 1 + promoLevel * 0.1;
    const canopyBonus = 1 + canopyLevel * 0.05;
    const rushBonus = activeRushMultiplier === 4 ? 1.8 : activeRushMultiplier === 2 ? 1.35 : 1;
    return effectiveWeatherDemand * promoBonus * canopyBonus * rushBonus;
  }, [effectiveWeatherDemand, promoLevel, canopyLevel, activeRushMultiplier]);
  const signatureBonusMult = 1 + save.discoveredRecipes.length * 0.05;
  const cupCost = useMemo(
    () => getRecipeCostPerCup(save.recipe, coolerLevel, activeMenu.extraHpp),
    [save.recipe, coolerLevel, activeMenu.extraHpp]
  );
  const prestigeMultiplier = 1 + save.prestigeLevel * 0.5;
  const branchIncomePerMin = useMemo(
    () => Math.round(getTotalBranchIncomePerMin(save.branches) * prestigeMultiplier),
    [save.branches, prestigeMultiplier]
  );
  const ownedBranchCount = useMemo(
    () => Object.values(save.branches).filter((lvl) => lvl > 0).length,
    [save.branches]
  );

  // Persist locally with tamper-check signature
  useEffect(() => {
    localSaveFailedRef.current = !writeSignedLocalSave(save);
  }, [save]);

  const lastCloudSyncMsRef = useRef<number>(0);
  const rpcInFlightRef = useRef<boolean>(false);

  // Sync cloud save to `eskopi.saves`
  // `includeBeans` hanya `true` saat transaksi BEANS / init akun agar top-up Saweria tidak tertimpa auto-sync 60d
  const persistCloudSave = useCallback(
    async (
      next: SaveState,
      loggedUser: User | null,
      includeBeans = false,
      useLatestAfterWait = false
    ): Promise<boolean> => {
      if (!supabaseEskopi || !loggedUser) return false;
      const elapsedSinceLast = Date.now() - lastCloudSyncMsRef.current;
      if (elapsedSinceLast < 850) {
        await new Promise((r) => setTimeout(r, 850 - elapsedSinceLast));
      }
      const targetState = useLatestAfterWait ? saveRef.current : next;
      hasPendingCloudSaveRef.current = true;
      const payload = {
        day: targetState.day,
        bcoin_balance: targetState.bcoinBalance,
        reputation: targetState.reputation,
        popularity: targetState.popularity,
        location_id: targetState.locationId,
        unlocked_locations: targetState.unlockedLocations,
        active_menu_id: targetState.activeMenuId,
        discovered_recipes: targetState.discoveredRecipes,
        recipe: targetState.recipe,
        price_per_cup: targetState.pricePerCup,
        upgrades: targetState.upgrades,
        upgrade_levels: targetState.upgradeLevels,
        branches: targetState.branches,
        claimed_tiers: targetState.claimedTiers,
        claimed_achievements: targetState.claimedAchievements,
        prestige_level: targetState.prestigeLevel,
        pro_barista_until_day: targetState.proBaristaUntilDay,
        income_boost_until: targetState.incomeBoostUntil,
        rush_until_day: targetState.rushUntilDay,
        rush_multiplier: targetState.rushMultiplier,
        rush_cooldown_until_day: targetState.rushCooldownUntilDay,
        daily_streak: targetState.dailyStreak,
        last_checkin_date: targetState.lastCheckinDate,
        daily_state: targetState.dailyState,
        last_active_at: targetState.lastActiveAt,
        total_cups_sold: targetState.totalCupsSold,
        total_profit: targetState.totalProfit,
        updated_at: new Date().toISOString(),
      };

      const { error } = includeBeans
        ? await supabaseEskopi.from('saves').upsert(
            { user_id: loggedUser.id, beans_balance: targetState.beansBalance, ...payload },
            { onConflict: 'user_id' }
          )
        : await supabaseEskopi.from('saves').update(payload).eq('user_id', loggedUser.id);

      lastCloudSyncMsRef.current = Date.now();
      if (!error) {
        hasPendingCloudSaveRef.current = false;
        return true;
      }
      console.error('persistCloudSave failed:', error);
      return false;
    },
    []
  );

  const refreshCloudBeans = useCallback(async (loggedUser: User | null) => {
    if (!supabaseEskopi || !loggedUser) return;
    const { data } = await supabaseEskopi
      .from('saves')
      .select('beans_balance')
      .eq('user_id', loggedUser.id)
      .maybeSingle();
    if (data && typeof data.beans_balance === 'number') {
      const latestBeans = data.beans_balance;
      setSave((curr) =>
        curr.beansBalance === latestBeans ? curr : { ...curr, beansBalance: latestBeans }
      );
    }
  }, []);

  const applyOfflineProgress = useCallback((loaded: SaveState): SaveState => {
    const lastMs = Date.parse(loaded.lastActiveAt || '');
    if (!Number.isFinite(lastMs)) return { ...loaded, lastActiveAt: new Date().toISOString() };

    const rawElapsed = Math.floor((Date.now() - lastMs) / 1000);
    const canopyLvl = getUpgradeLevel(loaded, 'canopy');
    const maxOffline = (8 + canopyLvl * 0.5) * 3600;
    const elapsed = Math.min(maxOffline, Math.max(0, rawElapsed));

    if (elapsed < MIN_OFFLINE_POPUP_SEC) {
      return { ...loaded, lastActiveAt: new Date().toISOString() };
    }

    const loc = LOCATIONS.find((l) => l.id === loaded.locationId) ?? LOCATIONS[0];
    const menu = getCoffeeMenu(loaded.activeMenuId);
    const mult = 1 + (loaded.prestigeLevel ?? 0) * 0.5;
    const sigMult = 1 + sanitizeDiscoveredRecipes(loaded.discoveredRecipes).length * 0.05;
    const coolerLvl = getUpgradeLevel(loaded, 'cooler');
    const hpp = getRecipeCostPerCup(loaded.recipe, coolerLvl, menu.extraHpp);
    const fairPrice = Math.min(loaded.pricePerCup, Math.round(loc.idealPrice * menu.priceMultiplier * 1.15));
    const netPerCup = Math.max(1, Math.round(fairPrice * mult * sigMult) - hpp);
    const branchPerMin = getTotalBranchIncomePerMin(loaded.branches ?? {}) * mult;
    const shopPerMin = Math.max(4, Math.round(loc.baseCustomers * 0.35 * netPerCup));
    const bcoinEarned = Math.floor(((branchPerMin + shopPerMin) / 60) * elapsed * 0.45);
    const offlineCups = Math.floor(((loc.baseCustomers * 0.35) / 60) * elapsed * 0.45);

    if (bcoinEarned > 0) {
      setOfflineReport({ seconds: elapsed, bcoinEarned });
    }

    return {
      ...loaded,
      bcoinBalance: loaded.bcoinBalance + bcoinEarned,
      totalProfit: loaded.totalProfit + bcoinEarned,
      totalCupsSold: loaded.totalCupsSold + offlineCups,
      lastActiveAt: new Date().toISOString(),
    };
  }, []);

  const syncUserData = useCallback(
    async (loggedUser: User) => {
      if (!supabase || !supabaseEskopi) return;
      if (syncedUserIdRef.current === loggedUser.id) return;
      syncedUserIdRef.current = loggedUser.id;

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
          locationId: sanitizeLocationId(String(cloudSave.location_id ?? 'residential')),
          unlockedLocations: sanitizeUnlockedLocations(
            cloudSave.unlocked_locations as string[] | null | undefined,
            sanitizeLocationId(String(cloudSave.location_id ?? 'residential'))
          ),
          activeMenuId: String(cloudSave.active_menu_id ?? 'kopi-klasik'),
          discoveredRecipes: sanitizeDiscoveredRecipes(
            cloudSave.discovered_recipes as string[] | null | undefined
          ),
          recipe: sanitizeRecipe(cloudSave.recipe as Partial<Recipe>),
          pricePerCup: Number(cloudSave.price_per_cup ?? 9),
          upgrades: (cloudSave.upgrades as string[]) ?? [],
          upgradeLevels: sanitizeUpgradeLevels(
            cloudSave.upgrade_levels as Record<string, number>,
            (cloudSave.upgrades as string[]) ?? []
          ),
          branches: (cloudSave.branches as Record<string, number>) ?? {},
          claimedTiers: (cloudSave.claimed_tiers as number[]) ?? [],
          claimedAchievements: Array.isArray(cloudSave.claimed_achievements)
            ? (cloudSave.claimed_achievements as string[])
            : [],
          prestigeLevel: Number(cloudSave.prestige_level ?? 0),
          proBaristaUntilDay: Number(cloudSave.pro_barista_until_day ?? 0),
          incomeBoostUntil: cloudSave.income_boost_until ? String(cloudSave.income_boost_until) : null,
          rushUntilDay: Number(cloudSave.rush_until_day ?? 0),
          rushMultiplier: Number(cloudSave.rush_multiplier ?? 1),
          rushCooldownUntilDay: Number(cloudSave.rush_cooldown_until_day ?? 0),
          dailyStreak: Number(cloudSave.daily_streak ?? 0),
          lastCheckinDate: cloudSave.last_checkin_date ? String(cloudSave.last_checkin_date) : null,
          dailyState: sanitizeDailyState(cloudSave.daily_state as Partial<DailyQuestState>),
          lastActiveAt: String(cloudSave.last_active_at ?? cloudSave.updated_at ?? new Date().toISOString()),
          totalCupsSold: Number(cloudSave.total_cups_sold ?? 0),
          totalProfit: Number(cloudSave.total_profit ?? 0),
        };

        let lastUid: string | null = null;
        try {
          lastUid = localStorage.getItem(LAST_USER_KEY);
        } catch {
          // ignore
        }

        if (lastUid !== loggedUser.id && hasMeaningfulProgress(saveRef.current)) {
          setCloudConflict({
            user: loggedUser,
            cloud: loaded,
            local: { ...saveRef.current, lastActiveAt: new Date().toISOString() },
          });
          return;
        }

        const localMs = Date.parse(saveRef.current.lastActiveAt || '');
        const cloudMs = Date.parse(loaded.lastActiveAt || '');
        const useNewerLocal =
          lastUid === loggedUser.id &&
          Number.isFinite(localMs) &&
          (!Number.isFinite(cloudMs) || localMs > cloudMs);

        const baseState: SaveState = useNewerLocal
          ? {
              ...saveRef.current,
              beansBalance: loaded.beansBalance,
              prestigeLevel: loaded.prestigeLevel,
              claimedTiers: loaded.claimedTiers,
              claimedAchievements: loaded.claimedAchievements,
              proBaristaUntilDay: loaded.proBaristaUntilDay,
              incomeBoostUntil: loaded.incomeBoostUntil,
              dailyStreak: loaded.dailyStreak,
              lastCheckinDate: loaded.lastCheckinDate,
              unlockedLocations: loaded.unlockedLocations,
              upgrades: loaded.upgrades,
              upgradeLevels: loaded.upgradeLevels,
              branches: loaded.branches,
              locationId: loaded.unlockedLocations.includes(saveRef.current.locationId)
                ? saveRef.current.locationId
                : loaded.locationId,
            }
          : loaded;

        try {
          localStorage.setItem(LAST_USER_KEY, loggedUser.id);
        } catch {
          // ignore
        }
        const withOffline = applyOfflineProgress(baseState);
        setSave(withOffline);
        persistCloudSave(withOffline, loggedUser, false);
      } else {
        // User baru daftar: buat baris cloud awal dan sinkronkan dengan hasil sanitasi server
        const initialCloud: SaveState = {
          ...DEFAULT_SAVE,
          lastActiveAt: new Date().toISOString(),
        };
        try {
          localStorage.setItem(LAST_USER_KEY, loggedUser.id);
        } catch {
          // ignore
        }
        setSave(initialCloud);
        await persistCloudSave(initialCloud, loggedUser, true);
      }
    },
    [applyOfflineProgress, persistCloudSave]
  );

  useEffect(() => {
    if (!supabase) {
      if (!offlineCheckedRef.current) {
        offlineCheckedRef.current = true;
        setSave((prev) => applyOfflineProgress(prev));
      }
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      const current = data.session?.user ?? null;
      setUser(current);
      if (current) {
        syncUserData(current);
      } else if (!offlineCheckedRef.current) {
        offlineCheckedRef.current = true;
        setSave((prev) => applyOfflineProgress(prev));
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const current = session?.user ?? null;
      setUser(current);
      if (event === 'SIGNED_OUT' || !current) {
        syncedUserIdRef.current = null;
      } else {
        syncUserData(current);
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [applyOfflineProgress, syncUserData]);

  const serveIntervalSec = useMemo(() => {
    const newsBoost =
      news.targetLocationId === activeLocation.id && news.trafficBoost ? news.trafficBoost : 1;
    const promoBoost = 1 + promoLevel * 0.1;
    const espressoSpeed = 1 + espressoLevel * 0.12;
    const baseWeatherTraffic = activeLocation.id === 'mall' ? 1 : weather.trafficMultiplier;
    const demandScore =
      (activeLocation.baseCustomers / 22) *
      effectiveWeatherDemand *
      baseWeatherTraffic *
      newsBoost *
      promoBoost *
      espressoSpeed *
      rushBuyFactor;
    const minInterval = activeRushMultiplier === 4 ? 0.38 : 0.55;
    return Math.max(minInterval, Math.min(3.5, 2.5 / Math.max(0.4, demandScore)));
  }, [
    activeLocation.baseCustomers,
    activeLocation.id,
    effectiveWeatherDemand,
    weather.trafficMultiplier,
    news,
    promoLevel,
    espressoLevel,
    rushBuyFactor,
    activeRushMultiplier,
  ]);

  const activeIncomeBoostMult = incomeBoostSecLeft > 0 ? 2 : 1;
  const shopNetPerMin = useMemo(() => {
    const netPerCup = Math.max(
      1,
      Math.round(save.pricePerCup * prestigeMultiplier * activeIncomeBoostMult * signatureBonusMult) -
        cupCost
    );
    return Math.round((60 / serveIntervalSec) * netPerCup);
  }, [
    save.pricePerCup,
    prestigeMultiplier,
    activeIncomeBoostMult,
    signatureBonusMult,
    cupCost,
    serveIntervalSec,
  ]);
  const totalNetPerMin = shopNetPerMin + branchIncomePerMin * activeIncomeBoostMult;

  // Called by StandScene ONLY when an actual customer character is standing at slot 0
  const serveOneCustomer = useCallback(() => {
    const s = saveRef.current;
    const loc = LOCATIONS.find((l) => l.id === s.locationId) ?? LOCATIONS[0];
    const menu = getCoffeeMenu(s.activeMenuId);
    const mode: ServeMode = s.recipe.mode ?? 'cold';
    const incomeMult = incomeBoostRef.current > 0 ? 2 : 1;
    const mult = (1 + s.prestigeLevel * 0.5) * incomeMult;
    const espressoLvl = getUpgradeLevel(s, 'espresso');
    const canopyLvl = getUpgradeLevel(s, 'canopy');
    const coolerLvl = getUpgradeLevel(s, 'cooler');

    let earnedFromCup = 0;
    let cupSold = 0;
    let repDelta = 0;
    let popDelta = 0;

    const maxWilling =
      loc.idealPrice * menu.priceMultiplier * (1 + canopyLvl * 0.05) * (0.95 + s.reputation / 200);
    const priceOk = s.pricePerCup <= maxWilling * (0.95 + Math.random() * 0.4);
    const queueSkip = espressoLvl === 0 && Math.random() < 0.09;

    if (queueSkip) {
      repDelta = -0.2;
      setBubbles([{ id: bubbleIdRef.current++, text: '😠 Antrean Lama!', positive: false }]);
    } else if (!priceOk) {
      repDelta = -0.2;
      setBubbles([{ id: bubbleIdRef.current++, text: '😠 Kemahalan!', positive: false }]);
    } else {
      const hpp = getRecipeCostPerCup(s.recipe, coolerLvl, menu.extraHpp);
      const sigMult = 1 + sanitizeDiscoveredRecipes(s.discoveredRecipes).length * 0.05;
      const gross = Math.round(s.pricePerCup * mult * sigMult);
      earnedFromCup = Math.max(1, gross - hpp);
      cupSold = 1;
      const evalRes = evaluateRecipeScore(s.recipe, s.activeMenuId);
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

    setSave((curr) => {
      const ds = sanitizeDailyState(curr.dailyState);
      return {
        ...curr,
        bcoinBalance: Math.max(0, curr.bcoinBalance + earnedFromCup),
        reputation: Math.max(5, Math.min(100, Math.round((curr.reputation + repDelta) * 10) / 10)),
        popularity: Math.max(5, Math.min(100, Math.round((curr.popularity + popDelta) * 10) / 10)),
        totalCupsSold: curr.totalCupsSold + cupSold,
        totalProfit: curr.totalProfit + earnedFromCup,
        dailyState: cupSold > 0 ? { ...ds, cups: ds.cups + cupSold } : ds,
        lastActiveAt: new Date().toISOString(),
      };
    });
  }, []);

  const handleSceneTapRecord = useCallback(() => {
    setSave((curr) => {
      const ds = sanitizeDailyState(curr.dailyState);
      return {
        ...curr,
        dailyState: { ...ds, taps: ds.taps + 1 },
      };
    });
  }, []);

  // REAL-TIME IDLE GAME LOOP (1-second heartbeat for day cycle & branch passive income)
  useEffect(() => {
    let cloudSyncCounter = 0;

    const timer = window.setInterval(() => {
      const s = saveRef.current;
      const incomeMult = incomeBoostRef.current > 0 ? 2 : 1;
      const mult = (1 + s.prestigeLevel * 0.5) * incomeMult;

      // 1. BEANS booster timer (dihitung dari timestamp agar tidak hilang saat refresh)
      setIncomeBoostSecLeft(getRemainingSeconds(s.incomeBoostUntil));

      // 2. Day progression (every DAY_DURATION_SEC = 120s)
      setDaySec((prev) => {
        if (prev + 1 >= DAY_DURATION_SEC) {
          const nextW = rollWeather(weatherRef.current.id);
          const nextN = rollDailyNews();
          setWeather(nextW);
          setNews(nextN);

          setSave((curr) => {
            const currLoc = LOCATIONS.find((l) => l.id === curr.locationId) ?? LOCATIONS[0];
            const nextDay = curr.day + 1;
            let nextLocId = curr.locationId;
            let rent = currLoc.rent;
            if (curr.bcoinBalance < rent) {
              nextLocId = 'residential';
              rent = 0;
              setStatusMsg('BCoin kurang untuk sewa! Kedai pindah ke Komplek Warga.');
            } else {
              setStatusMsg(`Hari ${nextDay}: ${nextW.emoji} ${nextW.label}!`);
            }

            const hasBarista = curr.proBaristaUntilDay >= nextDay;
            const autoMode: ServeMode =
              nextW.id === 'rainy' || nextW.id === 'cloudy' ? 'hot' : 'cold';

            return {
              ...curr,
              day: nextDay,
              locationId: nextLocId,
              bcoinBalance: Math.max(0, curr.bcoinBalance - rent),
              rushMultiplier: curr.rushUntilDay >= nextDay ? curr.rushMultiplier : 1,
              recipe: hasBarista ? { ...curr.recipe, mode: autoMode } : curr.recipe,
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
      if (cloudSyncCounter % 5 === 0) {
        const snapshot = { ...saveRef.current, lastActiveAt: new Date().toISOString() };
        writeSignedLocalSave(snapshot);
      }
      if (cloudSyncCounter >= CLOUD_SYNC_INTERVAL_SEC) {
        cloudSyncCounter = 0;
        if (userRef.current) {
          persistCloudSave({ ...saveRef.current, lastActiveAt: new Date().toISOString() }, userRef.current);
        }
      }
    }, 1000);

    const flushActivity = () => {
      const snapshot = { ...saveRef.current, lastActiveAt: new Date().toISOString() };
      writeSignedLocalSave(snapshot);
      if (userRef.current) {
        persistCloudSave(snapshot, userRef.current);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flushActivity();
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const hasUnsaved =
        (userRef.current && hasPendingCloudSaveRef.current) || localSaveFailedRef.current;
      if (hasUnsaved) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    const handleFocus = () => {
      if (userRef.current) {
        refreshCloudBeans(userRef.current);
      }
    };

    window.addEventListener('pagehide', flushActivity);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', flushActivity);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [persistCloudSave, refreshCloudBeans]);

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

  const buyUpgrade = async (id: string) => {
    const upg = UPGRADES.find((u) => u.id === id);
    if (!upg) return;
    const currLvl = getUpgradeLevel(save, id);
    if (currLvl >= MAX_UPGRADE_LEVEL) return;
    const cost = getUpgradeCost(upg, currLvl);
    if (save.bcoinBalance < cost) {
      setStatusMsg(`BCoin tidak cukup! Butuh ${cost.toLocaleString()} BCoin.`);
      return;
    }

    if (user && supabaseEskopi) {
      if (rpcInFlightRef.current) return;
      rpcInFlightRef.current = true;
      try {
        const synced = await persistCloudSave(save, user, false, true);
        if (!synced) {
          setStatusMsg('Gagal menyinkronkan progres ke server. Coba lagi.');
          return;
        }
        const preBalance = saveRef.current.bcoinBalance;
        const { data, error } = await supabaseEskopi.rpc('buy_upgrade', { upgrade_id: id });
        lastCloudSyncMsRef.current = Date.now();
        if (error || !data) {
          setStatusMsg(error?.message || 'Gagal membeli upgrade.');
          return;
        }
        const res = data as {
          bcoin_balance: number;
          upgrades: string[];
          upgrade_levels: Record<string, number>;
          daily_state: DailyQuestState;
          next_level: number;
        };
        setSave((curr) => ({
          ...curr,
          bcoinBalance: Math.max(0, res.bcoin_balance + Math.max(0, curr.bcoinBalance - preBalance)),
          upgrades: res.upgrades,
          upgradeLevels: res.upgrade_levels,
          dailyState: sanitizeDailyState(res.daily_state),
        }));
        setStatusMsg(`${upg.emoji} ${upg.name} naik ke Lv.${res.next_level}!`);
      } finally {
        rpcInFlightRef.current = false;
      }
      return;
    }

    const nextLvl = currLvl + 1;
    const ds = sanitizeDailyState(save.dailyState);
    const next: SaveState = {
      ...save,
      bcoinBalance: save.bcoinBalance - cost,
      upgrades: save.upgrades.includes(id) ? save.upgrades : [...save.upgrades, id],
      upgradeLevels: { ...save.upgradeLevels, [id]: nextLvl },
      dailyState: { ...ds, upgrades: ds.upgrades + 1 },
    };
    setSave(next);
    setStatusMsg(`${upg.emoji} ${upg.name} naik ke Lv.${nextLvl}!`);
  };

  const buyBranch = async (branchId: string) => {
    const branch = BRANCHES.find((b) => b.id === branchId);
    if (!branch) return;
    if (!save.unlockedLocations.includes(branchId)) {
      const targetLoc = LOCATIONS.find((l) => l.id === branchId);
      setStatusMsg(`Unlock lokasi ${targetLoc?.name ?? branchId} dulu sebelum buka cabang!`);
      return;
    }
    const currLvl = save.branches[branchId] ?? 0;
    if (currLvl >= MAX_BRANCH_LEVEL) return;
    const cost = getBranchCost(branch, currLvl);
    if (save.bcoinBalance < cost) {
      setStatusMsg(`BCoin tidak cukup! Butuh ${cost.toLocaleString()} BCoin.`);
      return;
    }

    if (user && supabaseEskopi) {
      if (rpcInFlightRef.current) return;
      rpcInFlightRef.current = true;
      try {
        const synced = await persistCloudSave(save, user, false, true);
        if (!synced) {
          setStatusMsg('Gagal menyinkronkan progres ke server. Coba lagi.');
          return;
        }
        const preBalance = saveRef.current.bcoinBalance;
        const { data, error } = await supabaseEskopi.rpc('buy_branch', { branch_id: branchId });
        lastCloudSyncMsRef.current = Date.now();
        if (error || !data) {
          setStatusMsg(error?.message || 'Gagal membeli cabang.');
          return;
        }
        const res = data as {
          bcoin_balance: number;
          branches: Record<string, number>;
          daily_state: DailyQuestState;
          next_level: number;
        };
        setSave((curr) => ({
          ...curr,
          bcoinBalance: Math.max(0, res.bcoin_balance + Math.max(0, curr.bcoinBalance - preBalance)),
          branches: res.branches,
          dailyState: sanitizeDailyState(res.daily_state),
        }));
        setStatusMsg(
          res.next_level === 1
            ? `${branch.name} dibuka! (+${branch.incomePerMinPerLevel} BC/mnt)`
            : `${branch.name} naik ke Lv.${res.next_level}!`
        );
      } finally {
        rpcInFlightRef.current = false;
      }
      return;
    }

    const ds = sanitizeDailyState(save.dailyState);
    const next: SaveState = {
      ...save,
      bcoinBalance: save.bcoinBalance - cost,
      branches: { ...save.branches, [branchId]: currLvl + 1 },
      dailyState: { ...ds, upgrades: ds.upgrades + 1 },
    };
    setSave(next);
    setStatusMsg(
      currLvl === 0
        ? `${branch.name} dibuka! (+${branch.incomePerMinPerLevel} BC/mnt)`
        : `${branch.name} naik ke Lv.${currLvl + 1}!`
    );
  };

  const getTierReqBeans = (t: CareerTier) =>
    Math.round(t.reqBeans * (1 + save.prestigeLevel * 0.35));
  const getTierReqCups = (t: CareerTier) =>
    t.tier === 6 ? t.reqCups * (1 + save.prestigeLevel) : t.reqCups;
  const getTierRewardBeans = (t: CareerTier) => Math.round(t.rewardBeans * prestigeMultiplier);

  const isTierMet = (t: CareerTier) =>
    save.bcoinBalance >= getTierReqBeans(t) &&
    save.totalCupsSold >= getTierReqCups(t) &&
    save.upgrades.length >= t.reqUpgrades &&
    ownedBranchCount >= t.reqBranches &&
    save.reputation >= t.reqRep;

  const claimTier = async (t: CareerTier) => {
    if (save.claimedTiers.includes(t.tier) || !isTierMet(t)) return;

    if (user && supabaseEskopi) {
      if (rpcInFlightRef.current) return;
      rpcInFlightRef.current = true;
      try {
        const synced = await persistCloudSave(save, user, false, true);
        if (!synced) {
          setStatusMsg('Gagal menyinkronkan progres ke server. Coba lagi.');
          return;
        }
        const { data, error } = await supabaseEskopi.rpc('claim_tier', { tier_num: t.tier });
        lastCloudSyncMsRef.current = Date.now();
        if (error || !data) {
          setStatusMsg(error?.message || 'Gagal klaim tier karier.');
          return;
        }
        const res = data as {
          bcoin_balance: number;
          total_profit: number;
          claimed_tiers: number[];
          reward: number;
        };
        setSave((curr) => ({
          ...curr,
          bcoinBalance: Math.max(curr.bcoinBalance + res.reward, res.bcoin_balance),
          totalProfit: Math.max(curr.totalProfit + res.reward, res.total_profit),
          claimedTiers: res.claimed_tiers,
        }));
        setStatusMsg(`Target "${t.title}" tercapai! +${res.reward.toLocaleString()} BCoin!`);
        if (t.isEndGame) setShowVictoryModal(true);
      } finally {
        rpcInFlightRef.current = false;
      }
      return;
    }

    const reward = getTierRewardBeans(t);
    const next: SaveState = {
      ...save,
      bcoinBalance: save.bcoinBalance + reward,
      claimedTiers: [...save.claimedTiers, t.tier],
      totalProfit: save.totalProfit + reward,
    };
    setSave(next);
    setStatusMsg(`Target "${t.title}" tercapai! +${reward.toLocaleString()} BCoin!`);
    if (t.isEndGame) setShowVictoryModal(true);
  };

  const claimDailyCheckin = async () => {
    const today = getWibDateString();
    if (save.lastCheckinDate === today) return;

    if (user && supabaseEskopi) {
      if (rpcInFlightRef.current) return;
      rpcInFlightRef.current = true;
      try {
        const synced = await persistCloudSave(save, user, false, true);
        if (!synced) {
          setStatusMsg('Gagal menyinkronkan progres ke server. Coba lagi.');
          return;
        }
        const { data, error } = await supabaseEskopi.rpc('claim_daily_checkin');
        lastCloudSyncMsRef.current = Date.now();
        if (error || !data) {
          setStatusMsg(error?.message || 'Gagal klaim absen harian.');
          return;
        }
        const res = data as {
          beans_balance: number;
          bcoin_balance: number;
          daily_streak: number;
          last_checkin_date: string;
          bcoin_gain: number;
          beans_gain: number;
        };
        setSave((curr) => ({
          ...curr,
          beansBalance: res.beans_balance,
          bcoinBalance: Math.max(curr.bcoinBalance + res.bcoin_gain, res.bcoin_balance),
          dailyStreak: res.daily_streak,
          lastCheckinDate: res.last_checkin_date,
        }));
        setStatusMsg(
          res.beans_gain > 0
            ? `🎁 Absen Harian! +${res.bcoin_gain.toLocaleString()} BC & +${res.beans_gain} BEANS!`
            : `🎁 Absen Harian! +${res.bcoin_gain.toLocaleString()} BC!`
        );
      } finally {
        rpcInFlightRef.current = false;
      }
      return;
    }

    const reward = DAILY_STREAK_REWARDS[nextCheckinDay - 1];
    const bcoinGain = Math.round(reward.baseBcoin * activeLocation.level * prestigeMultiplier);
    const newStreak = effectiveStreak + 1;
    const next: SaveState = {
      ...save,
      bcoinBalance: save.bcoinBalance + bcoinGain,
      beansBalance: save.beansBalance + reward.beans,
      dailyStreak: newStreak,
      lastCheckinDate: today,
    };
    setSave(next);
    setStatusMsg(
      reward.beans > 0
        ? `🎁 Absen Hari ke-${nextCheckinDay}! +${bcoinGain.toLocaleString()} BC & +${reward.beans} BEANS!`
        : `🎁 Absen Hari ke-${nextCheckinDay}! +${bcoinGain.toLocaleString()} BC!`
    );
  };

  const claimDailyQuest = async (questId: 'cups' | 'taps' | 'upgrades') => {
    const q = DAILY_QUESTS.find((item) => item.id === questId);
    if (!q) return;
    const ds = sanitizeDailyState(save.dailyState);
    if (ds.claimedIds.includes(questId) || ds[questId] < q.target) return;

    if (user && supabaseEskopi) {
      if (rpcInFlightRef.current) return;
      rpcInFlightRef.current = true;
      try {
        const synced = await persistCloudSave(save, user, false, true);
        if (!synced) {
          setStatusMsg('Gagal menyinkronkan progres ke server. Coba lagi.');
          return;
        }
        const { data, error } = await supabaseEskopi.rpc('claim_daily_quest', { quest_id: questId });
        lastCloudSyncMsRef.current = Date.now();
        if (error || !data) {
          setStatusMsg(error?.message || 'Gagal klaim misi harian.');
          return;
        }
        const res = data as {
          bcoin_balance: number;
          total_profit: number;
          daily_state: DailyQuestState;
          bcoin_gain: number;
        };
        setSave((curr) => ({
          ...curr,
          bcoinBalance: Math.max(curr.bcoinBalance + res.bcoin_gain, res.bcoin_balance),
          totalProfit: Math.max(curr.totalProfit + res.bcoin_gain, res.total_profit),
          dailyState: sanitizeDailyState(res.daily_state),
        }));
        setStatusMsg(`✅ Misi Harian selesai! +${res.bcoin_gain.toLocaleString()} BC!`);
      } finally {
        rpcInFlightRef.current = false;
      }
      return;
    }

    const bcoinGain = Math.round(q.baseBcoin * activeLocation.level * prestigeMultiplier);
    const next: SaveState = {
      ...save,
      bcoinBalance: save.bcoinBalance + bcoinGain,
      totalProfit: save.totalProfit + bcoinGain,
      dailyState: { ...ds, claimedIds: [...ds.claimedIds, questId] },
    };
    setSave(next);
    setStatusMsg(`✅ Misi Harian selesai! +${bcoinGain.toLocaleString()} BC!`);
  };

  const claimDailyBonus = async () => {
    const ds = sanitizeDailyState(save.dailyState);
    if (ds.bonusClaimed || ds.claimedIds.length < DAILY_QUESTS.length) return;

    if (user && supabaseEskopi) {
      if (rpcInFlightRef.current) return;
      rpcInFlightRef.current = true;
      try {
        const synced = await persistCloudSave(save, user, false, true);
        if (!synced) {
          setStatusMsg('Gagal menyinkronkan progres ke server. Coba lagi.');
          return;
        }
        const { data, error } = await supabaseEskopi.rpc('claim_daily_bonus');
        lastCloudSyncMsRef.current = Date.now();
        if (error || !data) {
          setStatusMsg(error?.message || 'Gagal klaim bonus harian.');
          return;
        }
        const res = data as { beans_balance: number; daily_state: DailyQuestState };
        setSave((curr) => ({
          ...curr,
          beansBalance: res.beans_balance,
          dailyState: sanitizeDailyState(res.daily_state),
        }));
        setStatusMsg('💎 Bonus Sapu Bersih Harian: +2 BEANS!');
      } finally {
        rpcInFlightRef.current = false;
      }
      return;
    }

    const next: SaveState = {
      ...save,
      beansBalance: save.beansBalance + 2,
      dailyState: { ...ds, bonusClaimed: true },
    };
    setSave(next);
    setStatusMsg('💎 Bonus Sapu Bersih Harian: +2 BEANS!');
  };

  const isAchievementMet = (id: string): boolean => {
    switch (id) {
      case 'cups-10k':
        return save.totalCupsSold >= 10000;
      case 'cups-100k':
        return save.totalCupsSold >= 100000;
      case 'cups-1m':
        return save.totalCupsSold >= 1000000;
      case 'secret-all':
        return save.discoveredRecipes.length >= COFFEE_MENUS.length;
      case 'upgrade-all-max':
        return UPGRADES.every((u) => getUpgradeLevel(save, u.id) >= MAX_UPGRADE_LEVEL);
      case 'branch-all-max':
        return BRANCHES.every((b) => (save.branches[b.id] ?? 0) >= MAX_BRANCH_LEVEL);
      case 'prestige-1':
        return save.prestigeLevel >= 1;
      case 'prestige-5':
        return save.prestigeLevel >= 5;
      default:
        return false;
    }
  };

  const updateRecipeWithDiscovery = (nextRecipe: Recipe, nextMenuId?: string) => {
    setSave((s) => {
      const targetMenuId = nextMenuId ?? s.activeMenuId;
      const foundNow =
        s.totalCupsSold >= 10 &&
        isExactSignatureRecipe(nextRecipe, targetMenuId) &&
        !s.discoveredRecipes.includes(targetMenuId);
      if (foundNow) {
        const menuObj = getCoffeeMenu(targetMenuId);
        setStatusMsg(
          `🌟 Resep Rahasia "${menuObj.name}" ditemukan! Bonus permanen +5% laba!`
        );
      }
      return {
        ...s,
        activeMenuId: targetMenuId,
        recipe: nextRecipe,
        discoveredRecipes: foundNow
          ? [...s.discoveredRecipes, targetMenuId]
          : s.discoveredRecipes,
      };
    });
  };

  const careerReadyCount =
    CAREER_TIERS.filter((t) => !save.claimedTiers.includes(t.tier) && isTierMet(t)).length +
    ACHIEVEMENTS.filter((a) => !save.claimedAchievements.includes(a.id) && isAchievementMet(a.id))
      .length;
  const expansionReadyCount = dailyReadyCount + careerReadyCount;

  const claimAchievement = async (ach: AchievementDef) => {
    if (save.claimedAchievements.includes(ach.id) || !isAchievementMet(ach.id)) return;

    if (user && supabaseEskopi) {
      if (rpcInFlightRef.current) return;
      rpcInFlightRef.current = true;
      try {
        const synced = await persistCloudSave(save, user, false, true);
        if (!synced) {
          setStatusMsg('Gagal menyinkronkan progres ke server. Coba lagi.');
          return;
        }
        const { data, error } = await supabaseEskopi.rpc('claim_achievement', { ach_id: ach.id });
        lastCloudSyncMsRef.current = Date.now();
        if (error || !data) {
          setStatusMsg(error?.message || 'Gagal klaim prestasi.');
          return;
        }
        const res = data as { beans_balance: number; claimed_achievements: string[]; reward: number };
        setSave((curr) => ({
          ...curr,
          beansBalance: res.beans_balance,
          claimedAchievements: res.claimed_achievements,
        }));
        setStatusMsg(`🏅 Prestasi "${ach.title}" tercapai! +${res.reward} BEANS!`);
      } finally {
        rpcInFlightRef.current = false;
      }
      return;
    }

    const next: SaveState = {
      ...save,
      beansBalance: save.beansBalance + ach.rewardBeans,
      claimedAchievements: [...save.claimedAchievements, ach.id],
    };
    setSave(next);
    setStatusMsg(`🏅 Prestasi "${ach.title}" tercapai! +${ach.rewardBeans} BEANS!`);
  };

  const handlePrestige = async () => {
    if (!save.claimedTiers.includes(6)) return;

    if (user && supabaseEskopi) {
      if (rpcInFlightRef.current) return;
      rpcInFlightRef.current = true;
      try {
        const synced = await persistCloudSave(save, user, false, true);
        if (!synced) {
          setStatusMsg('Gagal menyinkronkan progres ke server. Coba lagi.');
          return;
        }
        const { data, error } = await supabaseEskopi.rpc('perform_prestige');
        lastCloudSyncMsRef.current = Date.now();
        if (error || !data) {
          setStatusMsg(error?.message || 'Gagal melakukan Prestige.');
          return;
        }
        const res = data as {
          prestige_level: number;
          day: number;
          bcoin_balance: number;
          pro_barista_until_day: number;
          rush_until_day: number;
          rush_multiplier: number;
        };
        setSave((curr) => ({
          ...DEFAULT_SAVE,
          beansBalance: curr.beansBalance,
          discoveredRecipes: curr.discoveredRecipes,
          claimedAchievements: curr.claimedAchievements,
          dailyStreak: curr.dailyStreak,
          lastCheckinDate: curr.lastCheckinDate,
          dailyState: curr.dailyState,
          proBaristaUntilDay: res.pro_barista_until_day,
          rushUntilDay: res.rush_until_day,
          rushMultiplier: res.rush_multiplier,
          incomeBoostUntil: curr.incomeBoostUntil,
          prestigeLevel: res.prestige_level,
          day: res.day,
          bcoinBalance: res.bcoin_balance,
          totalCupsSold: curr.totalCupsSold,
          totalProfit: curr.totalProfit,
          lastActiveAt: new Date().toISOString(),
        }));
        setShowVictoryModal(false);
        setStatusMsg(`Prestige Lv.${res.prestige_level}! Bonus Permanen +${res.prestige_level * 50}% BCoin!`);
      } finally {
        rpcInFlightRef.current = false;
      }
      return;
    }

    const remainingProDays = save.proBaristaUntilDay >= save.day ? save.proBaristaUntilDay - save.day : -1;
    const remainingRushDays =
      isRushActive && save.rushMultiplier === 4 ? save.rushUntilDay - save.day : -1;
    const next: SaveState = {
      ...DEFAULT_SAVE,
      beansBalance: save.beansBalance,
      discoveredRecipes: save.discoveredRecipes,
      claimedAchievements: save.claimedAchievements,
      dailyStreak: save.dailyStreak,
      lastCheckinDate: save.lastCheckinDate,
      dailyState: save.dailyState,
      proBaristaUntilDay: remainingProDays >= 0 ? 1 + remainingProDays : 0,
      rushUntilDay: remainingRushDays >= 0 ? 1 + remainingRushDays : 0,
      rushMultiplier: remainingRushDays >= 0 ? 4 : 1,
      incomeBoostUntil: save.incomeBoostUntil,
      prestigeLevel: save.prestigeLevel + 1,
      totalCupsSold: save.totalCupsSold,
      totalProfit: save.totalProfit,
      lastActiveAt: new Date().toISOString(),
    };
    setSave(next);
    setShowVictoryModal(false);
    setStatusMsg(`Prestige Lv.${next.prestigeLevel}! Bonus Permanen +${next.prestigeLevel * 50}% BCoin!`);
  };

  const runSpendBeansRpc = async (
    actionType: 'convert' | 'income_boost' | 'mega_rush' | 'pro_barista',
    amount = 0
  ): Promise<boolean> => {
    if (!user || !supabaseEskopi || rpcInFlightRef.current) return false;
    rpcInFlightRef.current = true;
    try {
      const synced = await persistCloudSave(save, user, false, true);
      if (!synced) {
        setStatusMsg('Gagal menyinkronkan progres ke server. Coba lagi.');
        return false;
      }
      const { data, error } = await supabaseEskopi.rpc('spend_beans', {
        action_type: actionType,
        amount,
      });
      lastCloudSyncMsRef.current = Date.now();
      if (error || !data) {
        setStatusMsg(error?.message || 'Transaksi BEANS gagal diproses server.');
        return false;
      }
      const res = data as {
        beans_balance: number;
        bcoin_balance: number;
        income_boost_until: string | null;
        rush_until_day: number;
        rush_multiplier: number;
        pro_barista_until_day: number;
      };
      setSave((curr) => ({
        ...curr,
        beansBalance: res.beans_balance,
        bcoinBalance: Math.max(curr.bcoinBalance, res.bcoin_balance),
        incomeBoostUntil: res.income_boost_until,
        rushUntilDay: res.rush_until_day,
        rushMultiplier: res.rush_multiplier,
        proBaristaUntilDay: res.pro_barista_until_day,
      }));
      if (res.income_boost_until) {
        setIncomeBoostSecLeft(getRemainingSeconds(res.income_boost_until));
      }
      return true;
    } finally {
      rpcInFlightRef.current = false;
    }
  };

  const effectiveBeansToBcoinRate = Math.round(
    BEANS_TO_BCOIN_BASE_RATE * (LOCATION_CONVERT_SCALE[save.locationId] ?? 1) * prestigeMultiplier
  );

  const convertBeansToBCoin = async (beansCost: number) => {
    if (beansCost <= 0 || save.beansBalance < beansCost) {
      setStatusMsg('BEANS tidak cukup! Top-up dulu lewat Saweria.');
      if (user) setSaweriaModalOpen(true);
      return;
    }
    const bcoinGained = beansCost * effectiveBeansToBcoinRate;
    if (user && supabaseEskopi) {
      const ok = await runSpendBeansRpc('convert', beansCost);
      if (ok) {
        setStatusMsg(`💎 ${beansCost} BEANS ditukar jadi +${bcoinGained.toLocaleString()} BCoin!`);
      }
      return;
    }
    const next: SaveState = {
      ...save,
      beansBalance: save.beansBalance - beansCost,
      bcoinBalance: save.bcoinBalance + bcoinGained,
    };
    setSave(next);
    setStatusMsg(`💎 ${beansCost} BEANS ditukar jadi +${bcoinGained.toLocaleString()} BCoin!`);
  };

  const buyIncomeBoost = async () => {
    if (getRemainingSeconds(save.incomeBoostUntil) > 0) {
      setStatusMsg('⚡ Turbo Pendapatan 2x masih aktif! Tidak dapat ditumpuk.');
      return;
    }
    if (save.beansBalance < INCOME_BOOST_COST_BEANS) {
      setStatusMsg('BEANS tidak cukup untuk Turbo 2x!');
      if (user) setSaweriaModalOpen(true);
      return;
    }
    if (user && supabaseEskopi) {
      const ok = await runSpendBeansRpc('income_boost', 0);
      if (ok) {
        setStatusMsg('⚡ Turbo Pendapatan 2x aktif selama 5 menit!');
      }
      return;
    }
    const until = new Date(Date.now() + INCOME_BOOST_DURATION_SEC * 1000).toISOString();
    const next: SaveState = {
      ...save,
      beansBalance: save.beansBalance - INCOME_BOOST_COST_BEANS,
      incomeBoostUntil: until,
    };
    setSave(next);
    setIncomeBoostSecLeft(INCOME_BOOST_DURATION_SEC);
    setStatusMsg('⚡ Turbo Pendapatan 2x aktif selama 5 menit!');
  };

  const buyMegaRush = async () => {
    if (isRushActive) {
      setStatusMsg('🔥 Rush Hour masih aktif! Hanya boleh aktif satu dalam satu waktu.');
      return;
    }
    if (save.beansBalance < MEGA_RUSH_COST_BEANS) {
      setStatusMsg('BEANS tidak cukup untuk Mega Rush Hour 4x!');
      if (user) setSaweriaModalOpen(true);
      return;
    }
    if (user && supabaseEskopi) {
      const ok = await runSpendBeansRpc('mega_rush', 0);
      if (ok) {
        setStatusMsg(`💎 Mega Rush Hour 4x Trafik aktif selama ${MEGA_RUSH_DAYS} hari game!`);
      }
      return;
    }
    const untilDay = save.day + MEGA_RUSH_DAYS - 1;
    const next: SaveState = {
      ...save,
      beansBalance: save.beansBalance - MEGA_RUSH_COST_BEANS,
      rushUntilDay: untilDay,
      rushMultiplier: 4,
    };
    setSave(next);
    setStatusMsg(`💎 Mega Rush Hour 4x Trafik aktif selama ${MEGA_RUSH_DAYS} hari game!`);
  };

  const buyProBarista = async () => {
    if (save.proBaristaUntilDay >= save.day) {
      setStatusMsg('👨‍🍳 Barista Profesional masih aktif! Tidak dapat ditumpuk.');
      return;
    }
    if (save.beansBalance < PRO_BARISTA_COST_BEANS) {
      setStatusMsg('BEANS tidak cukup untuk hire Barista Profesional!');
      if (user) setSaweriaModalOpen(true);
      return;
    }
    const autoMode: ServeMode =
      weather.id === 'rainy' || weather.id === 'cloudy' ? 'hot' : 'cold';
    if (user && supabaseEskopi) {
      const ok = await runSpendBeansRpc('pro_barista', 0);
      if (ok) {
        updateRecipeWithDiscovery({ ...save.recipe, mode: autoMode });
        setStatusMsg(`👨‍🍳 Barista Profesional aktif untuk ${PRO_BARISTA_DAYS} hari game!`);
      }
      return;
    }
    const untilDay = save.day + PRO_BARISTA_DAYS - 1;
    const next: SaveState = {
      ...save,
      beansBalance: save.beansBalance - PRO_BARISTA_COST_BEANS,
      proBaristaUntilDay: untilDay,
      recipe: { ...save.recipe, mode: autoMode },
    };
    setSave(next);
    setStatusMsg(`👨‍🍳 Barista Profesional aktif untuk ${PRO_BARISTA_DAYS} hari game!`);
  };

  const requestConvertBeansConfirm = (amt: number) => {
    setBeansConfirm({
      title: `🪙 TUKAR ${amt} BEANS`,
      description: `Menukarkan ${amt} BEANS menjadi ${(amt * effectiveBeansToBcoinRate).toLocaleString()} BCoin untuk modal kedai.`,
      effectText: `+${(amt * effectiveBeansToBcoinRate).toLocaleString()} BCoin langsung masuk ke saldo kedai`,
      costBeans: amt,
      onConfirm: () => convertBeansToBCoin(amt),
    });
  };

  const requestIncomeBoostConfirm = () => {
    if (getRemainingSeconds(save.incomeBoostUntil) > 0) {
      setStatusMsg('⚡ Turbo Pendapatan 2x masih aktif! Tidak dapat ditumpuk.');
      return;
    }
    setBeansConfirm({
      title: '⚡ TURBO PENDAPATAN 2X',
      description: 'Mengaktifkan pengganda pendapatan untuk seluruh penjualan kedai dan pasif cabang.',
      effectText: '2x pendapatan penjualan & pasif cabang selama 5 menit (tahan refresh)',
      costBeans: INCOME_BOOST_COST_BEANS,
      onConfirm: buyIncomeBoost,
    });
  };

  const requestMegaRushConfirm = () => {
    if (isRushActive) {
      setStatusMsg('🔥 Rush Hour masih aktif! Hanya boleh aktif satu dalam satu waktu.');
      return;
    }
    setBeansConfirm({
      title: '💎 MEGA RUSH HOUR 4X TRAFIK',
      description: `Mengaktifkan lonjakan keramaian selama ${MEGA_RUSH_DAYS} hari game tanpa memicu cooldown gratis.`,
      effectText: `4x pejalan kaki & +125% kecepatan pembeli selama ${MEGA_RUSH_DAYS} hari game`,
      costBeans: MEGA_RUSH_COST_BEANS,
      onConfirm: buyMegaRush,
    });
  };

  const requestProBaristaConfirm = () => {
    if (save.proBaristaUntilDay >= save.day) {
      setStatusMsg('👨‍🍳 Barista Profesional masih aktif! Tidak dapat ditumpuk.');
      return;
    }
    setBeansConfirm({
      title: '👨‍🍳 HIRE BARISTA PROFESIONAL',
      description: 'Mempekerjakan Barista Profesional agar sajian Es Kopi / Kopi Panas otomatis mengikuti cuaca.',
      effectText: `Otomatis atur Hot/Cold setiap pergantian hari selama ${PRO_BARISTA_DAYS} hari game`,
      costBeans: PRO_BARISTA_COST_BEANS,
      onConfirm: buyProBarista,
    });
  };

  const triggerRushHour = () => {
    if (isRushActive || rushCooldownDaysLeft > 0) return;
    const untilDay = save.day + RUSH_FREE_DAYS - 1;
    const cooldownUntilDay = untilDay + RUSH_FREE_COOLDOWN_DAYS;
    const next: SaveState = {
      ...save,
      rushUntilDay: untilDay,
      rushMultiplier: 2,
      rushCooldownUntilDay: cooldownUntilDay,
    };
    setSave(next);
    persistCloudSave(next, user);
    setStatusMsg(`🔥 Rush Hour 2x Pembeli aktif (${RUSH_FREE_DAYS} hari • CD ${RUSH_FREE_COOLDOWN_DAYS} hari)!`);
  };

  const unlockLocation = async (locId: string) => {
    const loc = LOCATIONS.find((l) => l.id === locId);
    if (!loc || save.unlockedLocations.includes(locId)) return;
    if (save.reputation < loc.reqRep) {
      setStatusMsg(`Reputasi minimal ${loc.reqRep}% untuk membuka ${loc.name}!`);
      return;
    }
    if (save.totalCupsSold < loc.reqCups) {
      setStatusMsg(`Penjualan minimal ${loc.reqCups.toLocaleString()} gelas untuk membuka ${loc.name}!`);
      return;
    }
    const totalUpfront = loc.unlockCost + loc.rent;
    if (save.bcoinBalance < totalUpfront) {
      setStatusMsg(
        `Butuh ${totalUpfront.toLocaleString()} BCoin (Izin ${loc.unlockCost.toLocaleString()} + Sewa ${loc.rent})!`
      );
      return;
    }

    if (user && supabaseEskopi) {
      if (rpcInFlightRef.current) return;
      rpcInFlightRef.current = true;
      try {
        const synced = await persistCloudSave(save, user, false, true);
        if (!synced) {
          setStatusMsg('Gagal menyinkronkan progres ke server. Coba lagi.');
          return;
        }
        const preBalance = saveRef.current.bcoinBalance;
        const { data, error } = await supabaseEskopi.rpc('unlock_location', { loc_id: locId });
        lastCloudSyncMsRef.current = Date.now();
        if (error || !data) {
          setStatusMsg(error?.message || 'Gagal membuka lokasi baru.');
          return;
        }
        const res = data as {
          bcoin_balance: number;
          location_id: string;
          unlocked_locations: string[];
        };
        setSave((curr) => ({
          ...curr,
          bcoinBalance: Math.max(0, res.bcoin_balance + Math.max(0, curr.bcoinBalance - preBalance)),
          locationId: res.location_id,
          unlockedLocations: res.unlocked_locations,
        }));
        setStatusMsg(`${loc.emoji} ${loc.name} berhasil dibuka & disewa!`);
      } finally {
        rpcInFlightRef.current = false;
      }
      return;
    }

    const next: SaveState = {
      ...save,
      bcoinBalance: save.bcoinBalance - totalUpfront,
      locationId: loc.id,
      unlockedLocations: [...save.unlockedLocations, loc.id],
    };
    setSave(next);
    setStatusMsg(`${loc.emoji} ${loc.name} berhasil dibuka & disewa!`);
  };

  const moveToLocation = (locId: string) => {
    if (save.locationId === locId) return;
    const loc = LOCATIONS.find((l) => l.id === locId);
    if (!loc) return;
    if (!save.unlockedLocations.includes(locId)) {
      unlockLocation(locId);
      return;
    }
    if (save.bcoinBalance < loc.rent) {
      setStatusMsg(`BCoin tidak cukup untuk sewa di muka (${loc.rent.toLocaleString()} BC)!`);
      return;
    }
    const next: SaveState = {
      ...save,
      bcoinBalance: save.bcoinBalance - loc.rent,
      locationId: loc.id,
    };
    setSave(next);
    persistCloudSave(next, user);
    setStatusMsg(
      loc.rent === 0
        ? `Pindah ke ${loc.emoji} ${loc.name} (Gratis).`
        : `Pindah ke ${loc.emoji} ${loc.name} (-${loc.rent} BC sewa di muka).`
    );
  };

  const handleLogout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    syncedUserIdRef.current = null;
    try {
      localStorage.removeItem(LAST_USER_KEY);
    } catch {
      // ignore
    }
    setUser(null);
    setUsername(null);
    setStatusMsg('Keluar berhasil (mode tamu).');
  };

  const resolveCloudConflict = async (choice: 'cloud' | 'local') => {
    if (!cloudConflict) return;
    const { user: loggedUser, cloud, local } = cloudConflict;
    try {
      localStorage.setItem(LAST_USER_KEY, loggedUser.id);
    } catch {
      // ignore
    }
    if (choice === 'cloud') {
      const withOffline = applyOfflineProgress(cloud);
      setSave(withOffline);
      await persistCloudSave(withOffline, loggedUser, false);
      setStatusMsg('Menggunakan progres Cloud (DB).');
    } else {
      // Pertahankan seluruh kolom yang dilindungi server dari Cloud agar client & DB tetap sinkron
      const mergedLocal: SaveState = {
        ...local,
        beansBalance: cloud.beansBalance,
        prestigeLevel: cloud.prestigeLevel,
        claimedTiers: cloud.claimedTiers,
        claimedAchievements: cloud.claimedAchievements,
        proBaristaUntilDay: cloud.proBaristaUntilDay,
        incomeBoostUntil: cloud.incomeBoostUntil,
        dailyStreak: cloud.dailyStreak,
        lastCheckinDate: cloud.lastCheckinDate,
        unlockedLocations: cloud.unlockedLocations,
        upgrades: cloud.upgrades,
        upgradeLevels: cloud.upgradeLevels,
        branches: cloud.branches,
        locationId: cloud.unlockedLocations.includes(local.locationId)
          ? local.locationId
          : cloud.locationId,
        lastActiveAt: new Date().toISOString(),
      };
      const synced = await persistCloudSave(mergedLocal, loggedUser, false);
      if (!synced) {
        const fallbackCloud = applyOfflineProgress(cloud);
        setSave(fallbackCloud);
        setStatusMsg('Progres lokal melebihi batas validasi server; kembali ke progres Cloud.');
      } else {
        setSave(mergedLocal);
        setStatusMsg('Progres lokal disimpan ke Cloud!');
      }
    }
    setCloudConflict(null);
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
          upgradeLevels={save.upgradeLevels}
          isSelling={true}
          progress={(daySec / DAY_DURATION_SEC) * 100}
          bubbles={bubbles}
          serveIntervalSec={serveIntervalSec}
          trafficMultiplier={effectiveTrafficMultiplier}
          buyInterestScore={buyInterestScore}
          onServeCustomer={serveOneCustomer}
          onSceneTap={handleSceneTapRecord}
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

            {(incomeBoostSecLeft > 0 || ownedBranchCount > 0 || totalNetPerMin > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="pixel-panel flex w-fit items-center gap-1 bg-[#1a1412]/95 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  <span>📈 ~{totalNetPerMin.toLocaleString()} BC/mnt</span>
                </div>

                {incomeBoostSecLeft > 0 && (
                  <div className="pixel-panel flex w-fit items-center gap-1 bg-purple-950/95 px-2 py-0.5 text-[10px] font-bold text-purple-200">
                    <Zap className="h-3 w-3 text-amber-300" />
                    <span>2x ({incomeBoostSecLeft}d)</span>
                  </div>
                )}

                {ownedBranchCount > 0 && (
                  <div className="pixel-panel flex w-fit items-center gap-1 bg-[#1a1412]/95 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    <span>🏪 {ownedBranchCount}</span>
                  </div>
                )}
              </div>
            )}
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
          {prepTab === 'recipe' && (
            <div className="mx-auto max-w-md space-y-2.5">
              {/* Varian Menu Kopi */}
              <div className="pixel-panel bg-[#2a201b] p-3">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-bold text-white">📋 Varian Menu Kopi</span>
                  <span className="text-[10px] text-amber-300">
                    {activeMenu.emoji} {activeMenu.name} ({activeMenu.priceMultiplier}x harga)
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {COFFEE_MENUS.map((m) => {
                    const unlocked = save.unlockedLocations.includes(m.unlockLocationId);
                    const isSelected = save.activeMenuId === m.id;
                    const reqLoc = LOCATIONS.find((l) => l.id === m.unlockLocationId);
                    return (
                      <button
                        key={m.id}
                        disabled={!unlocked}
                        onClick={() => updateRecipeWithDiscovery(save.recipe, m.id)}
                        className={`pixel-panel px-2.5 py-2 text-left transition ${
                          isSelected
                            ? 'border-amber-400 bg-amber-500/20 text-white'
                            : unlocked
                              ? 'bg-[#1a1412] text-slate-200 hover:bg-[#241b17]'
                              : 'bg-[#140f0d] text-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold">
                            {m.emoji} {m.name}
                          </span>
                          <span className="text-[10px] font-bold text-emerald-300">
                            {m.priceMultiplier}x
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          {unlocked
                            ? m.description
                            : `🔒 Unlock ${reqLoc?.name ?? m.unlockLocationId} dulu`}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Hot vs Cold Mode + Barista Pro */}
              <div className="pixel-panel bg-[#2a201b] p-3">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-bold text-white">
                    Sajian ({Math.round(effectiveWeatherDemand * 100)}% minat)
                  </span>
                  {hasProBarista ? (
                    <span className="pixel-panel bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                      👨‍🍳 Barista Pro ({proBaristaDaysLeft} hari)
                    </span>
                  ) : (
                    <button
                      onClick={requestProBaristaConfirm}
                      className="pixel-btn bg-[#1a1412] px-2 py-0.5 text-[10px] font-bold text-amber-300 hover:bg-amber-500/20"
                    >
                      👨‍🍳 Hire Barista Pro
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() =>
                      updateRecipeWithDiscovery({ ...save.recipe, mode: 'cold' })
                    }
                    className={`pixel-panel px-3 py-2 text-left ${
                      serveMode === 'cold' ? 'border-cyan-400 bg-cyan-500/20 text-white' : 'bg-[#1a1412] text-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold">🧊 Es Kopi</p>
                    <p className="text-[10px] text-slate-300">Laris saat Panas</p>
                  </button>
                  <button
                    onClick={() =>
                      updateRecipeWithDiscovery({ ...save.recipe, mode: 'hot' })
                    }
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
                <div>
                  <span className="text-slate-300">Kualitas Racikan: </span>
                  <strong className="text-amber-300">{recipeEval.label}</strong>
                </div>
                <span className="text-[11px] font-bold text-emerald-300">
                  📈 ~{totalNetPerMin.toLocaleString()} BC/mnt
                </span>
              </div>

              {/* Koleksi Resep Rahasia */}
              <div className="pixel-panel bg-[#2a201b] px-3 py-2">
                <div className="mb-1.5 flex items-center justify-between text-[11px]">
                  <span className="font-bold text-amber-200">
                    🌟 Resep Rahasia ({save.discoveredRecipes.length}/{COFFEE_MENUS.length})
                  </span>
                  <span className="font-bold text-emerald-300">
                    +{save.discoveredRecipes.length * 5}% Laba Permanen
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {COFFEE_MENUS.map((m) => {
                    const found = save.discoveredRecipes.includes(m.id);
                    return (
                      <span
                        key={m.id}
                        className={`pixel-panel px-2 py-0.5 text-[10px] font-bold ${
                          found
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'bg-[#140f0d] text-slate-500'
                        }`}
                      >
                        {found ? `${m.emoji} ${m.name}` : '❓ ???'}
                      </span>
                    );
                  })}
                </div>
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
                        updateRecipeWithDiscovery({
                          ...save.recipe,
                          [r.key]: Math.max(r.min, save.recipe[r.key] - 1),
                        })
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
                        updateRecipeWithDiscovery({
                          ...save.recipe,
                          [r.key]: Math.min(r.max, save.recipe[r.key] + 1),
                        })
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
                    Saran {activeMenu.name}: ~{idealMenuPrice} BC • HPP {cupCost} BC
                    {coolerLevel > 0 ? ` (-${coolerLevel * 4}%)` : ''}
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
                    onClick={() => setSave((s) => ({ ...s, pricePerCup: Math.min(120, s.pricePerCup + 1) }))}
                    className="pixel-btn h-8 w-8 bg-[#1a1412] font-bold text-white"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          )}

          {prepTab === 'location' && (
            <div className="mx-auto max-w-2xl space-y-2.5">
              <div className="pixel-panel grid grid-cols-3 gap-2 bg-[#2a201b] p-2.5 text-[10px]">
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
                <div className="flex flex-col justify-center text-right">
                  <span className="text-slate-300">Terjual Tercatat</span>
                  <strong className="text-xs text-amber-300">
                    {save.totalCupsSold.toLocaleString()} gelas
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {LOCATIONS.map((loc) => {
                  const isCurrent = save.locationId === loc.id;
                  const unlocked = save.unlockedLocations.includes(loc.id);
                  const repOk = save.reputation >= loc.reqRep;
                  const cupsOk = save.totalCupsSold >= loc.reqCups;
                  const canUnlock =
                    repOk && cupsOk && save.bcoinBalance >= loc.unlockCost + loc.rent;

                  return (
                    <div
                      key={loc.id}
                      className={`pixel-panel flex items-center justify-between gap-2 p-3 ${
                        isCurrent ? 'border-amber-400 bg-amber-950/35' : 'bg-[#2a201b]'
                      }`}
                    >
                      <div className="min-w-0 pr-1">
                        <p className="text-xs font-bold text-white">
                          {loc.emoji} {loc.name}{' '}
                          <span className="text-[10px] text-amber-300">
                            {loc.rent === 0 ? '(Gratis)' : `(${loc.rent} BC/hari)`}
                          </span>
                        </p>
                        {unlocked ? (
                          <p className="mt-0.5 text-[10px] text-slate-300">{loc.description}</p>
                        ) : (
                          <p className="mt-0.5 text-[10px] text-slate-300">
                            Syarat:{' '}
                            <span className={repOk ? 'text-emerald-300' : 'text-rose-300'}>
                              Rep {loc.reqRep}%
                            </span>{' '}
                            •{' '}
                            <span className={cupsOk ? 'text-emerald-300' : 'text-rose-300'}>
                              {loc.reqCups.toLocaleString()} gelas
                            </span>{' '}
                            • Izin {loc.unlockCost.toLocaleString()} BC
                          </p>
                        )}
                      </div>

                      {isCurrent ? (
                        <span className="pixel-panel shrink-0 bg-amber-400 px-2.5 py-1.5 text-[10px] font-bold text-slate-950">
                          Aktif
                        </span>
                      ) : unlocked ? (
                        <button
                          onClick={() => moveToLocation(loc.id)}
                          className="pixel-btn shrink-0 bg-emerald-400 px-2.5 py-1.5 text-[10px] font-bold text-slate-950"
                        >
                          {loc.rent === 0 ? 'Pindah' : `Pindah (${loc.rent} BC)`}
                        </button>
                      ) : (
                        <button
                          onClick={() => unlockLocation(loc.id)}
                          className={`pixel-btn flex shrink-0 items-center gap-1 px-2.5 py-1.5 text-[10px] font-bold ${
                            canUnlock
                              ? 'bg-cyan-400 text-slate-950'
                              : 'bg-[#1a1412] text-slate-400'
                          }`}
                        >
                          <Lock className="h-3 w-3" />
                          <span>{(loc.unlockCost + loc.rent).toLocaleString()} BC</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {prepTab === 'upgrades' && (
            <div className="space-y-3">
              <div className="pixel-panel mx-auto grid max-w-lg grid-cols-4 gap-1 bg-[#140f0d] p-1 text-[10px] font-bold">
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
                  onClick={() => setExpSubTab('daily')}
                  className={`py-1.5 ${
                    expSubTab === 'daily' ? 'bg-rose-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  📅 Harian {dailyReadyCount > 0 ? `(${dailyReadyCount})` : ''}
                </button>
                <button
                  onClick={() => setExpSubTab('career')}
                  className={`py-1.5 ${
                    expSubTab === 'career' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  🏆 Target {careerReadyCount > 0 ? `(${careerReadyCount})` : `(${save.claimedTiers.length}/${CAREER_TIERS.length})`}
                </button>
              </div>

              {expSubTab === 'upgrade' && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {UPGRADES.map((upg) => {
                    const lvl = getUpgradeLevel(save, upg.id);
                    const isMax = lvl >= MAX_UPGRADE_LEVEL;
                    const cost = getUpgradeCost(upg, lvl);
                    return (
                      <div
                        key={upg.id}
                        className="pixel-panel bg-[#2a201b] flex items-center justify-between p-3"
                      >
                        <div className="pr-2">
                          <p className="text-xs font-bold text-white">
                            {upg.emoji} {upg.name}{' '}
                            <span className="text-amber-300">
                              {lvl > 0 ? `(Lv.${lvl}/${MAX_UPGRADE_LEVEL})` : ''}
                            </span>
                          </p>
                          <p className="mt-0.5 text-[10px] text-slate-300">{upg.description}</p>
                        </div>
                        <button
                          onClick={() => buyUpgrade(upg.id)}
                          disabled={isMax}
                          className={`pixel-btn shrink-0 px-3 py-1.5 text-[11px] font-bold ${
                            isMax ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-400 text-slate-950'
                          }`}
                        >
                          {isMax ? 'MAX' : `${lvl === 0 ? 'Beli' : 'Up'} ${cost.toLocaleString()} BC`}
                        </button>
                      </div>
                    );
                  })}

                  {/* Prestasi Permanen Lintas Prestige */}
                  <div className="mt-3 border-t border-white/10 pt-3">
                    <p className="mb-2 text-xs font-bold text-cyan-300">
                      🏅 Prestasi Permanen ({save.claimedAchievements.length}/{ACHIEVEMENTS.length})
                    </p>
                    <div className="space-y-2">
                      {ACHIEVEMENTS.map((ach) => {
                        const claimed = save.claimedAchievements.includes(ach.id);
                        const ready = isAchievementMet(ach.id);
                        return (
                          <div
                            key={ach.id}
                            className={`pixel-panel flex items-center justify-between gap-2 p-3 ${
                              claimed
                                ? 'bg-emerald-950/40'
                                : ready
                                  ? 'bg-cyan-950/40'
                                  : 'bg-[#2a201b]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white">
                                {ach.emoji} {ach.title}
                              </p>
                              <p className="mt-0.5 text-[10px] text-slate-300">{ach.description}</p>
                            </div>
                            <button
                              onClick={() => claimAchievement(ach)}
                              disabled={claimed || !ready}
                              className={`pixel-btn shrink-0 px-3 py-1.5 text-[11px] font-bold ${
                                claimed
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : ready
                                    ? 'bg-cyan-400 text-slate-950'
                                    : 'bg-[#1a1412] text-slate-400'
                              }`}
                            >
                              {claimed ? 'Selesai' : `+${ach.rewardBeans} 💎`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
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
                      const locUnlocked = save.unlockedLocations.includes(b.id);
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
                              {locUnlocked
                                ? `+${Math.round(b.incomePerMinPerLevel * prestigeMultiplier)} BC/mnt per level`
                                : 'Unlock lokasi terkait dulu di tab Lokasi'}
                            </p>
                          </div>
                          <button
                            onClick={() => buyBranch(b.id)}
                            disabled={isMax || !locUnlocked}
                            className={`pixel-btn shrink-0 px-2.5 py-1.5 text-[11px] font-bold ${
                              isMax
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : !locUnlocked
                                  ? 'bg-[#1a1412] text-slate-400'
                                  : 'bg-emerald-400 text-slate-950'
                            }`}
                          >
                            {isMax
                              ? 'MAX'
                              : !locUnlocked
                                ? 'Terkunci'
                                : `${lvl === 0 ? 'Buka' : 'Up'} ${cost.toLocaleString()} BC`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {expSubTab === 'daily' && (
                <div className="mx-auto max-w-2xl space-y-3">
                  {/* Daily Login Streak (Hari 1-7) */}
                  <div className="pixel-panel bg-[#2a201b] p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-amber-300">
                          📅 Absen Harian (Streak: {effectiveStreak} hari)
                        </p>
                        <p className="text-[10px] text-slate-300">
                          Reset 00:00 WIB • Hari ke-7 berhadiah +5 BEANS!
                        </p>
                      </div>
                      <button
                        onClick={claimDailyCheckin}
                        disabled={!canClaimCheckin}
                        className={`pixel-btn px-3 py-1.5 text-[11px] font-bold ${
                          canClaimCheckin
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {canClaimCheckin ? `Klaim Hari ${nextCheckinDay}` : 'Sudah Absen'}
                      </button>
                    </div>
                    <div className="grid grid-cols-7 gap-1 text-center text-[10px]">
                      {DAILY_STREAK_REWARDS.map((r) => {
                        const cycleDone = effectiveStreak % 7;
                        const isDone =
                          (effectiveStreak > 0 && cycleDone === 0 && !canClaimCheckin) ||
                          r.day <= cycleDone;
                        const isToday = canClaimCheckin && r.day === nextCheckinDay;
                        const bcoinAmt = Math.round(
                          r.baseBcoin * activeLocation.level * prestigeMultiplier
                        );
                        return (
                          <div
                            key={r.day}
                            className={`pixel-panel px-1 py-1.5 ${
                              isDone
                                ? 'bg-emerald-950/60 text-emerald-300'
                                : isToday
                                  ? 'border-amber-400 bg-amber-500/20 text-white'
                                  : 'bg-[#140f0d] text-slate-400'
                            }`}
                          >
                            <p className="font-bold">H{r.day}</p>
                            <p className="mt-0.5 text-[9px]">{bcoinAmt} BC</p>
                            {r.beans > 0 && (
                              <p className="text-[9px] font-bold text-cyan-300">+{r.beans}💎</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* 3 Misi Harian */}
                  <div className="space-y-2">
                    {DAILY_QUESTS.map((q) => {
                      const prog = Math.min(q.target, activeDaily[q.id]);
                      const claimed = activeDaily.claimedIds.includes(q.id);
                      const ready = prog >= q.target && !claimed;
                      const bcoinAmt = Math.round(
                        q.baseBcoin * activeLocation.level * prestigeMultiplier
                      );
                      return (
                        <div
                          key={q.id}
                          className="pixel-panel flex items-center justify-between gap-2 bg-[#2a201b] p-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-white">
                              {q.emoji} {q.title}{' '}
                              <span className="text-amber-300">
                                ({prog}/{q.target})
                              </span>
                            </p>
                            <div className="mt-1.5 h-2 overflow-hidden bg-[#140f0d]">
                              <div
                                className="h-full bg-emerald-400"
                                style={{ width: `${Math.min(100, (prog / q.target) * 100)}%` }}
                              />
                            </div>
                          </div>
                          <button
                            onClick={() => claimDailyQuest(q.id)}
                            disabled={!ready}
                            className={`pixel-btn shrink-0 px-3 py-1.5 text-[11px] font-bold ${
                              claimed
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : ready
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-[#1a1412] text-slate-400'
                            }`}
                          >
                            {claimed ? 'Selesai' : `+${bcoinAmt.toLocaleString()} BC`}
                          </button>
                        </div>
                      );
                    })}

                    <div className="pixel-panel flex items-center justify-between bg-cyan-950/35 p-3">
                      <div>
                        <p className="text-xs font-bold text-cyan-200">
                          💎 Bonus Sapu Bersih Harian ({activeDaily.claimedIds.length}/
                          {DAILY_QUESTS.length})
                        </p>
                        <p className="text-[10px] text-cyan-100/75">
                          Selesaikan & klaim semua misi hari ini untuk +2 BEANS gratis!
                        </p>
                      </div>
                      <button
                        onClick={claimDailyBonus}
                        disabled={
                          activeDaily.bonusClaimed ||
                          activeDaily.claimedIds.length < DAILY_QUESTS.length
                        }
                        className={`pixel-btn shrink-0 px-3 py-1.5 text-[11px] font-bold ${
                          activeDaily.bonusClaimed
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : activeDaily.claimedIds.length >= DAILY_QUESTS.length
                              ? 'bg-cyan-400 text-slate-950'
                              : 'bg-[#1a1412] text-slate-400'
                        }`}
                      >
                        {activeDaily.bonusClaimed ? 'Diklaim' : '+2 BEANS'}
                      </button>
                    </div>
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
                            {getTierReqBeans(t).toLocaleString()} BC • {getTierReqCups(t).toLocaleString()} gelas •{' '}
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
                              ? `Klaim +${getTierRewardBeans(t).toLocaleString()} BC`
                              : `+${getTierRewardBeans(t).toLocaleString()} BC`}
                        </button>
                      </div>
                    );
                  })}

                  {/* Prestasi Permanen Lintas Prestige */}
                  <div className="mt-3 border-t border-white/10 pt-3">
                    <p className="mb-2 text-xs font-bold text-cyan-300">
                      🏅 Prestasi Permanen ({save.claimedAchievements.length}/{ACHIEVEMENTS.length})
                    </p>
                    <div className="space-y-2">
                      {ACHIEVEMENTS.map((ach) => {
                        const claimed = save.claimedAchievements.includes(ach.id);
                        const ready = isAchievementMet(ach.id);
                        return (
                          <div
                            key={ach.id}
                            className={`pixel-panel flex items-center justify-between gap-2 p-3 ${
                              claimed
                                ? 'bg-emerald-950/40'
                                : ready
                                  ? 'bg-cyan-950/40'
                                  : 'bg-[#2a201b]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white">
                                {ach.emoji} {ach.title}
                              </p>
                              <p className="mt-0.5 text-[10px] text-slate-300">{ach.description}</p>
                            </div>
                            <button
                              onClick={() => claimAchievement(ach)}
                              disabled={claimed || !ready}
                              className={`pixel-btn shrink-0 px-3 py-1.5 text-[11px] font-bold ${
                                claimed
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : ready
                                    ? 'bg-cyan-400 text-slate-950'
                                    : 'bg-[#1a1412] text-slate-400'
                              }`}
                            >
                              {claimed ? 'Selesai' : `+${ach.rewardBeans} 💎`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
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
                    Kurs saat ini: 1 BEANS = {effectiveBeansToBcoinRate.toLocaleString()} BCoin
                    (skala lokasi & Prestige)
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
                  🪙 Tukar BEANS ke BCoin (1 BEANS = {effectiveBeansToBcoinRate.toLocaleString()} BCoin)
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[10, 50, 100, 500].map((amt) => (
                    <button
                      key={amt}
                      onClick={() => requestConvertBeansConfirm(amt)}
                      className="pixel-btn flex flex-col items-center bg-[#1a1412] px-2 py-2 text-center hover:bg-amber-500/20"
                    >
                      <span className="text-xs font-bold text-cyan-300">{amt} BEANS</span>
                      <span className="mt-0.5 text-[10px] font-bold text-amber-300">
                        → {(amt * effectiveBeansToBcoinRate).toLocaleString()} BCoin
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
                    onClick={requestIncomeBoostConfirm}
                    disabled={incomeBoostSecLeft > 0}
                    className={`pixel-btn shrink-0 px-3 py-1.5 text-[11px] font-bold ${
                      incomeBoostSecLeft > 0
                        ? 'bg-purple-500/20 text-purple-200'
                        : 'bg-purple-400 text-slate-950'
                    }`}
                  >
                    {incomeBoostSecLeft > 0
                      ? `Aktif (${incomeBoostSecLeft}d)`
                      : `${INCOME_BOOST_COST_BEANS} BEANS`}
                  </button>
                </div>

                <div className="pixel-panel flex items-center justify-between bg-[#2a201b] p-3">
                  <div className="pr-2">
                    <p className="text-xs font-bold text-white">💎 Mega Rush Hour 4x Trafik</p>
                    <p className="mt-0.5 text-[10px] text-slate-300">
                      {isRushActive
                        ? `Aktif ${activeRushMultiplier}x (${rushDaysLeft} hari tersisa)`
                        : `4x pejalan kaki (+125% pembeli) selama ${MEGA_RUSH_DAYS} hari game`}
                    </p>
                  </div>
                  <button
                    onClick={requestMegaRushConfirm}
                    disabled={isRushActive}
                    className={`pixel-btn shrink-0 px-3 py-1.5 text-[11px] font-bold ${
                      isRushActive
                        ? 'bg-rose-500/20 text-rose-200'
                        : 'bg-cyan-400 text-slate-950'
                    }`}
                  >
                    {isRushActive
                      ? `Aktif (${rushDaysLeft}h)`
                      : `${MEGA_RUSH_COST_BEANS} BEANS`}
                  </button>
                </div>
              </div>

              {/* Hire Barista Profesional (180 Hari Game) */}
              <div className="pixel-panel flex items-center justify-between bg-[#2a201b] p-3">
                <div className="pr-2">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <ChefHat className="h-3.5 w-3.5 text-cyan-300" />
                    <span>Hire Barista Profesional ({PRO_BARISTA_DAYS} Hari Game)</span>
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-300">
                    {hasProBarista
                      ? `Aktif (${proBaristaDaysLeft} hari tersisa • otomatis atur Es Kopi / Kopi Panas tiap cuaca)`
                      : 'Otomatis menyesuaikan sajian Es Kopi / Kopi Panas sesuai cuaca setiap hari'}
                  </p>
                </div>
                <button
                  onClick={requestProBaristaConfirm}
                  disabled={hasProBarista}
                  className={`pixel-btn shrink-0 px-3 py-1.5 text-[11px] font-bold ${
                    hasProBarista
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'bg-cyan-400 text-slate-950'
                  }`}
                >
                  {hasProBarista ? `Aktif (${proBaristaDaysLeft}h)` : `${PRO_BARISTA_COST_BEANS} BEANS`}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Floating Pixel Bottom Dock + Rush Hour Boost */}
        <div className="shrink-0 space-y-2 border-t-4 border-[#090706] bg-[#140f0d] px-3 py-2.5">
          <div className="pixel-panel mx-auto grid max-w-lg grid-cols-4 gap-1 bg-[#1f1714] p-1">
            {[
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
                  className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-bold transition ${
                    active ? 'pixel-btn bg-amber-400 text-slate-950' : 'text-amber-100/60 hover:text-amber-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                  {tab.id === 'upgrades' && expansionReadyCount > 0 && (
                    <span className="absolute right-2 top-1 flex h-3.5 min-w-3.5 items-center justify-center bg-rose-500 px-0.5 text-[8px] font-extrabold text-white">
                      {expansionReadyCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mx-auto flex w-full max-w-lg flex-col gap-1.5">
            <button
              onClick={triggerRushHour}
              disabled={isRushActive || rushCooldownDaysLeft > 0}
              className={`font-display pixel-btn flex w-full items-center justify-center gap-2 py-2 text-xs font-bold ${
                isRushActive && activeRushMultiplier === 2
                  ? 'bg-rose-500 text-white'
                  : isRushActive || rushCooldownDaysLeft > 0
                    ? 'bg-[#2a201b] text-slate-400'
                    : 'bg-amber-400 text-slate-950'
              }`}
            >
              <Flame className="h-4 w-4" />
              {isRushActive && activeRushMultiplier === 2
                ? `RUSH HOUR 2X TRAFIK AKTIF (${rushDaysLeft} hari)`
                : isRushActive
                  ? `Terkunci (Mega Rush ${rushDaysLeft} hari)`
                  : rushCooldownDaysLeft > 0
                    ? `Rush Hour 2x Trafik — Cooldown (${rushCooldownDaysLeft} hari)`
                    : `Rush Hour 2x Trafik (${RUSH_FREE_DAYS} hari • CD ${RUSH_FREE_COOLDOWN_DAYS} hari)`}
            </button>

            <button
              onClick={requestMegaRushConfirm}
              disabled={isRushActive}
              className={`font-display pixel-btn flex w-full items-center justify-center gap-1.5 py-1.5 text-[11px] font-bold ${
                isRushActive && activeRushMultiplier === 4
                  ? 'bg-purple-500 text-white'
                  : isRushActive
                    ? 'bg-[#2a201b] text-slate-400'
                    : 'bg-cyan-400 text-slate-950'
              }`}
            >
              <Gem className="h-3.5 w-3.5" />
              {isRushActive && activeRushMultiplier === 4
                ? `MEGA RUSH HOUR 4X TRAFIK AKTIF (${rushDaysLeft} hari)`
                : isRushActive
                  ? `Terkunci (Rush Hour Aktif ${rushDaysLeft} hari)`
                  : `Mega Rush Hour 4x Trafik (${MEGA_RUSH_DAYS} hari) — ${MEGA_RUSH_COST_BEANS} BEANS`}
            </button>
          </div>
        </div>
      </main>

      <AuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
      <UsernameModal open={usernameModalOpen} onSave={handleSaveUsername} />
      <SaweriaModal
        open={saweriaModalOpen}
        username={username}
        onClose={() => {
          setSaweriaModalOpen(false);
          if (user) refreshCloudBeans(user);
        }}
      />
      <LeaderboardModal
        open={leaderboardOpen}
        currentUsername={username}
        onClose={() => setLeaderboardOpen(false)}
      />

      {/* Unified BEANS Purchase Confirmation Modal */}
      {beansConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setBeansConfirm(null)}
        >
          <div
            className="pixel-box animate-panel-in w-full max-w-sm bg-[#1a1412] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-cyan-300">
              <Gem className="h-5 w-5" />
              <h2 className="font-display text-sm font-bold">{beansConfirm.title}</h2>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
              {beansConfirm.description}
            </p>
            <div className="pixel-panel mt-3 space-y-1.5 bg-[#140f0d] p-3 text-[11px]">
              <div>
                <span className="text-slate-400">Efek:</span>
                <p className="mt-0.5 font-semibold text-emerald-300">{beansConfirm.effectText}</p>
              </div>
              <div className="flex justify-between border-t border-white/10 pt-1.5">
                <span className="text-slate-400">Biaya</span>
                <strong className="text-cyan-300">
                  {beansConfirm.costBeans.toLocaleString()} BEANS
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Saldo Anda</span>
                <strong
                  className={
                    save.beansBalance >= beansConfirm.costBeans
                      ? 'text-emerald-300'
                      : 'text-rose-400'
                  }
                >
                  {save.beansBalance.toLocaleString()} BEANS
                </strong>
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => setBeansConfirm(null)}
                className="pixel-btn flex-1 bg-[#2a201b] py-2 text-xs font-bold text-slate-300"
              >
                Batal
              </button>
              {save.beansBalance >= beansConfirm.costBeans ? (
                <button
                  onClick={() => {
                    beansConfirm.onConfirm();
                    setBeansConfirm(null);
                  }}
                  className="pixel-btn flex-1 bg-cyan-400 py-2 text-xs font-bold text-slate-950"
                >
                  Beli ({beansConfirm.costBeans} BEANS)
                </button>
              ) : (
                <button
                  onClick={() => {
                    setBeansConfirm(null);
                    if (user) {
                      setSaweriaModalOpen(true);
                    } else {
                      setAuthModalOpen(true);
                    }
                  }}
                  className="pixel-btn flex-1 bg-amber-400 py-2 text-xs font-bold text-slate-950"
                >
                  {user ? 'Top-Up BEANS' : 'Login & Top-Up'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Cloud vs Local Save Conflict Modal */}
      {cloudConflict && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="pixel-box animate-panel-in w-full max-w-md bg-[#1a1412] p-5">
            <h2 className="font-display text-center text-sm font-bold text-amber-300">
              ☁️ PILIH DATA PROGRES KEDAI
            </h2>
            <p className="mt-2 text-center text-xs text-slate-300">
              Akun Anda sudah memiliki data di server, dan Anda juga bermain di browser ini. Pilih
              progres yang ingin dipakai:
            </p>
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                onClick={() => resolveCloudConflict('cloud')}
                className="pixel-panel bg-cyan-950/50 p-3 text-left hover:bg-cyan-900/50"
              >
                <p className="text-xs font-bold text-cyan-300">☁️ Data Cloud (DB)</p>
                <p className="mt-1 text-[11px] text-slate-200">
                  Hari {cloudConflict.cloud.day} • {cloudConflict.cloud.bcoinBalance.toLocaleString()} BC
                </p>
                <p className="text-[10px] text-slate-400">
                  {cloudConflict.cloud.beansBalance.toLocaleString()} BEANS •{' '}
                  {cloudConflict.cloud.totalCupsSold.toLocaleString()} gelas
                </p>
              </button>

              <button
                onClick={() => resolveCloudConflict('local')}
                className="pixel-panel bg-amber-950/50 p-3 text-left hover:bg-amber-900/50"
              >
                <p className="text-xs font-bold text-amber-300">💻 Progres Lokal</p>
                <p className="mt-1 text-[11px] text-slate-200">
                  Hari {cloudConflict.local.day} • {cloudConflict.local.bcoinBalance.toLocaleString()} BC
                </p>
                <p className="text-[10px] text-slate-400">
                  {cloudConflict.local.totalCupsSold.toLocaleString()} gelas (BEANS Cloud tetap aman)
                </p>
              </button>
            </div>
          </div>
        </div>
      )}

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
              Selamat! Anda berhasil menaklukkan Tier 6 dengan 6 Cabang Franchise dan{' '}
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
