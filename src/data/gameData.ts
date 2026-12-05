export type WeatherId = 'rainy' | 'cloudy' | 'sunny' | 'sunny-hot';
export type ServeMode = 'cold' | 'hot';

export interface WeatherInfo {
  id: WeatherId;
  label: string;
  emoji: string;
  tempC: number;
  coldDemand: number;
  hotDemand: number;
  trafficMultiplier: number;
}

export interface LocationInfo {
  id: string;
  level: number;
  name: string;
  emoji: string;
  rent: number;
  unlockCost: number;
  reqRep: number;
  reqCups: number;
  baseCustomers: number;
  idealPrice: number;
  rainResistant: boolean;
  description: string;
  baristaSpot: { left: string; top: string };
  baristaSprite?: { left: string; top: string; heightClass: string };
  queueSpot: { left: string; bottom: string };
  charScale: 'booth' | 'building';
}

export interface UpgradeInfo {
  id: string;
  name: string;
  emoji: string;
  cost: number;
  description: string;
}

export interface Ingredients {
  coffee: number;
  milk: number;
  sugar: number;
  cups: number;
}

export interface Recipe {
  mode?: ServeMode;
  coffee: number;
  milk: number;
  sugar: number;
}

export interface CoffeeMenuInfo {
  id: string;
  name: string;
  emoji: string;
  unlockLocationId: string;
  priceMultiplier: number;
  extraHpp: number;
  idealCold: { coffee: number; milk: number; sugar: number };
  idealHot: { coffee: number; milk: number; sugar: number };
  description: string;
}

export interface DailyNews {
  title: string;
  effectText: string;
  targetLocationId?: string;
  trafficBoost?: number;
}

export const WEATHERS: Record<WeatherId, WeatherInfo> = {
  rainy: {
    id: 'rainy',
    label: 'Hujan Sejuk',
    emoji: '🌧️',
    tempC: 21,
    coldDemand: 0.55,
    hotDemand: 1.45,
    trafficMultiplier: 0.65,
  },
  cloudy: {
    id: 'cloudy',
    label: 'Berawan',
    emoji: '⛅',
    tempC: 25,
    coldDemand: 0.95,
    hotDemand: 1.2,
    trafficMultiplier: 1.0,
  },
  sunny: {
    id: 'sunny',
    label: 'Cerah',
    emoji: '🌤️',
    tempC: 29,
    coldDemand: 1.2,
    hotDemand: 0.9,
    trafficMultiplier: 1.1,
  },
  'sunny-hot': {
    id: 'sunny-hot',
    label: 'Panas Terik',
    emoji: '☀️',
    tempC: 35,
    coldDemand: 1.45,
    hotDemand: 0.55,
    trafficMultiplier: 0.9,
  },
};

export const LOCATIONS: LocationInfo[] = [
  {
    id: 'residential',
    level: 1,
    name: 'Komplek Warga',
    emoji: '🏡',
    rent: 0,
    unlockCost: 0,
    reqRep: 0,
    reqCups: 0,
    baseCustomers: 22,
    idealPrice: 9,
    rainResistant: false,
    description: 'Lv.1 (Gratis) — Gerobak kopi di kawasan perumahan warga yang santai.',
    baristaSpot: { left: '51%', top: '57%' },
    baristaSprite: { left: '49.8%', top: '61.5%', heightClass: 'h-[28.5%]' },
    queueSpot: { left: '60%', bottom: '6%' },
    charScale: 'booth',
  },
  {
    id: 'park',
    level: 2,
    name: 'Taman Kota',
    emoji: '🌳',
    rent: 40,
    unlockCost: 600,
    reqRep: 35,
    reqCups: 250,
    baseCustomers: 32,
    idealPrice: 11,
    rainResistant: false,
    description: 'Lv.2 — Pengunjung taman butuh kesegaran Es Kopi & kopi hangat.',
    baristaSpot: { left: '51%', top: '57%' },
    baristaSprite: { left: '49.8%', top: '61.5%', heightClass: 'h-[28.5%]' },
    queueSpot: { left: '60%', bottom: '6%' },
    charScale: 'booth',
  },
  {
    id: 'office',
    level: 3,
    name: 'Kawasan Kantor',
    emoji: '🏢',
    rent: 110,
    unlockCost: 3500,
    reqRep: 50,
    reqCups: 1500,
    baseCustomers: 44,
    idealPrice: 13,
    rainResistant: false,
    description: 'Lv.3 — Pekerja kantoran rela bayar lebih untuk asupan kafein.',
    baristaSpot: { left: '51%', top: '57%' },
    baristaSprite: { left: '49.8%', top: '61.5%', heightClass: 'h-[28.5%]' },
    queueSpot: { left: '60%', bottom: '6%' },
    charScale: 'booth',
  },
  {
    id: 'mall',
    level: 4,
    name: 'Area Mall',
    emoji: '🏬',
    rent: 260,
    unlockCost: 15000,
    reqRep: 65,
    reqCups: 6000,
    baseCustomers: 56,
    idealPrice: 16,
    rainResistant: true,
    description: 'Lv.4 (Indoor) — Tetap ramai pembeli meski di luar hujan deras.',
    baristaSpot: { left: '51%', top: '57%' },
    baristaSprite: { left: '49.8%', top: '61.5%', heightClass: 'h-[28.5%]' },
    queueSpot: { left: '60%', bottom: '6%' },
    charScale: 'booth',
  },
  {
    id: 'smallstore',
    level: 5,
    name: 'Kedai Ruko',
    emoji: '🏪',
    rent: 600,
    unlockCost: 60000,
    reqRep: 78,
    reqCups: 20000,
    baseCustomers: 68,
    idealPrice: 19,
    rainResistant: false,
    description: 'Lv.5 — Kedai ruko pinggir jalan ramai pengendara & pejalan kaki.',
    baristaSpot: { left: '46%', top: '60%' },
    baristaSprite: { left: '45.5%', top: '64.5%', heightClass: 'h-[16%]' },
    queueSpot: { left: '58%', bottom: '12%' },
    charScale: 'building',
  },
  {
    id: 'bigstore',
    level: 6,
    name: 'Kedai Utama',
    emoji: '🏪',
    rent: 1400,
    unlockCost: 220000,
    reqRep: 88,
    reqCups: 50000,
    baseCustomers: 85,
    idealPrice: 22,
    rainResistant: false,
    description: 'Lv.6 (Grand Shop) — Flagship store 2 lantai dengan layanan takeaway.',
    baristaSpot: { left: '54%', top: '63%' },
    baristaSprite: { left: '53.5%', top: '67.8%', heightClass: 'h-[18%]' },
    queueSpot: { left: '59%', bottom: '18%' },
    charScale: 'building',
  },
];

export const MAX_UPGRADE_LEVEL = 10;

export const UPGRADES: UpgradeInfo[] = [
  {
    id: 'espresso',
    name: 'Mesin Espresso Pro',
    emoji: '☕',
    cost: 120,
    description: '+12% kecepatan seduh per level (Lv.1–10) & anti antrean kabur.',
  },
  {
    id: 'promo',
    name: 'Papan Neon & Toa Promo',
    emoji: '📣',
    cost: 150,
    description: '+10% daya tarik & trafik pembeli per level (Lv.1–10).',
  },
  {
    id: 'cooler',
    name: 'Kulkas & Supplier',
    emoji: '❄️',
    cost: 180,
    description: 'Diskon 4% biaya bahan (HPP) per level (maks -40% di Lv.10).',
  },
  {
    id: 'canopy',
    name: 'Booth & Dekorasi Kafe',
    emoji: '⛺',
    cost: 260,
    description: '+5% daya beli pelanggan & +0,5 jam batas offline per level (Lv.1–10).',
  },
];

export function getUpgradeCost(upg: UpgradeInfo, currentLevel: number): number {
  return Math.round(upg.cost * Math.pow(1.9, currentLevel));
}

export interface BranchInfo {
  id: string;
  name: string;
  emoji: string;
  baseCost: number;
  incomePerMinPerLevel: number;
  description: string;
}

export const MAX_BRANCH_LEVEL = 10;

export const BRANCHES: BranchInfo[] = [
  {
    id: 'residential',
    name: 'Cabang Komplek',
    emoji: '🏡',
    baseCost: 1500,
    incomePerMinPerLevel: 15,
    description: 'Gerobak kopi favorit warga perumahan.',
  },
  {
    id: 'park',
    name: 'Cabang Taman Kota',
    emoji: '🌳',
    baseCost: 5000,
    incomePerMinPerLevel: 40,
    description: 'Booth es kopi segar di tengah taman kota.',
  },
  {
    id: 'office',
    name: 'Cabang Kantor',
    emoji: '🏢',
    baseCost: 18000,
    incomePerMinPerLevel: 110,
    description: 'Gerai kopi cepat saji untuk pekerja kantoran.',
  },
  {
    id: 'mall',
    name: 'Cabang Mall',
    emoji: '🏬',
    baseCost: 60000,
    incomePerMinPerLevel: 300,
    description: 'Island booth modern di tengah pusat perbelanjaan.',
  },
  {
    id: 'smallstore',
    name: 'Cabang Kedai Ruko',
    emoji: '🏪',
    baseCost: 200000,
    incomePerMinPerLevel: 800,
    description: 'Kios ruko otomatis di jalur ramai pengendara.',
  },
  {
    id: 'bigstore',
    name: 'Cabang Kedai Utama',
    emoji: '🏪',
    baseCost: 650000,
    incomePerMinPerLevel: 2200,
    description: 'Flagship store 2 lantai berkapasitas besar.',
  },
];

export function getBranchCost(branch: BranchInfo, currentLevel: number): number {
  return Math.round(branch.baseCost * Math.pow(1.6, currentLevel));
}

export function getTotalBranchIncomePerMin(branches: Record<string, number>): number {
  return BRANCHES.reduce((sum, b) => sum + (branches[b.id] ?? 0) * b.incomePerMinPerLevel, 0);
}

export interface CareerTier {
  tier: number;
  title: string;
  emoji: string;
  reqBeans: number;
  reqCups: number;
  reqUpgrades: number;
  reqBranches: number;
  reqRep: number;
  rewardBeans: number;
  isEndGame?: boolean;
}

export const CAREER_TIERS: CareerTier[] = [
  {
    tier: 1,
    title: 'Barista Rumahan',
    emoji: '🥤',
    reqBeans: 500,
    reqCups: 50,
    reqUpgrades: 0,
    reqBranches: 0,
    reqRep: 25,
    rewardBeans: 150,
  },
  {
    tier: 2,
    title: 'Kedai Hits',
    emoji: '☕',
    reqBeans: 2500,
    reqCups: 250,
    reqUpgrades: 2,
    reqBranches: 0,
    reqRep: 45,
    rewardBeans: 450,
  },
  {
    tier: 3,
    title: 'Juragan Kopi',
    emoji: '🏪',
    reqBeans: 10000,
    reqCups: 1000,
    reqUpgrades: 4,
    reqBranches: 1,
    reqRep: 65,
    rewardBeans: 1500,
  },
  {
    tier: 4,
    title: 'Bos Franchise',
    emoji: '🏙️',
    reqBeans: 50000,
    reqCups: 3500,
    reqUpgrades: 4,
    reqBranches: 2,
    reqRep: 75,
    rewardBeans: 5000,
  },
  {
    tier: 5,
    title: 'Taipan Kafe',
    emoji: '💎',
    reqBeans: 350000,
    reqCups: 25000,
    reqUpgrades: 4,
    reqBranches: 4,
    reqRep: 85,
    rewardBeans: 20000,
  },
  {
    tier: 6,
    title: 'Legenda Es Kopi',
    emoji: '👑',
    reqBeans: 2500000,
    reqCups: 80000,
    reqUpgrades: 4,
    reqBranches: 6,
    reqRep: 90,
    rewardBeans: 75000,
    isEndGame: true,
  },
];

export interface DailyStreakReward {
  day: number;
  baseBcoin: number;
  beans: number;
}

export const DAILY_STREAK_REWARDS: DailyStreakReward[] = [
  { day: 1, baseBcoin: 150, beans: 0 },
  { day: 2, baseBcoin: 300, beans: 0 },
  { day: 3, baseBcoin: 500, beans: 0 },
  { day: 4, baseBcoin: 800, beans: 0 },
  { day: 5, baseBcoin: 1200, beans: 0 },
  { day: 6, baseBcoin: 2000, beans: 0 },
  { day: 7, baseBcoin: 3500, beans: 5 },
];

export interface DailyQuestDef {
  id: 'cups' | 'taps' | 'upgrades';
  title: string;
  emoji: string;
  target: number;
  baseBcoin: number;
}

export const DAILY_QUESTS: DailyQuestDef[] = [
  { id: 'cups', title: 'Jual 100 gelas kopi hari ini', emoji: '☕', target: 100, baseBcoin: 350 },
  { id: 'taps', title: 'Tap kedai 40x panggil pembeli', emoji: '👆', target: 40, baseBcoin: 250 },
  { id: 'upgrades', title: 'Upgrade alat / cabang 2x', emoji: '⚡', target: 2, baseBcoin: 500 },
];

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  emoji: string;
  rewardBeans: number;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'cups-10k',
    title: 'Barista Berpengalaman',
    description: 'Total 10.000 gelas terjual (akumulasi lintas Prestige)',
    emoji: '☕',
    rewardBeans: 5,
  },
  {
    id: 'cups-100k',
    title: 'Raja Seduh',
    description: 'Total 100.000 gelas terjual (akumulasi lintas Prestige)',
    emoji: '🔥',
    rewardBeans: 15,
  },
  {
    id: 'cups-1m',
    title: 'Legenda Sejuta Gelas',
    description: 'Total 1.000.000 gelas terjual (akumulasi lintas Prestige)',
    emoji: '👑',
    rewardBeans: 50,
  },
  {
    id: 'secret-all',
    title: 'Master Racikan',
    description: 'Temukan seluruh 5 Resep Rahasia menu kopi',
    emoji: '🌟',
    rewardBeans: 10,
  },
  {
    id: 'upgrade-all-max',
    title: 'Peralatan Sultan',
    description: 'Semua 4 upgrade peralatan mencapai Lv.10',
    emoji: '🛠️',
    rewardBeans: 20,
  },
  {
    id: 'branch-all-max',
    title: 'Kerajaan Franchise',
    description: 'Semua 6 cabang franchise mencapai Lv.10',
    emoji: '🏙️',
    rewardBeans: 30,
  },
  {
    id: 'prestige-1',
    title: 'Babak Baru',
    description: 'Mencapai Prestige Lv.1',
    emoji: '✨',
    rewardBeans: 10,
  },
  {
    id: 'prestige-5',
    title: 'Penguasa Kopi Nusantara',
    description: 'Mencapai Prestige Lv.5',
    emoji: '💎',
    rewardBeans: 40,
  },
];

export const DAILY_NEWS_POOL: DailyNews[] = [
  {
    title: 'Musim Hujan Tiba!',
    effectText: 'Warga berburu Kopi Panas untuk menghangatkan badan.',
  },
  {
    title: 'Cuaca Terik Menyengat!',
    effectText: 'Es Kopi dingin jadi incaran utama pelepas dahaga.',
  },
  {
    title: 'Event Akhir Pekan Taman',
    effectText: 'Taman Kota mendapat +40% pengunjung pencinta kopi!',
    targetLocationId: 'park',
    trafficBoost: 1.4,
  },
  {
    title: 'Deadline Akhir Bulan',
    effectText: 'Kawasan Kantor dibanjiri pekerja lembur (+45% trafik)!',
    targetLocationId: 'office',
    trafficBoost: 1.45,
  },
  {
    title: 'Diskon Akhir Pekan Mall',
    effectText: 'Area Mall sangat ramai (+35% pengunjung)!',
    targetLocationId: 'mall',
    trafficBoost: 1.35,
  },
  {
    title: 'Hari Kerja Normal',
    effectText: 'Aktivitas ngopi berjalan santai seperti biasa.',
  },
];

export function rollWeather(prevWeatherId?: WeatherId): WeatherInfo {
  const weights: Array<{ id: WeatherId; weight: number }> = [
    { id: 'sunny', weight: 32 },
    { id: 'sunny-hot', weight: 25 },
    { id: 'cloudy', weight: 23 },
    { id: 'rainy', weight: 20 },
  ];
  const pool = prevWeatherId ? weights.filter((w) => w.id !== prevWeatherId) : weights;
  const total = pool.reduce((sum, w) => sum + w.weight, 0);
  let r = Math.random() * total;
  for (const item of pool) {
    if (r < item.weight) return WEATHERS[item.id];
    r -= item.weight;
  }
  return WEATHERS[pool[0].id];
}

export function rollDailyNews(): DailyNews {
  return DAILY_NEWS_POOL[Math.floor(Math.random() * DAILY_NEWS_POOL.length)];
}

export function getWeatherDemandForMode(weather: WeatherInfo, mode: ServeMode = 'cold'): number {
  return mode === 'hot' ? weather.hotDemand : weather.coldDemand;
}

export const COFFEE_MENUS: CoffeeMenuInfo[] = [
  {
    id: 'kopi-klasik',
    name: 'Kopi Susu Klasik',
    emoji: '☕',
    unlockLocationId: 'residential',
    priceMultiplier: 1.0,
    extraHpp: 0,
    idealCold: { coffee: 2, milk: 2, sugar: 2 },
    idealHot: { coffee: 3, milk: 2, sugar: 2 },
    description: 'Menu pembuka sejuta umat dengan margin seimbang.',
  },
  {
    id: 'gula-aren',
    name: 'Kopi Gula Aren',
    emoji: '🍯',
    unlockLocationId: 'park',
    priceMultiplier: 1.25,
    extraHpp: 1,
    idealCold: { coffee: 2, milk: 2, sugar: 3 },
    idealHot: { coffee: 3, milk: 2, sugar: 3 },
    description: 'Racikan manis legit favorit pengunjung Taman Kota (+25% harga ideal).',
  },
  {
    id: 'caramel-macchiato',
    name: 'Caramel Macchiato',
    emoji: '🍮',
    unlockLocationId: 'office',
    priceMultiplier: 1.55,
    extraHpp: 2,
    idealCold: { coffee: 3, milk: 3, sugar: 3 },
    idealHot: { coffee: 3, milk: 3, sugar: 2 },
    description: 'Menu creamy andalan pekerja kantoran (+55% harga ideal).',
  },
  {
    id: 'cold-brew',
    name: 'Cold Brew Reserve',
    emoji: '🧊',
    unlockLocationId: 'mall',
    priceMultiplier: 1.9,
    extraHpp: 3,
    idealCold: { coffee: 4, milk: 1, sugar: 1 },
    idealHot: { coffee: 4, milk: 2, sugar: 1 },
    description: 'Kopi bold premium pengunjung Mall (+90% harga ideal).',
  },
  {
    id: 'matcha-espresso',
    name: 'Matcha Espresso Fusion',
    emoji: '🍵',
    unlockLocationId: 'smallstore',
    priceMultiplier: 2.35,
    extraHpp: 5,
    idealCold: { coffee: 3, milk: 4, sugar: 2 },
    idealHot: { coffee: 4, milk: 3, sugar: 2 },
    description: 'Menu signature kelas atas (+135% harga ideal).',
  },
];

export function getCoffeeMenu(menuId: string | undefined): CoffeeMenuInfo {
  return COFFEE_MENUS.find((m) => m.id === menuId) ?? COFFEE_MENUS[0];
}

export function evaluateRecipeScore(
  recipe: Recipe,
  menuId?: string
): {
  score: number;
  label: string;
} {
  const mode: ServeMode = recipe.mode ?? 'cold';
  const menu = getCoffeeMenu(menuId);
  const ideal = mode === 'hot' ? menu.idealHot : menu.idealCold;
  const coffeeDiff = Math.abs(recipe.coffee - ideal.coffee);
  const milkDiff = Math.abs(recipe.milk - ideal.milk);
  const sugarDiff = Math.abs(recipe.sugar - ideal.sugar);

  const penalty = coffeeDiff * 0.14 + milkDiff * 0.12 + sugarDiff * 0.12;
  const score = Math.max(0.25, Math.min(1.15, 1.08 - penalty));

  if (score >= 0.95) return { score, label: 'Nikmat Sempurna! ☕' };
  if (score >= 0.78) return { score, label: 'Mantap 👍' };
  if (score >= 0.58) return { score, label: 'Lumayan 😐' };
  return { score, label: 'Kurang Pas 😖' };
}
