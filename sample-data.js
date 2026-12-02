/*!
 * Hnfz Analyst™ — Copyright (c) 2026 T. Hanif A. All Rights Reserved.
 * Unauthorized copying, cloning, or redistribution is strictly prohibited.
 * Official site: https://hnfzanalyst.github.io
 */

/**
 * Bank topik populer Radar (4 kategori × 12 topik segar bebas jargon)
 * & 3 skenario data contoh realistis Lab untuk Hnfz Analyst™ (Radar & Lab).
 */

export const RADAR_TOPIC_CATEGORIES = {
  'ide-bisnis': {
    id: 'ide-bisnis',
    label: 'Ide Bisnis',
    topics: [
      {
        badge: 'Olahraga & Komunitas',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Bisnis lapangan Padel & komunitas lari di 2026',
      },
      {
        badge: 'Kuliner Lokal',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Tren bisnis matcha & kopi susu lokal di 2026',
      },
      {
        badge: 'Jasa Digital',
        badgeBg: 'bg-[#E0F2FE]',
        prompt: 'Usaha sampingan jasa AI & konten video pendek untuk UMKM',
      },
      {
        badge: 'Gaya Hidup Sehat',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Peluang katering sehat harian untuk pekerja kantoran',
      },
      {
        badge: 'Hewan Peliharaan',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Bisnis hotel kucing, grooming panggilan & pakan premium',
      },
      {
        badge: 'Hiburan Anak Muda',
        badgeBg: 'bg-[#E0F2FE]',
        prompt: 'Peluang bisnis studio foto mandiri (self-photo) tematik di kota Tier-2',
      },
      {
        badge: 'Kuliner Praktis',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Usaha lauk beku (frozen food) rumahan tanpa pengawet untuk keluarga muda',
      },
      {
        badge: 'Otomotif Harian',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Bisnis cuci helm ekspres & perawatan sepatu otomatis di area kampus',
      },
      {
        badge: 'Parfum Lokal',
        badgeBg: 'bg-[#E0F2FE]',
        prompt: 'Peluang brand parfum lokal ukuran saku (travel size) di bawah Rp100 ribu',
      },
      {
        badge: 'Sewa Perlengkapan',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Bisnis sewa alat kemah (camping) & kamera aksi untuk liburan akhir pekan',
      },
      {
        badge: 'Roti & Kudapan',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Tren toko roti sourdough & kue basah modern porsi kecil',
      },
      {
        badge: 'Edukasi Anak',
        badgeBg: 'bg-[#E0F2FE]',
        prompt: 'Usaha kelas koding, robotik & bahasa Inggris interaktif untuk anak SD',
      },
    ],
  },
  'cek-hype': {
    id: 'cek-hype',
    label: 'Cek Hype',
    topics: [
      {
        badge: 'Tren vs Musiman',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Olahraga Padel di Indonesia: tren jangka panjang atau sekadar ikut-ikutan?',
      },
      {
        badge: 'Koleksi & Gen Z',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Tren blind box & gantungan tas karakter koleksi di kalangan Gen Z',
      },
      {
        badge: 'Tech & Setup',
        badgeBg: 'bg-[#E0F2FE]',
        prompt: 'Pasar perlengkapan gaming wireless harga terjangkau di Indonesia',
      },
      {
        badge: 'Sepatu Lari',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Booming sepatu lari brand lokal: beneran awet atau menang viral?',
      },
      {
        badge: 'Kuliner Viral',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Tren cokelat Dubai, mochi & dessert viral: berapa lama biasanya bertahan?',
      },
      {
        badge: 'Gaya Busana',
        badgeBg: 'bg-[#E0F2FE]',
        prompt: 'Tren baju thrift & gaya vintage Jepang di kalangan mahasiswa',
      },
      {
        badge: 'Perangkat Kerja',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Tren keyboard mekanik custom & meja kerja ergonomis di rumah',
      },
      {
        badge: 'Kebugaran',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Studio Pilates & kelas olahraga butik: pasarnya masih tumbuh atau mulai jenuh?',
      },
      {
        badge: 'Minuman Sehat',
        badgeBg: 'bg-[#E0F2FE]',
        prompt: 'Minuman kolagen & jus cold-pressed: kebutuhan rutin atau tren sesaat?',
      },
      {
        badge: 'Gawai Pintar',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Cincin pintar (smart ring) & jam tangan lari murah di pasar Indonesia',
      },
      {
        badge: 'Wisata Singkat',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Tren glamping & kabin estetik dekat kota besar saat akhir pekan',
      },
    ],
  },
  komparasi: {
    id: 'komparasi',
    label: 'Komparasi',
    topics: [
      {
        badge: 'Persaingan Produk',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Skincare lokal vs Korea: siapa yang lebih unggul di 2026?',
      },
      {
        badge: 'Kanal Jualan',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Jualan di Shopee vs TikTok Shop untuk brand lokal yang baru mulai',
      },
      {
        badge: 'Mobilitas Kota',
        badgeBg: 'bg-[#E0F2FE]',
        prompt: 'Motor listrik vs motor bensin untuk pemakaian harian di kota besar',
      },
      {
        badge: 'Model Bisnis F&B',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Buka kedai kopi ruko kecil vs gerobak kopi keliling: mana lebih cepat balik modal?',
      },
      {
        badge: 'Strategi Promosi',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Endorse kreator mikro (micro-influencer) vs pasang iklan berbayar untuk UMKM',
      },
      {
        badge: 'Tablet vs Laptop',
        badgeBg: 'bg-[#E0F2FE]',
        prompt: 'Tablet plus keyboard vs laptop tipis Rp7 jutaan untuk kuliah & kerja mobile',
      },
      {
        badge: 'Kopi vs Teh',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Gerai teh buah segar vs kopi susu gula aren di area kampus & sekolah',
      },
      {
        badge: 'Belanja Harian',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Belanja sayur lewat aplikasi instan vs minimarket dekat rumah di kota besar',
      },
      {
        badge: 'Sistem Bayar',
        badgeBg: 'bg-[#E0F2FE]',
        prompt: 'Langganan bulanan vs beli putus sekali bayar untuk aplikasi produktivitas',
      },
      {
        badge: 'Layanan Ekspedisi',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Kurir instan dalam kota vs pengiriman reguler gratis ongkir untuk bisnis kuliner',
      },
      {
        badge: 'Karier Digital',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Kerja lepas (freelance) klien luar negeri vs bangun agensi lokal sendiri',
      },
    ],
  },
  'riset-kuliah': {
    id: 'riset-kuliah',
    label: 'Riset Kuliah',
    topics: [
      {
        badge: 'Keuangan Gen Z',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Perilaku belanja tunda bayar (Paylater) & cicilan Gen Z Indonesia',
      },
      {
        badge: 'Ekonomi Digital',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Adopsi dompet digital & pembayaran QRIS pada pedagang kota Tier-2',
      },
      {
        badge: 'Otomotif & Energi',
        badgeBg: 'bg-[#E0F2FE]',
        prompt: 'Peta persaingan mobil listrik (EV) di pasar Indonesia',
      },
      {
        badge: 'Dunia Kerja',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Dampak otomasi AI terhadap lowongan kerja lulusan baru (fresh graduate)',
      },
      {
        badge: 'Belanja Live',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Pengaruh siaran langsung (live shopping) terhadap belanja impulsif mahasiswa',
      },
      {
        badge: 'Lingkungan & Ritel',
        badgeBg: 'bg-[#E0F2FE]',
        prompt: 'Minat konsumen muda terhadap kemasan isi ulang (refill) & produk ramah lingkungan',
      },
      {
        badge: 'Hiburan & Musik',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Ekonomi konser musik & festival akhir pekan terhadap UMKM perhotelan lokal',
      },
      {
        badge: 'Pertanian Modern',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Peluang rantai pasok sayur langsung dari petani ke restoran kota besar',
      },
      {
        badge: 'Pendidikan Daring',
        badgeBg: 'bg-[#E0F2FE]',
        prompt: 'Pergeseran minat bootcamp karier intensif vs kursus mandiri singkat',
      },
      {
        badge: 'Kesehatan Mental',
        badgeBg: 'bg-[#D9F99D]',
        prompt: 'Tren penggunaan aplikasi konseling daring di kalangan pekerja muda perkotaan',
      },
      {
        badge: 'Hunian Perkotaan',
        badgeBg: 'bg-[#CCFBF1]',
        prompt: 'Preferensi kost eksklusif (co-living) dekat transportasi umum vs sewa rumah pinggiran',
      },
    ],
  },
};

export const SAMPLE_DATASETS = {
  umkm: {
    id: 'umkm',
    name: 'Evaluasi Penjualan & Margin UMKM',
    filename: 'penjualan_margin_umkm_2026.csv',
    badge: 'UMKM & Laba',
    rowCountLabel: '18 baris',
    chartUnits: { primary: 'Rp jt', secondary: '%' },
    description:
      'Data penjualan bulanan, diskon, biaya iklan, persentase laba kotor, dan tingkat retur di Shopee, Tokopedia, TikTok Shop & Toko Offline.',
    suggestedGoal:
      'Evaluasi tren omzet vs biaya iklan bulanan, produk/kanal dengan margin laba paling sehat, serta penyebab lonjakan retur.',
    csv: `bulan,lini_produk,kanal_penjualan,unit_terjual,omzet_juta,diskon_persen,biaya_iklan_juta,margin_kotor_persen,retur_persen
2026-01,Kopi Susu Literan,Shopee,420,35.7,8,4.2,38.5,1.4
2026-01,Matcha Ceremonial,TikTok Shop,310,34.1,10,5.1,42.0,1.9
2026-01,Pastry Frozen,Tokopedia,265,21.2,6,2.4,34.0,2.6
2026-02,Kopi Susu Literan,Toko Offline,390,35.1,0,1.2,46.5,0.5
2026-02,Matcha Ceremonial,TikTok Shop,485,51.4,12,7.4,40.2,2.1
2026-02,Hampers Musiman,TikTok Shop,290,40.6,32,9.8,14.5,11.8
2026-03,Kopi Susu Literan,Shopee,510,43.4,7,4.8,39.2,1.5
2026-03,Matcha Ceremonial,Shopee,440,48.4,8,5.3,43.1,1.7
2026-03,Pastry Frozen,TikTok Shop,340,24.5,28,6.9,16.8,13.4
2026-04,Kopi Susu Literan,Toko Offline,460,41.4,0,1.5,47.0,0.4
2026-04,Matcha Ceremonial,TikTok Shop,610,64.7,9,8.2,41.8,1.8
2026-04,Hampers Musiman,Shopee,520,78.0,10,7.5,36.4,2.3
2026-05,Kopi Susu Literan,Shopee,545,46.3,6,4.9,40.1,1.3
2026-05,Matcha Ceremonial,Toko Offline,355,40.8,0,1.6,48.5,0.6
2026-05,Pastry Frozen,Tokopedia,295,23.6,7,2.6,33.5,2.8
2026-06,Kopi Susu Literan,TikTok Shop,590,49.6,11,6.4,36.8,2.0
2026-06,Matcha Ceremonial,TikTok Shop,690,73.8,8,8.9,42.6,1.6
2026-06,Pastry Frozen,TikTok Shop,275,19.2,35,7.2,12.2,15.1`,
  },

  ulasan: {
    id: 'ulasan',
    name: 'Analisis Review Pelanggan',
    filename: 'analisis_ulasan_pelanggan_2026.csv',
    badge: 'Kepuasan & Produk',
    rowCountLabel: '18 baris',
    chartUnits: { primary: '%', secondary: 'bintang (1–5)' },
    description:
      'Rekap rating bintang, keluhan kemasan, kecepatan pengiriman, dan persentase beli ulang pelanggan di berbagai wilayah.',
    suggestedGoal:
      'Pantau tren beli ulang vs keluhan kemasan per bulan, serta bandingkan rating bintang antar lini produk dan wilayah.',
    csv: `bulan,lini_produk,wilayah_kirim,jumlah_ulasan,rating_bintang,keluhan_kemasan_persen,rata_hari_kirim,beli_ulang_persen,topik_komentar_utama
2026-01,Serum Niacinamide,Jabodetabek,340,4.85,1.8,1.4,44.2,Tekstur ringan & cepat meresap
2026-01,Sunscreen Gel SPF50,Jawa Barat,290,4.78,2.1,1.9,41.5,Tidak whitecast & nyaman dipakai
2026-01,Toner Eksfoliasi Botol Kaca,Luar Jawa,165,3.62,21.4,5.8,16.0,Botol rembes & kardus penyok saat tiba
2026-02,Serum Niacinamide,Jawa Timur,310,4.81,2.4,2.3,42.8,Kulit lebih cerah dalam 2 minggu
2026-02,Moisturizer Ceramide,Jabodetabek,385,4.88,1.2,1.3,48.6,Cocok untuk kulit sensitif
2026-02,Toner Eksfoliasi Botol Kaca,Sumatera,180,3.55,24.0,6.2,14.8,Segel tutup kurang rapat di perjalanan jauh
2026-03,Sunscreen Gel SPF50,Jabodetabek,420,4.84,1.5,1.4,45.9,Beli ulang karena harga terjangkau
2026-03,Moisturizer Ceramide,Jawa Tengah,275,4.79,2.2,2.1,43.0,Melembapkan tanpa rasa lengket
2026-03,Facial Wash Gentle,Kalimantan,150,4.12,11.5,4.9,24.5,Pump kadang macet saat diterima
2026-04,Serum Niacinamide,Jabodetabek,455,4.87,1.4,1.3,47.4,Efektif samarkan noda bekas jerawat
2026-04,Toner Eksfoliasi Botol Kaca,Sulawesi,140,3.48,26.8,6.7,13.2,Kemasan pecah karena bubble wrap tipis
2026-04,Moisturizer Ceramide,Jawa Timur,350,4.83,1.9,2.2,46.1,Kemasan jar aman & higienis
2026-05,Sunscreen Gel SPF50,Luar Jawa,230,4.64,4.2,4.5,37.8,Tube plastik aman meski pengiriman jauh
2026-05,Toner Eksfoliasi Kemasan Baru,Luar Jawa,210,4.68,3.8,5.1,36.4,Kemasan botol tebal baru jauh lebih aman
2026-05,Moisturizer Ceramide,Jabodetabek,490,4.91,0.9,1.2,51.2,Produk andalan harian pelanggan setia
2026-06,Serum Niacinamide,Sumatera,285,4.76,2.9,3.8,40.5,Pengiriman tepat waktu & segel rapi
2026-06,Toner Eksfoliasi Kemasan Baru,Sumatera,245,4.74,3.1,4.6,39.2,Tidak ada lagi keluhan bocor
2026-06,Facial Wash Gentle,Jawa Barat,315,4.72,2.6,1.8,38.9,Busa lembut & wangi menenangkan`,
  },

  kampanye: {
    id: 'kampanye',
    name: 'Perbandingan Performa Kampanye',
    filename: 'performa_kampanye_digital_2026.csv',
    badge: 'Iklan & Penjualan',
    rowCountLabel: '18 baris',
    chartUnits: { primary: 'Rp jt', secondary: 'x lipat' },
    description:
      'Perbandingan biaya iklan, klik, jumlah pesanan, dan kelipatan omzet dibanding biaya iklan di TikTok, Meta, Google Search & Kreator Afiliasi.',
    suggestedGoal:
      'Lacak tren omzet vs biaya iklan per periode, bandingkan rasio omzet per iklan antar kanal promosi, dan susun realokasi anggaran.',
    csv: `periode,kanal_kampanye,format_iklan,biaya_iklan_juta,tayangan_ribu,klik,jumlah_pesanan,omzet_juta,rasio_omzet_per_iklan
2026-01,TikTok Ads,Video Pendek Pengguna,18.0,640,14200,540,86.4,4.80
2026-01,Meta Ads,Katalog Geser,22.0,410,9800,390,66.3,3.01
2026-01,Google Search,Kata Kunci Nama Brand,12.0,95,6400,430,77.4,6.45
2026-02,Kreator Afiliasi,Siaran Langsung,15.0,520,16800,690,103.5,6.90
2026-02,Meta Ads,Banner Pengenalan,25.0,890,7100,115,19.6,0.78
2026-02,TikTok Ads,Video Ulasan Jujur,19.5,710,15900,610,97.6,5.01
2026-03,Google Search,Kata Kunci Kompetitor,18.0,130,5200,165,28.1,1.56
2026-03,Kreator Afiliasi,Video Tutorial,16.5,580,17400,720,111.6,6.76
2026-03,Meta Ads,Iklan Pengingat Keranjang,14.0,210,8300,510,89.3,6.38
2026-04,TikTok Ads,Video Pendek Pengguna,24.0,860,19400,760,121.6,5.07
2026-04,Meta Ads,Banner Pengenalan,28.0,960,7400,108,18.4,0.66
2026-04,Google Search,Kata Kunci Nama Brand,13.5,110,7200,485,87.3,6.47
2026-05,Kreator Afiliasi,Siaran Langsung,21.0,740,22600,940,145.7,6.94
2026-05,Meta Ads,Iklan Pengingat Keranjang,16.0,245,9400,585,102.4,6.40
2026-05,TikTok Ads,Video Ulasan Jujur,22.0,790,18100,705,112.8,5.13
2026-06,Kreator Afiliasi,Paket Hemat Eksklusif,24.0,830,25400,1060,169.6,7.07
2026-06,Meta Ads,Katalog Geser,20.0,390,9200,375,63.8,3.19
2026-06,Google Search,Kata Kunci Umum,19.0,160,6100,210,35.7,1.88`,
  },
};
