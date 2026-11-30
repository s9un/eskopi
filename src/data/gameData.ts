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
  name: string;
  emoji: string;
  rent: number;
  baseCustomers: number;
  idealPrice: number;
  rainResistant: boolean;
  description: string;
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
    id: 'suburb',
    name: 'Kaki Lima Komplek',
    emoji: '🏡',
    rent: 0,
    baseCustomers: 22,
    idealPrice: 9,
    rainResistant: false,
    description: 'Gratis sewa! Cocok untuk modal awal meracik kopi.',
  },
  {
    id: 'campus',
    name: 'Area Kampus',
    emoji: '🎓',
    rent: 25,
    baseCustomers: 36,
    idealPrice: 12,
    rainResistant: false,
    description: 'Mahasiswa butuh asupan kafein setiap pagi!',
  },
  {
    id: 'office',
    name: 'Kawasan Kantor',
    emoji: '🏢',
    rent: 60,
    baseCustomers: 48,
    idealPrice: 16,
    rainResistant: false,
    description: 'Pekerja kantoran rela bayar lebih untuk kopi enak.',
  },
  {
    id: 'mall',
    name: 'Area Mall',
    emoji: '🏬',
    rent: 95,
    baseCustomers: 56,
    idealPrice: 18,
    rainResistant: true,
    description: 'Indoor nyaman, tetap ramai meski hujan deras.',
  },
  {
    id: 'station',
    name: 'Stasiun Commuter',
    emoji: '🚉',
    rent: 130,
    baseCustomers: 72,
    idealPrice: 15,
    rainResistant: true,
    description: 'Trafik penumpang super padat sepanjang hari!',
  },
];

export const UPGRADES: UpgradeInfo[] = [
  {
    id: 'espresso',
    name: 'Mesin Espresso Pro',
    emoji: '☕',
    cost: 120,
    description: 'Seduhan 2x lebih cepat, pelanggan tidak kabur dari antrean.',
  },
  {
    id: 'promo',
    name: 'Papan Neon Coffee',
    emoji: '📣',
    cost: 150,
    description: 'Menarik +25% lebih banyak pencinta kopi setiap hari.',
  },
  {
    id: 'cooler',
    name: 'Kulkas Susu',
    emoji: '❄️',
    cost: 180,
    description: 'Menjaga 50% sisa Susu Segar agar tidak basi di akhir hari.',
  },
  {
    id: 'canopy',
    name: 'Booth Kafe Kayu',
    emoji: '⛺',
    cost: 260,
    description: 'Menaikkan kepuasan & daya beli pelanggan +15%.',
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
    title: 'Minggu Ujian Kampus',
    effectText: 'Area Kampus mendapat +40% pengunjung pemburu kafein!',
    targetLocationId: 'campus',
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
