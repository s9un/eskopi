=== ATURAN GAME ES KOPI — IDLE TYCOON (SALIN BAGIAN INI KE NOTEPAD) ===

(Catatan: Aturan akun bersama Google SSO, username, waktu GMT+7, & webhook Saweria terpusat ada di repo sgun-core/rules.md)

[A. CURRENCY & TOP-UP (BEANS)]
A1. Mata uang khusus game ini adalah BEANS (disimpan di lemonade.saves.beans_balance).
A2. Modal awal pemain baru adalah 150 BEANS.
A3. Pemain login dapat menambah modal BEANS melalui Saweria.co dengan kode pesan BEANS:<username>.
A4. Konversi top-up Saweria: Rp 1.000 = 100 BEANS (pembulatan ke bawah per Rp 10 = 1 BEANS), bersifat digital & non-refundable.

[B. SIKLUS IDLE REAL-TIME, AUTO-RESTOCK & RACIKAN]
B1. Kedai kopi selalu buka secara real-time. Setiap 120 detik waktu nyata = 1 Hari Game, di mana Cuaca (Hujan Sejuk, Berawan, Cerah, Panas Terik) dan Berita Harian berganti otomatis dan sewa lokasi dipotong otomatis.
B2. Fitur Auto-Restock Supplier (ON default) otomatis membeli bahan (Biji Kopi, Susu Segar, Gula Aren, Gelas Cup) saat stok habis selama BEANS cukup. Jika saldo habis total, kedai tetap menjual kopi dasar agar tidak macet (soft-lock).
B3. Fitur Auto Cuaca (ON default) otomatis mengganti sajian antara Es Kopi (saat Cerah/Panas Terik) dan Kopi Panas (saat Berawan/Hujan Sejuk).
B4. Pengaruh cuaca terhadap sajian: Es Kopi (Cold) laris saat Cerah (120%) & Panas Terik (145%) tetapi sepi saat Hujan (55%), sedangkan Kopi Panas (Hot) laris saat Berawan (120%) & Hujan Sejuk (145%) tetapi sepi saat Panas Terik (55%).
B5. Skor racikan ideal: Es Kopi ideal (2 Kopi, 2 Susu, 2 Gula); Kopi Panas ideal (3 Kopi, 2 Susu, 2 Gula).
B6. Tombol aktif PROMO RUSH HOUR menggandakan kedatangan pelanggan 2x lipat selama 30 detik (cooldown 60 detik).

[C. LOKASI, UPGRADE, CABANG & OFFLINE EARNINGS]
C1. Tersedia 6 level lokasi jualan (urut dari terendah): Pinggir Jalan / roadside (gratis), Komplek Warga / residential, Taman Kota / park, Kawasan Kantor / office, Area Mall / mall (tahan hujan), dan Kedai Utama / bigstore (tahan hujan).
C2. Tersedia 4 upgrade permanen: Mesin Espresso Pro (+40% kecepatan seduh & anti antrean kabur), Papan Neon Coffee (+30% trafik), Kulkas & Supplier (diskon 25% semua bahan baku), dan Booth Kafe Kayu (+15% daya beli & batas offline naik jadi 12 jam).
C3. Tersedia 6 Cabang Franchise (Pinggir Jalan, Komplek, Taman Kota, Kantor, Mall, Kedai Utama) yang masing-masing dapat di-upgrade dari Lv.1 hingga Lv.10 untuk menghasilkan BEANS/menit secara kontinu.
C4. Offline Earnings: saat game dibuka kembali setelah ditutup minimal 1 menit, sistem menghitung pendapatan offline kedai + cabang (maksimal 8 jam, atau 12 jam dengan Booth Kafe Kayu).

[D. JENJANG KARIER, PRESTIGE (END GAME) & LEADERBOARD]
D1. Tersedia 6 Jenjang Karier (Barista Rumahan -> Kedai Hits -> Juragan Kopi -> Bos Franchise -> Taipan Kafe -> Legenda Es Kopi) dengan hadiah BEANS di tiap tier.
D2. Mencapai Tier 6 (Legenda Es Kopi: 1.000.000 BEANS, 30.000 gelas, 4 upgrade, 6 cabang, Reputasi 90%) memicu layar Victory/End Game serta membuka fitur Prestige (Pindah Kota Baru: reset progres harian untuk bonus permanen +50% semua pendapatan per level Prestige).
D3. Leaderboard mengurutkan barista berdasarkan saldo BEANS terbanyak dan total gelas terjual.

[E. PERFORMA & TAMPILAN]
E1. Menggunakan gaya visual retro pixelated 16-bit (SVG `crispEdges`, font `Pixelify Sans` & `JetBrains Mono`, animasi CSS `steps()`) tanpa 3D WebGL agar ringan dan lancar di browser HP low-end (seperti Redmi Note 10S).

[F. IDE BARU / TAMBAHAN (TULIS DI SINI SAAT DI JALAN)]
- (tulis ide baru di sini...)


=== REFERENSI TEKNIS (TIDAK PERLU DISALIN KE NOTEPAD) ===

- Instruksi AI saat menerima update rule dari user:
  1. Baca seluruh ide/catatan baru yang ditulis user pada bagian `[F. IDE BARU / TAMBAHAN]`.
  2. Implementasikan perubahan tersebut ke dalam kode (dan schema `lemonade` bila perlu).
  3. Pindahkan dan rapikan poin ide baru tersebut ke blok aturan yang sesuai (`[A]` s/d `[E]`) di `rules.md`, lalu kosongkan kembali `[F. IDE BARU / TAMBAHAN]` menjadi `- (tulis ide baru di sini...)`.
  4. Selalu perbarui `rules.md` setiap kali ada perubahan atau penambahan aturan game Es Kopi.
- Stack: Vite + React + TypeScript + Tailwind CSS + Supabase (`public` core + `lemonade` schema)
- File utama:
  - src/App.tsx — Loop Idle Real-Time, Offline Earnings, Auto-Restock, Prestige, Auth/Saweria/Leaderboard
  - src/components/StandScene.tsx — Diorama pixel art 16-bit kedai kopi, barista, antrean aktif, dan bubble emoticon
  - src/data/gameData.ts — Data cuaca, 5 lokasi, 4 upgrade, 5 cabang, 6 tier karier, berita harian, dan skor racikan
  - src/lib/supabase.ts — `supabase` (public core) & `supabaseLemonade` (schema `lemonade`)
  - supabase/schema.sql — Schema terisolasi `lemonade` (`lemonade.saves`, `lemonade.get_leaderboard`)
