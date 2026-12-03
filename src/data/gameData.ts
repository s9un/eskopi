export type WeatherId = 'rainy' | 'cloudy' | 'sunny' | 'sunny-hot';
export type ServeMode = 'cold' | 'hot';

export interface WeatherInfo {
  id: WeatherId;
  label: string;
  emoji: string;
  tempC: number;
  coldDemand: number;
  hotDemand: number;
}

export interface LocationInfo {
  id: string;
  level: number;
  name: string;
  emoji: string;
  rent: number;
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
  },
  cloudy: {
    id: 'cloudy',
    label: 'Berawan',
    emoji: '⛅',
    tempC: 25,
    coldDemand: 0.95,
    hotDemand: 1.2,
  },
  sunny: {
    id: 'sunny',
    label: 'Cerah',
    emoji: '🌤️',
    tempC: 29,
    coldDemand: 1.2,
    hotDemand: 0.9,
  },
  'sunny-hot': {
    id: 'sunny-hot',
    label: 'Panas Terik',
    emoji: '☀️',
    tempC: 35,
    coldDemand: 1.45,
    hotDemand: 0.55,
  },
};

export const LOCATIONS: LocationInfo[] = [
  {
    id: 'smallstore',
    level: 1,
    name: 'Kedai Ruko',
    emoji: '🏪',
    rent: 0,
    baseCustomers: 22,
    idealPrice: 9,
    rainResistant: false,
    description: 'Lv.1 (Gratis) — Kedai ruko pinggir jalan ramai pengendara & pejalan kaki.',
    baristaSpot: { left: '46%', top: '60%' },
    baristaSprite: { left: '45.5%', top: '64.5%', heightClass: 'h-[16%]' },
    queueSpot: { left: '58%', bottom: '12%' },
    charScale: 'building',
  },
  {
    id: 'residential',
    level: 2,
    name: 'Komplek Warga',
    emoji: '🏡',
    rent: 20,
    baseCustomers: 32,
    idealPrice: 11,
    rainResistant: false,
    description: 'Lv.2 — Gerobak kopi di kawasan perumahan warga yang santai.',
    baristaSpot: { left: '51%', top: '57%' },
    baristaSprite: { left: '49.8%', top: '61.5%', heightClass: 'h-[28.5%]' },
    queueSpot: { left: '60%', bottom: '6%' },
    charScale: 'booth',
  },
  {
    id: 'park',
    level: 3,
    name: 'Taman Kota',
    emoji: '🌳',
    rent: 45,
    baseCustomers: 44,
    idealPrice: 13,
    rainResistant: false,
    description: 'Lv.3 — Pengunjung taman butuh kesegaran Es Kopi & kopi hangat.',
    baristaSpot: { left: '51%', top: '57%' },
    baristaSprite: { left: '49.8%', top: '61.5%', heightClass: 'h-[28.5%]' },
    queueSpot: { left: '60%', bottom: '6%' },
    charScale: 'booth',
  },
  {
    id: 'office',
    level: 4,
    name: 'Kawasan Kantor',
    emoji: '🏢',
    rent: 80,
    baseCustomers: 56,
    idealPrice: 16,
    rainResistant: false,
    description: 'Lv.4 — Pekerja kantoran rela bayar lebih untuk asupan kafein.',
    baristaSpot: { left: '51%', top: '57%' },
    baristaSprite: { left: '49.8%', top: '61.5%', heightClass: 'h-[28.5%]' },
    queueSpot: { left: '60%', bottom: '6%' },
    charScale: 'booth',
  },
  {
    id: 'mall',
    level: 5,
    name: 'Area Mall',
    emoji: '🏬',
    rent: 120,
    baseCustomers: 68,
    idealPrice: 19,
    rainResistant: true,
    description: 'Lv.5 (Indoor) — Tetap ramai pembeli meski di luar hujan deras.',
    baristaSpot: { left: '51%', top: '57%' },
    baristaSprite: { left: '49.8%', top: '61.5%', heightClass: 'h-[28.5%]' },
    queueSpot: { left: '60%', bottom: '6%' },
    charScale: 'booth',
  },
  {
    id: 'bigstore',
    level: 6,
    name: 'Kedai Utama',
    emoji: '🏪',
    rent: 180,
    baseCustomers: 85,
    idealPrice: 22,
    rainResistant: true,
    description: 'Lv.6 (Grand Shop) — Flagship store 2 lantai dengan layanan takeaway.',
    baristaSpot: { left: '54%', top: '63%' },
    baristaSprite: { left: '53.5%', top: '67.8%', heightClass: 'h-[18%]' },
    queueSpot: { left: '59%', bottom: '18%' },
    charScale: 'building',
  },
];

export const UPGRADES: UpgradeInfo[] = [
  {
    id: 'espresso',
    name: 'Mesin Espresso Pro',
    emoji: '☕',
    cost: 120,
    description: 'Seduhan 40% lebih cepat & pelanggan tidak kabur dari antrean.',
  },
  {
    id: 'promo',
    name: 'Papan Neon Coffee',
    emoji: '📣',
    cost: 150,
    description: 'Menarik +30% lebih banyak pelanggan setiap menit.',
  },
  {
    id: 'cooler',
    name: 'Kulkas & Supplier',
    emoji: '❄️',
    cost: 180,
    description: 'Diskon 25% semua harga beli bahan baku (auto-restock lebih hemat).',
  },
  {
    id: 'canopy',
    name: 'Booth Kafe Kayu',
    emoji: '⛺',
    cost: 260,
    description: 'Daya beli pelanggan +15% & batas offline naik jadi 12 jam.',
  },
];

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
    id: 'smallstore',
    name: 'Cabang Kedai Ruko',
    emoji: '🏪',
    baseCost: 800,
    incomePerMinPerLevel: 30,
    description: 'Kios ruko otomatis di jalur ramai pengendara.',
  },
  {
    id: 'residential',
    name: 'Cabang Komplek',
    emoji: '🏡',
    baseCost: 2000,
    incomePerMinPerLevel: 70,
    description: 'Gerobak kopi favorit warga perumahan.',
  },
  {
    id: 'park',
    name: 'Cabang Taman Kota',
    emoji: '🌳',
    baseCost: 4800,
    incomePerMinPerLevel: 160,
    description: 'Booth es kopi segar di tengah taman kota.',
  },
  {
    id: 'office',
    name: 'Cabang Kantor',
    emoji: '🏢',
    baseCost: 11000,
    incomePerMinPerLevel: 350,
    description: 'Gerai kopi cepat saji untuk pekerja kantoran.',
  },
  {
    id: 'mall',
    name: 'Cabang Mall',
    emoji: '🏬',
    baseCost: 24000,
    incomePerMinPerLevel: 780,
    description: 'Island booth modern di tengah pusat perbelanjaan.',
  },
  {
    id: 'bigstore',
    name: 'Cabang Kedai Utama',
    emoji: '🏪',
    baseCost: 55000,
    incomePerMinPerLevel: 1800,
    description: 'Flagship store 2 lantai berkapasitas besar.',
  },
];

export function getBranchCost(branch: BranchInfo, currentLevel: number): number {
  return Math.round(branch.baseCost * Math.pow(1.45, currentLevel));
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
    reqBeans: 200000,
    reqCups: 10000,
    reqUpgrades: 4,
    reqBranches: 4,
    reqRep: 85,
    rewardBeans: 15000,
  },
  {
    tier: 6,
    title: 'Legenda Es Kopi',
    emoji: '👑',
    reqBeans: 1000000,
    reqCups: 30000,
    reqUpgrades: 4,
    reqBranches: 6,
    reqRep: 90,
    rewardBeans: 50000,
    isEndGame: true,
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

export function rollWeather(): WeatherInfo {
  const r = Math.random();
  if (r < 0.25) return WEATHERS.rainy;
  if (r < 0.5) return WEATHERS.cloudy;
  if (r < 0.78) return WEATHERS.sunny;
  return WEATHERS['sunny-hot'];
}

export function rollDailyNews(): DailyNews {
  return DAILY_NEWS_POOL[Math.floor(Math.random() * DAILY_NEWS_POOL.length)];
}

export function getWeatherDemandForMode(weather: WeatherInfo, mode: ServeMode = 'cold'): number {
  return mode === 'hot' ? weather.hotDemand : weather.coldDemand;
}

export function evaluateRecipeScore(recipe: Recipe): {
  score: number;
  label: string;
} {
  const mode: ServeMode = recipe.mode ?? 'cold';
  const idealCoffee = mode === 'hot' ? 3 : 2;
  const coffeeDiff = Math.abs(recipe.coffee - idealCoffee);
  const milkDiff = Math.abs(recipe.milk - 2);
  const sugarDiff = Math.abs(recipe.sugar - 2);

  const penalty = coffeeDiff * 0.14 + milkDiff * 0.12 + sugarDiff * 0.12;
  const score = Math.max(0.25, Math.min(1.15, 1.08 - penalty));

  if (score >= 0.95) return { score, label: 'Nikmat Sempurna! ☕' };
  if (score >= 0.78) return { score, label: 'Mantap 👍' };
  if (score >= 0.58) return { score, label: 'Lumayan 😐' };
  return { score, label: 'Kurang Pas 😖' };
}
