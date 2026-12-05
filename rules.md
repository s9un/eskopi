=== ATURAN GAME ES KOPI — IDLE TYCOON (SALIN BAGIAN INI KE NOTEPAD) ===

(Catatan: Aturan akun bersama Google SSO, username, waktu GMT+7, & webhook Saweria terpusat ada di repo sgun-core/rules.md)

[A. DUAL CURRENCY: BEANS & BCOIN]
A1. Game ini menggunakan 2 mata uang: BEANS (mata uang premium, disimpan di `eskopi.saves.beans_balance`) dan BCoin (mata uang transaksi in-game, disimpan di `eskopi.saves.bcoin_balance`).
A2. Modal awal pemain baru adalah 0 BEANS dan 150 BCoin.
A3. Pemain login dapat melakukan top-up BEANS melalui Saweria.co dengan kode pesan `BEANS:<username>` (konversi: Rp 1.000 = 100 BEANS, pembulatan ke bawah per Rp 10 = 1 BEANS, bersifat digital & non-refundable).
A4. Menu khusus `💎 BEANS` di dock bawah menyediakan:
    - Konversi BEANS ke BCoin dengan kurs seimbang `1 BEANS = 10 BCoin` (Rp 1.000 = 100 BEANS = 1.000 BCoin), tersedia paket 10 / 50 / 100 / 500 BEANS.
    - ⚡ Turbo Pendapatan 2x (5 Menit): `25 BEANS` (menggandakan pendapatan penjualan & pasif cabang 2x selama 300 detik; masa aktif `income_boost_until` tersimpan ke DB/lokal sehingga tahan refresh dan tidak dapat ditumpuk saat masih aktif).
    - 💎 Mega Rush Hour 4x (3 Hari Game): `10 BEANS` (meningkatkan pejalan kaki `4x` dengan faktor konversi pembeli `2.25x`; tersedia langsung di bawah tombol Rush Hour dock bawah & di menu BEANS; state `rush_until_day`, `rush_multiplier` tersimpan ke DB/lokal dan hanya 1 jenis Rush Hour yang boleh aktif dalam satu waktu).
    - 👨‍🍳 Hire Barista Profesional (180 Hari Game): `20 BEANS` (otomatis menyesuaikan sajian Es Kopi / Kopi Panas sesuai cuaca setiap ganti hari; masa aktif `pro_barista_until_day` tersimpan ke DB/lokal sehingga tahan refresh, ikut terbawa saat Prestige, dan tidak dapat ditumpuk saat masih aktif).
A5. BCoin digunakan untuk seluruh transaksi in-game: beli bahan baku, penjualan kopi, sewa lokasi, upgrade permanen, cabang franchise, hadiah jenjang karier, Prestige, serta peringkat Leaderboard.

[B. SIKLUS IDLE REAL-TIME, AUTO-RESTOCK & RACIKAN]
B1. Kedai kopi selalu buka secara real-time. Setiap 120 detik waktu nyata = 1 Hari Game, di mana Cuaca (Hujan Sejuk, Berawan, Cerah, Panas Terik) dan Berita Harian berganti otomatis dan sewa lokasi dipotong otomatis (jika BCoin tidak cukup, kedai otomatis pindah ke Komplek Warga / residential yang gratis).
B2. Tanpa Stok Manual (HPP Otomatis per Gelas): pemain tidak perlu membeli stok bahan baku secara manual. Setiap gelas terjual otomatis memotong biaya bahan (HPP) sesuai takaran racikan (Biji Kopi `1 BC`, Susu `0.5 BC`, Gula `0.5 BC`, Gelas `0.5 BC`), lalu langsung menambahkan laba bersih ke BCoin (minimum `+1 BC` per gelas agar tidak soft-lock).
B3. Barista Profesional vs Manual: tanpa Barista Profesional, pemain wajib mengganti sajian Es Kopi (Cold) / Kopi Panas (Hot) secara manual tiap cuaca berganti. Dengan Hire Barista Profesional (20 BEANS untuk 180 hari game), sajian otomatis menyesuaikan cuaca setiap hari.
B4. Pengaruh cuaca terhadap sajian & trafik pejalan kaki:
    - Es Kopi (Cold) laris saat Cerah (120%) & Panas Terik (145%), sepi saat Hujan (55%).
    - Kopi Panas (Hot) laris saat Berawan (120%) & Hujan Sejuk (145%), sepi saat Panas Terik (55%).
    - Trafik pejalan kaki & pembeli ikut dipengaruhi cuaca: Cerah (`1.10x`), Berawan (`1.00x`), Panas Terik (`0.90x`), Hujan Sejuk (`0.65x`), dengan roll harian anti-ulang (Cerah 32%, Panas Terik 25%, Berawan 23%, Hujan Sejuk 20%).
    - Khusus Area Mall (`mall`, indoor AC), pengaruh cuaca pada minat kopi diredam 70% (tersisa 30%) dan trafik pejalan kaki tetap `1.00x`. Lokasi lain termasuk Kedai Utama (`bigstore`) terpengaruh penuh oleh cuaca.
B5. Skor racikan ideal menyesuaikan varian menu kopi & sajian Hot/Cold yang dipilih (mis. Kopi Susu Klasik Es: 2/2/2, Panas: 3/2/2; Kopi Gula Aren lebih manis; Cold Brew lebih pekat).
B8. Variasi Menu Kopi (`active_menu_id`): tersedia 5 varian menu yang terbuka otomatis saat lokasi terkait di-unlock — **Kopi Susu Klasik** (`1.0x`, Komplek Warga), **Kopi Gula Aren** (`1.25x`, Taman Kota), **Caramel Macchiato** (`1.55x`, Kawasan Kantor), **Cold Brew Reserve** (`1.9x`, Area Mall), dan **Matcha Espresso Fusion** (`2.35x`, Kedai Ruko). Menu baru memiliki harga jual ideal lebih tinggi dan resep idealnya masing-masing (maks slider harga 120 BC).
B9. Ringkasan Laba & Resep Rahasia (`discovered_recipes`): HUD atas dan tab `Racikan` menampilkan estimasi total pendapatan bersih per menit (`BC/mnt`, gabungan kedai + cabang). Jika pemain menemukan takaran racikan tepat sesuai resep ideal suatu menu, menu tersebut tercatat sebagai **Resep Rahasia** yang memberi bonus permanen **+5% laba kedai per resep** (maks +25% untuk 5 menu, terbawa lintas Prestige).
B6. Sistem Rush Hour (satuan Hari Game & tersimpan ke DB `rush_until_day`, `rush_multiplier`, `rush_cooldown_until_day`):
    - **🔥 Rush Hour Gratis (2x):** durasi **1 hari game** (cooldown **3 hari game**), menggandakan pejalan kaki `2x` dengan faktor pembeli aktual `1.5x`.
    - **💎 Mega Rush Hour (`10 BEANS`, 4x):** durasi **3 hari game**, meningkatkan pejalan kaki `4x` dengan faktor pembeli aktual `2.25x` (jeda minimal layanan `0.55 detik`).
    - Kedua tombol berada di dock bawah dalam satu lokasi. Hanya **satu** Rush Hour yang bisa aktif dalam satu waktu; saat salah satu aktif, tombol lainnya otomatis terkunci (`disabled`).
B7. Sistem Antrean Proporsional, Tap-to-Serve, & Transaksi Tersinkronisasi: pejalan kaki yang lewat dapat berbelok masuk ke antrean (maksimal 10 orang, berjajar rapat ke samping) secara proporsional sesuai kombinasi Cuaca, Rush Hour, dan level Upgrade (Toa Promo & Booth Kafe), sehingga sebagian karakter tetap berjalan lewat. Pemain juga bisa men-tap/klik area kedai (ala game Tahu Bulat, dengan jeda pengaman 200 ms per tap, disertai efek visual `⚡ Seduh!` dan petunjuk `👆 Tap kedai`) untuk memanggil pejalan kaki terdekat masuk antrean dan mempercepat proses seduh di kasir. Penambahan BCoin maupun komplain (👍 / 😠) hanya terjadi dan melekat saat ada karakter pembeli berdiri di kasir (slot 0), lalu pembeli berjalan pulang menyusuri trotoar ke kiri atau kanan secara acak membawa gelas kopi.

[C. LOKASI, UPGRADE, CABANG & OFFLINE EARNINGS]
C1. Tersedia 6 level lokasi jualan (urut dari terendah) yang harus di-unlock bertahap per Prestige (`unlocked_locations`) dengan syarat Reputasi, Penjualan Tercatat, Biaya Izin, dan bayar sewa harian di muka saat pindah:
    - Lv.1 Komplek Warga (`residential`): Terbuka awal, sewa gratis.
    - Lv.2 Taman Kota (`park`): Rep 35%, 250 gelas, Izin 600 BC, Sewa 40 BC/hari.
    - Lv.3 Kawasan Kantor (`office`): Rep 50%, 1.500 gelas, Izin 3.500 BC, Sewa 110 BC/hari.
    - Lv.4 Area Mall (`mall`, indoor AC — pengaruh cuaca diredam): Rep 65%, 6.000 gelas, Izin 15.000 BC, Sewa 260 BC/hari.
    - Lv.5 Kedai Ruko (`smallstore`): Rep 78%, 20.000 gelas, Izin 60.000 BC, Sewa 600 BC/hari.
    - Lv.6 Kedai Utama (`bigstore`, pengaruh cuaca penuh): Rep 88%, 50.000 gelas, Izin 220.000 BC, Sewa 1.400 BC/hari.
C2. Tersedia 4 upgrade peralatan bertingkat (`Lv.1`–`Lv.10`, kurva biaya `1.9^level`, tersimpan di `upgrade_levels`): Mesin Espresso Pro (+12% kecepatan seduh/level & anti antrean kabur), Papan Neon & Toa Promo (+10% trafik/level), Kulkas & Supplier (diskon 4% biaya bahan/HPP per level, maks -40%), dan Booth & Dekorasi Kafe (+5% daya beli & +0,5 jam batas offline per level, maks 13 jam).
C3. Tersedia 6 Cabang Franchise (Komplek, Taman Kota, Kantor, Mall, Kedai Ruko, Kedai Utama; ROI ~1,6–5 jam, kurva biaya `1.6^level`) yang masing-masing baru dapat dibuka setelah Lokasi area terkait di-unlock di tab Lokasi, lalu dapat di-upgrade dari Lv.1 hingga Lv.10 untuk menghasilkan BCoin/menit secara kontinu.
C4. Offline Earnings & Sinkronisasi Akun: saat game dibuka kembali setelah ditutup minimal 5 menit, sistem menghitung pendapatan offline kedai (laba bersih harga wajar dikurangi HPP, efisiensi 45%) + cabang (maksimal 8 jam, atau hingga 13 jam dengan Booth & Dekorasi Kafe Lv.10). Progres otomatis tersimpan di `localStorage` setiap perubahan; untuk pemain login, transaksi penting (belanja bahan, upgrade, cabang, klaim karier, prestige, aksi BEANS) langsung tersimpan ke DB (`eskopi.saves`), sedangkan progres idle/pengaturan disinkronkan ke DB tiap 60 detik dan saat tab disembunyikan. Jika masih ada transaksi DB yang tertunda/gagal atau `localStorage` gagal menyimpan saat refresh/tutup tab, browser menampilkan konfirmasi peringatan sebelum keluar. Jika pemain bermain sebagai tamu lalu baru mendaftar, progres tamu otomatis tersimpan ke DB; jika login ke akun yang sudah punya save di DB saat browser juga punya progres baru, muncul pilihan pakai Data Cloud atau Progres Lokal (saldo BEANS Cloud tetap aman).

[D. JENJANG KARIER, PRESTIGE (END GAME) & LEADERBOARD]
D1. Tersedia 6 Jenjang Karier (Barista Rumahan -> Kedai Hits -> Juragan Kopi -> Bos Franchise -> Taipan Kafe -> Legenda Es Kopi) dengan hadiah BCoin di tiap tier.
D2. Mencapai Tier 6 (Legenda Es Kopi: 2.500.000 BCoin × `(1 + prestigeLevel)`, 80.000 gelas, 4 upgrade, 6 cabang, Reputasi 90%) memicu layar Victory/End Game serta membuka fitur Prestige (Pindah Kota Baru: reset progres harian, lokasi ke `residential`, & saldo BCoin tanpa menghapus saldo BEANS, untuk bonus permanen +50% semua pendapatan per level Prestige).
D3. Leaderboard mengurutkan barista berdasarkan saldo BCoin terbanyak dan total gelas terjual.
D4. Absen Harian & Misi Harian (reset pukul 00:00 WIB / GMT+7, tersimpan di `daily_streak`, `last_checkin_date`, `daily_state` pada tab `Ekspansi -> Harian`):
    - **Absen Harian (Streak 7 Hari):** hadiah BCoin bertingkat sesuai level lokasi & Prestige, dan Hari ke-7 berhadiah **+5 BEANS**.
    - **3 Misi Harian:** Jual 100 gelas, Tap kedai 40x, dan Upgrade alat/cabang 2x; jika ketiga misi selesai & diklaim pada hari yang sama, pemain mendapat **Bonus Sapu Bersih +2 BEANS**.
D5. Prestasi Jangka Panjang (`claimed_achievements`, permanen lintas Prestige di tab `Ekspansi -> Target`): tersedia 8 prestasi permanen (10rb/100rb/1jt gelas, 5 Resep Rahasia, semua 4 upgrade Lv.10, semua 6 cabang Lv.10, Prestige Lv.1, & Prestige Lv.5) berhadiah total **160 BEANS**.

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
  - src/App.tsx — Loop Idle Real-Time, Offline Earnings, Prestige, Signed Local Cache, Auth/Saweria/Leaderboard
  - src/components/StandScene.tsx — Diorama pixel art 16-bit kedai kopi, barista, antrean aktif, dan bubble emoticon
  - src/data/gameData.ts — Data cuaca, 6 lokasi, 5 menu kopi, 4 upgrade, 6 cabang, 6 tier karier, 8 prestasi, misi harian, dan skor racikan
  - src/lib/supabase.ts — `supabase` (public core) & `supabaseEskopi` (schema `eskopi`)
  - supabase/schema.sql — Schema terisolasi `eskopi` (`eskopi.saves`, trigger anti-cheat `guard_saves_mutation`, RPC server `spend_beans`/`claim_daily_checkin`/`claim_daily_bonus`/`claim_achievement`, & `eskopi.get_leaderboard`)
