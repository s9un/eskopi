=== ATURAN GAME ES KOPI — IDLE TYCOON (SALIN BAGIAN INI KE NOTEPAD) ===

(Catatan: Aturan akun bersama Google SSO, username, waktu GMT+7, & webhook Saweria terpusat ada di repo sgun-core/rules.md)

[A. DUAL CURRENCY: BEANS & BCOIN]
A1. Game ini menggunakan 2 mata uang: BEANS (mata uang premium, disimpan di `eskopi.saves.beans_balance`) dan BCoin (mata uang transaksi in-game, disimpan di `eskopi.saves.bcoin_balance`).
A2. Modal awal pemain baru adalah 0 BEANS dan 150 BCoin.
A3. Pemain login dapat melakukan top-up BEANS melalui Saweria.co dengan kode pesan `BEANS:<username>` (konversi: Rp 1.000 = 100 BEANS, pembulatan ke bawah per Rp 10 = 1 BEANS, bersifat digital & non-refundable).
A4. Menu khusus `💎 BEANS` di dock bawah menyediakan:
    - Konversi BEANS ke BCoin dengan kurs seimbang `1 BEANS = 10 BCoin` (Rp 1.000 = 100 BEANS = 1.000 BCoin), tersedia paket 10 / 50 / 100 / 500 BEANS.
    - ⚡ Turbo Pendapatan 2x (5 Menit): `25 BEANS` (menggandakan pendapatan penjualan & pasif cabang 2x selama 300 detik).
    - 🔥 Instan Rush Hour 2x (30 Detik): `10 BEANS` (langsung mengaktifkan 2x pembeli tanpa menunggu cooldown).
    - 🌤️ Ubah Cuaca Sekarang: `15 BEANS` per pilihan cuaca (Hujan Sejuk, Berawan, Cerah, Panas Terik).
A5. BCoin digunakan untuk seluruh transaksi in-game: beli bahan baku, penjualan kopi, sewa lokasi, upgrade permanen, cabang franchise, hadiah jenjang karier, Prestige, serta peringkat Leaderboard.

[B. SIKLUS IDLE REAL-TIME, AUTO-RESTOCK & RACIKAN]
B1. Kedai kopi selalu buka secara real-time. Setiap 120 detik waktu nyata = 1 Hari Game, di mana Cuaca (Hujan Sejuk, Berawan, Cerah, Panas Terik) dan Berita Harian berganti otomatis dan sewa lokasi dipotong otomatis (jika BCoin tidak cukup, kedai otomatis pindah ke Kedai Ruko / smallstore yang gratis).
B2. Fitur Auto-Restock Supplier (ON default) otomatis membeli bahan (Biji Kopi, Susu Segar, Gula Aren, Gelas Cup) saat stok habis selama BCoin cukup. Jika saldo habis total, kedai tetap menjual kopi dasar agar tidak macet (soft-lock).
B3. Fitur Auto Cuaca (ON default) otomatis mengganti sajian antara Es Kopi (saat Cerah/Panas Terik) dan Kopi Panas (saat Berawan/Hujan Sejuk).
B4. Pengaruh cuaca terhadap sajian: Es Kopi (Cold) laris saat Cerah (120%) & Panas Terik (145%) tetapi sepi saat Hujan (55%), sedangkan Kopi Panas (Hot) laris saat Berawan (120%) & Hujan Sejuk (145%) tetapi sepi saat Panas Terik (55%).
B5. Skor racikan ideal: Es Kopi ideal (2 Kopi, 2 Susu, 2 Gula); Kopi Panas ideal (3 Kopi, 2 Susu, 2 Gula).
B6. Tombol aktif PROMO RUSH HOUR menggandakan kedatangan pelanggan 2x lipat selama 30 detik (cooldown 60 detik).
B7. Sistem Antrean & Transaksi Tersinkronisasi: pejalan kaki terdekat dapat berbelok masuk ke slot antrean terdepan yang masih kosong (antrean berjajar ke samping). Penambahan BCoin maupun komplain (👍 / 😠) hanya terjadi dan melekat saat ada karakter pembeli berdiri di kasir (slot 0), lalu pembeli berjalan pulang menyusuri trotoar ke kiri atau kanan secara acak membawa gelas kopi.

[C. LOKASI, UPGRADE, CABANG & OFFLINE EARNINGS]
C1. Tersedia 6 level lokasi jualan (urut dari terendah): Kedai Ruko / smallstore (gratis), Komplek Warga / residential, Taman Kota / park, Kawasan Kantor / office, Area Mall / mall (tahan hujan), dan Kedai Utama / bigstore (tahan hujan).
C2. Tersedia 4 upgrade permanen: Mesin Espresso Pro (+40% kecepatan seduh & anti antrean kabur), Papan Neon Coffee (+30% trafik), Kulkas & Supplier (diskon 25% semua bahan baku), dan Booth Kafe Kayu (+15% daya beli & batas offline naik jadi 12 jam).
C3. Tersedia 6 Cabang Franchise (Kedai Ruko, Komplek, Taman Kota, Kantor, Mall, Kedai Utama) yang masing-masing dapat di-upgrade dari Lv.1 hingga Lv.10 untuk menghasilkan BCoin/menit secara kontinu.
C4. Offline Earnings: saat game dibuka kembali setelah ditutup minimal 1 menit, sistem menghitung pendapatan offline kedai + cabang (maksimal 8 jam, atau 12 jam dengan Booth Kafe Kayu).

[D. JENJANG KARIER, PRESTIGE (END GAME) & LEADERBOARD]
D1. Tersedia 6 Jenjang Karier (Barista Rumahan -> Kedai Hits -> Juragan Kopi -> Bos Franchise -> Taipan Kafe -> Legenda Es Kopi) dengan hadiah BCoin di tiap tier.
D2. Mencapai Tier 6 (Legenda Es Kopi: 1.000.000 BCoin, 30.000 gelas, 4 upgrade, 6 cabang, Reputasi 90%) memicu layar Victory/End Game serta membuka fitur Prestige (Pindah Kota Baru: reset progres harian & saldo BCoin tanpa menghapus saldo BEANS, untuk bonus permanen +50% semua pendapatan per level Prestige).
D3. Leaderboard mengurutkan barista berdasarkan saldo BCoin terbanyak dan total gelas terjual.

[E. PERFORMA & TAMPILAN]
E1. Menggunakan gaya visual retro pixelated 16-bit (background venue 16:9 `public/locations/*.jpg`, 8 sprite karakter 4-sisi `public/sprites/char1.png`–`char8.png`, font `Pixelify Sans` & `JetBrains Mono`, animasi CSS `steps()`) tanpa 3D WebGL agar ringan dan lancar di browser HP low-end (seperti Redmi Note 10S) serta tetap proporsional di desktop (`max-w-3xl`).
E2. Depth layering & animasi venue: keenam venue (`smallstore`, `residential`, `park`, `office`, `mall`, `bigstore`) memakai background `bg.jpg` dan sprite barista 4-frame (`barista.png`) terkalibrasi per meja kasir yang menuang kopi tiap ada pembeli; di `bigstore`, pejalan kaki mengikuti kemiringan trotoar (`z-10`) di belakang `banner` & `motor` (`z-20`); di `smallstore`, `residential`, `office`, & `mall`, karakter berjalan lurus kanan–kiri; di `park`, karakter berjalan lurus kanan–kiri di belakang semak kiri & kanan (`z-20`).

[F. IDE BARU / TAMBAHAN (TULIS DI SINI SAAT DI JALAN)]
- (tulis ide baru di sini...)


=== REFERENSI TEKNIS (TIDAK PERLU DISALIN KE NOTEPAD) ===

- Instruksi AI saat menerima update rule dari user:
  1. Baca seluruh ide/catatan baru yang ditulis user pada bagian `[F. IDE BARU / TAMBAHAN]`.
  2. Implementasikan perubahan tersebut ke dalam kode (dan schema `eskopi` bila perlu).
  3. Pindahkan dan rapikan poin ide baru tersebut ke blok aturan yang sesuai (`[A]` s/d `[E]`) di `rules.md`, lalu kosongkan kembali `[F. IDE BARU / TAMBAHAN]` menjadi `- (tulis ide baru di sini...)`.
  4. Selalu perbarui `rules.md` setiap kali ada perubahan atau penambahan aturan game Es Kopi.
- Stack: Vite + React + TypeScript + Tailwind CSS + Supabase (`public` core + `eskopi` schema)
- File utama:
  - src/App.tsx — Loop Idle Real-Time, Offline Earnings, Auto-Restock, Prestige, Auth/Saweria/Leaderboard
  - src/components/StandScene.tsx — Diorama pixel art 16-bit kedai kopi, barista, antrean aktif, dan bubble emoticon
  - src/data/gameData.ts — Data cuaca, 6 lokasi, 4 upgrade, 6 cabang, 6 tier karier, berita harian, dan skor racikan
  - src/lib/supabase.ts — `supabase` (public core) & `supabaseEskopi` (schema `eskopi`)
  - supabase/schema.sql — Schema terisolasi `eskopi` (`eskopi.saves`, `eskopi.get_leaderboard`)
