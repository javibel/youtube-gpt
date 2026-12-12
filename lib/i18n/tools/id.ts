import type { ToolDictionary } from './types';

export default {
  "pages": {
    "seo-score": {
      "title": "Cek SEO YouTube",
      "description": "Cek skor SEO video YouTube yang sudah tayang dan temukan bagian judul, deskripsi, dan tag yang bisa diperbaiki.",
      "guide": "Tempel tautan video publik dan pilih analisis video. Buka daftar pemeriksaan dan mulai dengan item berbobot terbesar yang belum lolos.",
      "faq": [
        [
          "Apa arti skor SEO?",
          "Skor YTubViral dihitung dari data video yang tersedia untuk publik, dengan nilai maksimal 100. Posisi di hasil YouTube juga bergantung pada pencarian dan penontonnya."
        ],
        [
          "Bisakah saya mengecek tag video?",
          "Daftar pemeriksaan menunjukkan apakah ada tag dan apakah tag cocok dengan kata dalam judul. Pertahankan tag yang menggambarkan isi video."
        ]
      ]
    },
    "youtube-money-calculator": {
      "title": "Kalkulator Penghasilan YouTube",
      "description": "Perkirakan penghasilan iklan YouTube bulanan dan tahunan dalam dolar AS dari jumlah penayangan dan niche channel.",
      "guide": "Masukkan penayangan bulanan dari YouTube Studio, lalu pilih niche. Kalkulator membagi penayangan dengan 1.000 dan mengalikannya dengan batas bawah dan atas RPM perkiraan.",
      "faq": [
        [
          "Berapa bayaran YouTube per 1.000 view?",
          "Tarifnya beragam. Rentang RPM iklan di sini hanya perkiraan. Negara penonton, format video, dan monetisasi memengaruhi hasilnya."
        ],
        [
          "Bagaimana membaca estimasi tahunan?",
          "Angka bulanan dikalikan 12 dengan asumsi penayangan dan RPM tetap. Perkiraan mencakup iklan pada video yang dimonetisasi, di luar sponsor dan komisi afiliasi."
        ]
      ]
    },
    "youtube-title-ideas": {
      "title": "Ide Judul Video YouTube per Niche",
      "description": "Cari ide judul video YouTube berdasarkan niche dan sesuaikan contoh dengan topik videomu.",
      "guide": "Pilih niche dan bandingkan contohnya. Ganti topik umum dengan pertanyaan atau hasil yang benar-benar dibahas dalam video.",
      "faq": [
        [
          "Bagaimana memilih judul video?",
          "Letakkan topik utama di awal. Pastikan isi video memenuhi janji judul. Gunakan angka jika videomu memang menyajikan jumlah tersebut."
        ],
        [
          "Apakah judul ini dibuat khusus untuk video saya?",
          "Judul ini contoh untuk mencari ide. Sesuaikan kata-kata dan detail dengan video dan penontonmu."
        ]
      ]
    },
    "engagement-rate-calculator": {
      "title": "Kalkulator Engagement Rate YouTube",
      "description": "Hitung engagement rate YouTube dari penayangan, suka, dan komentar, lalu bandingkan video dengan rumus yang sama.",
      "guide": "Masukkan tiga angka untuk video dan periode yang sama. Rumusnya (suka + komentar) ÷ penayangan × 100.",
      "faq": [
        [
          "Apa arti engagement rate 4%?",
          "Ada empat interaksi tercatat per 100 penayangan. Satu orang bisa menyukai video sekaligus berkomentar."
        ],
        [
          "Video mana yang cocok dibandingkan?",
          "Bandingkan video dengan format serupa dari channel yang sama, pada umur penayangan yang setara. Kategori hasil di kalkulator hanya panduan."
        ]
      ]
    },
    "ctr-calculator": {
      "title": "Kalkulator CTR YouTube",
      "description": "Hitung rasio klik-tayang YouTube dari jumlah impresi dan penayangan yang berasal dari impresi.",
      "guide": "Di YouTube Studio, ambil impresi dan penayangan yang berasal dari impresi pada periode yang sama. Bagi angka penayangan tersebut dengan impresi lalu kalikan 100.",
      "faq": [
        [
          "Bolehkah memakai total penayangan?",
          "Gunakan hanya penayangan yang berasal dari impresi tercatat. Total dapat mencakup penonton yang datang melalui tautan eksternal dan sumber lain."
        ],
        [
          "Apa arti kenaikan CTR satu poin?",
          "Jika impresi tetap, satu poin persentase berarti satu klik tambahan per 100 impresi. Bandingkan sumber traffic yang serupa."
        ]
      ]
    },
    "title-analyzer": {
      "title": "Cek Judul Video YouTube",
      "description": "Periksa judul video YouTube sebelum tayang dan lihat bagian yang mungkin terpotong di pratinjau.",
      "guide": "Ketik atau tempel judul. Lihat skor dan setiap pemeriksaan, lalu baca pratinjau pada ruang yang sempit.",
      "faq": [
        [
          "Apakah skor ini memprediksi CTR?",
          "Skor mengikuti kriteria editorial. Gunakan untuk membandingkan draf, lalu lihat CTR sebenarnya di YouTube Studio setelah tayang."
        ]
      ]
    },
    "thumbnail-preview": {
      "title": "Pratinjau Thumbnail YouTube",
      "description": "Lihat thumbnail YouTube dalam dua ukuran untuk memastikan subjek dan teks tetap jelas.",
      "guide": "Pilih gambar dari perangkat dan bandingkan pratinjau kecil dan besar. Periksa kontras dan buang teks yang sulit terbaca.",
      "faq": [
        [
          "Bisakah thumbnail dibandingkan dengan hasil pencarian?",
          "Pratinjau di browser gratis. Perbandingan dengan hasil pencarian langsung memerlukan akun dan paket Pro."
        ]
      ]
    },
    "best-time": {
      "title": "Waktu Terbaik Upload YouTube",
      "description": "Pilih waktu upload YouTube berdasarkan data penonton dan performa video lama di channel.",
      "guide": "Buka Analytics di YouTube Studio dan lihat kapan penontonmu membuka YouTube. Coba satu jadwal dan bandingkan video serupa pada umur tayang yang sama.",
      "faq": [
        [
          "Bagaimana melihat jadwal khusus untuk channel saya?",
          "Buka alat, masuk, dan hubungkan channel. Peta waktu memakai data video sebelumnya. Cek jumlah video di setiap slot sebelum menarik kesimpulan."
        ]
      ]
    },
    "trends": {
      "title": "Tren YouTube per Negara",
      "description": "Lihat video YouTube populer berdasarkan negara dan cari topik yang bisa dibahas di channelmu.",
      "guide": "Pilih wilayah dan bandingkan judul, topik, serta jumlah penayangan per jam. Cari sudut pandang yang bisa kamu jelaskan dari pengalamanmu sendiri.",
      "faq": [
        [
          "Apa arti penayangan per jam?",
          "Angka ini membagi total penayangan dengan perkiraan jumlah jam sejak video tayang. Ini adalah kecepatan rata-rata sejauh ini."
        ]
      ]
    },
    "embed": {
      "title": "Widget Cek SEO YouTube untuk Situs Web",
      "description": "Pasang cek SEO YouTube di situs web dengan potongan HTML.",
      "guide": "Salin kode ke halaman atau blok HTML di editor situs. Setelah terbit, periksa tampilan widget di ponsel dan komputer.",
      "faq": [
        [
          "Apakah pengunjung perlu mendaftar?",
          "Pengunjung bisa menempel tautan publik untuk melihat skor SEO di widget dan membuka daftar pemeriksaan di YTubViral."
        ]
      ]
    },
    "generate": {
      "title": "Generator Tag YouTube dengan AI",
      "description": "Buat saran tag YouTube dengan ekstensi Chrome YTubViral, atau susun judul dan deskripsi dengan generator web.",
      "guide": "Pasang ekstensi, masuk, dan buka alat kreator di YouTube. Jelaskan topik video dan pilih tag yang sesuai. Gunakan generator web untuk judul dan deskripsi.",
      "faq": [
        [
          "Bisa dicoba gratis?",
          "Akun gratis memiliki kuota terbatas. Tinjau saran tag sebelum memasukkannya di YouTube Studio."
        ]
      ]
    }
  },
  "ui": {
    "install": "Pasang ekstensi Chrome",
    "faq": "Pertanyaan umum",
    "views": "Penayangan",
    "monthlyViews": "Penayangan per bulan",
    "niche": "Niche channel",
    "monthly": "Estimasi bulanan",
    "yearly": "Estimasi tahunan",
    "impressions": "Impresi",
    "clicks": "Klik dari impresi",
    "likes": "Suka",
    "comments": "Komentar",
    "engagement": "Engagement rate",
    "low": "Rendah",
    "average": "Rata-rata",
    "good": "Baik",
    "excellent": "Sangat baik",
    "exceptional": "Luar biasa",
    "poor": "Rendah",
    "needsWork": "Perlu diperbaiki",
    "checkCount": "pemeriksaan",
    "weight": "Bobot",
    "aiTip": "Saran AI",
    "thumbnailAi": "Analisis thumbnail dengan AI",
    "invalidUrl": "Masukkan tautan YouTube yang valid.",
    "videoMissing": "Video tidak ditemukan. Periksa tautannya.",
    "networkError": "Gagal terhubung. Coba lagi.",
    "shareScore": "Bagikan skor saya",
    "pickNiche": "Pilih niche",
    "copy": "Salin kode",
    "copied": "Disalin",
    "titleInput": "Ketik judul video",
    "characters": "karakter",
    "searchPreview": "Pratinjau pencarian",
    "chooseImage": "Pilih gambar",
    "compact": "Ringkas",
    "large": "Besar",
    "openTool": "Buka alat",
    "trendRegion": "Wilayah",
    "trendEmpty": "Tidak ada video.",
    "trendLoading": "Memuat video…",
    "finance": "Keuangan dan investasi",
    "business": "Bisnis dan pemasaran",
    "tech": "Teknologi dan perangkat lunak",
    "education": "Edukasi dan tutorial",
    "health": "Kesehatan dan kebugaran",
    "travel": "Perjalanan",
    "food": "Makanan dan memasak",
    "gaming": "Gaming",
    "entertainment": "Hiburan dan vlog",
    "music": "Musik",
    "other": "Lainnya"
  }
} satisfies ToolDictionary;
