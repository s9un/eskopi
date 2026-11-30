=== ATURAN GAME ES KOPI (SALIN BAGIAN INI KE NOTEPAD) ===

(Catatan: Aturan akun bersama Google SSO, username, waktu GMT+7, & webhook Saweria terpusat ada di repo sgun-core/rules.md)

[A. CURRENCY & TOP-UP (BEANS)]
A1. Mata uang khusus game ini adalah BEANS (disimpan di lemonade.saves.beans_balance).
A2. Modal awal pemain baru adalah 150 BEANS.
A3. Pemain login dapat menambah modal BEANS melalui Saweria.co dengan kode pesan BEANS:<username>.
A4. Konversi top-up Saweria: Rp 1.000 = 100 BEANS (pembulatan ke bawah per Rp 10 = 1 BEANS), bersifat digital & non-refundable.

[B. SIKLUS HARIAN & PERSIAPAN (PREP PHASE)]
B1. Permainan berjalan per hari (Hari 1, Hari 2, dst.) dengan Cuaca (Hujan Sejuk, Berawan, Cerah, Panas Terik) dan Berita Harian acak.
B2. Sebelum membuka kedai, pemain membeli 4 bahan baku: Biji Kopi, Susu Segar, Gula Aren, dan Gelas Cup.
B3. Sisa Susu Segar akan basi habis di akhir hari (kecuali punya upgrade Kulkas Susu yang menyelamatkan 50% sisa susu).
B4. Pemain memilih Sajian Menu (Es Kopi / Cold atau Kopi Panas / Hot), mengatur Racikan (takaran Biji Kopi, Susu Segar, Gula Aren per gelas), dan Harga Jual (BEANS per gelas).
B5. Pengaruh cuaca terhadap sajian: Es Kopi (Cold) laris saat Cerah (120%) & Panas Terik (145%) tetapi sepi saat Hujan (55%), sedangkan Kopi Panas (Hot) laris saat Berawan (120%) & Hujan Sejuk (145%) tetapi sepi saat Panas Terik (55%).
B6. Skor racikan ideal: Es Kopi ideal (2 Kopi, 2 Susu, 2 Gula); Kopi Panas ideal (3 Kopi, 2 Susu, 2 Gula).

[C. LOKASI & UPGRADE]
C1. Tersedia 5 lokasi jualan dengan biaya sewa harian dan trafik berbeda: Teras Rumah (gratis), Area Kampus, Distrik Kantor, Area Mall (tahan hujan), dan Stasiun Kereta (tahan hujan).
C2. Tersedia 4 upgrade permanen: Mesin Espresso (seduh cepat, kurangi antrean kabur), Papan Neon Kopi (+25% trafik), Kulkas Susu (simpan 50% susu segar), dan Kanopi Kayu (+15% daya beli & kenyamanan).

[D. SIMULASI JUALAN, LAPORAN & LEADERBOARD]
D1. Saat kedai dibuka, pelanggan datang sesuai cuaca, lokasi, berita harian, popularitas, dan upgrade.
D2. Kepuasan pembeli dipengaruhi kecocokan racikan dengan cuaca, harga jual, dan ketersediaan stok.
D3. Di akhir hari tampil Laporan Harian (gelas terjual, pendapatan, sewa lokasi, laba bersih, susu basi, perubahan reputasi).
D4. Leaderboard mengurutkan barista berdasarkan saldo BEANS terbanyak dan total gelas terjual.

[E. PERFORMA & TAMPILAN]
E1. Menggunakan grafik 2D SVG + CSS ringan tanpa 3D WebGL agar berjalan lancar di browser HP spesifikasi rendah (low-end).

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
  - src/App.tsx — State utama game, Prep Phase, Simulasi Jualan, Laporan Harian, Auth/Saweria/Leaderboard
  - src/components/StandScene.tsx — Visual 2D SVG kedai kopi, cuaca, lokasi, dan animasi bubble pelanggan
  - src/data/gameData.ts — Data cuaca, 5 lokasi, 4 upgrade, berita harian, dan rumus skor racikan
  - src/lib/supabase.ts — `supabase` (public core) & `supabaseLemonade` (schema `lemonade`)
  - supabase/schema.sql — Schema terisolasi `lemonade` (`lemonade.saves`, `lemonade.get_leaderboard`)
