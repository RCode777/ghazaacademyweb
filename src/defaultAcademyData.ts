export const DEFAULT_PLAYERS_COUNT = 42;
export const DEFAULT_SCHEDULE_TYPES = ['Turnamen', 'Latihan', 'Agenda 2027'];

export const ALLOWED_SPONSOR_TIERS = [
  'Main Partner',
  'Official Kit & Apparel',
  'Official Partner',
  'Academy Supporter',
] as const;

export const ALLOWED_MERCH_CATEGORIES = ['Jersey', 'Atribut', 'Aksesori'] as const;
export const ALLOWED_MERCH_VISUALS = [
  'home-jersey',
  'away-kit',
  'svg-jacket',
  'svg-socks',
  'custom-image',
] as const;

export const ALLOWED_SCHEDULE_STATUS = ['Terjadwal', 'Berlangsung', 'Selesai'] as const;

export const ALLOWED_CONTACT_TOPICS = [
  'Pendaftaran Trial Akademi',
  'Jadwal Sparring / Uji Coba',
  'Pengajuan Sponsorship',
  'Pertanyaan Merchandise',
] as const;

export interface SchedulePayload {
  id?: string;
  date: string;
  title: string;
  type: string;
  venue: string;
  category: string;
  status: string;
  sortOrder?: number;
}

export interface CoachPayload {
  id?: string;
  name: string;
  role: string;
  bio: string;
  photo: string;
  sortOrder?: number;
}

export interface SubphotoItem {
  url: string;
  caption: string;
}

export interface GalleryPayload {
  id?: string;
  title: string;
  meta: string;
  image: string;
  type: 'photo' | 'tactical';
  subphotos: SubphotoItem[];
  sortOrder?: number;
}

export interface SponsorPayload {
  id?: string;
  name: string;
  tier: string;
  description: string;
  logo: string;
  website: string;
  sortOrder?: number;
}

export interface MerchPayload {
  id?: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  sizes: string[];
  visual: string;
  image: string;
  sortOrder?: number;
}

export interface AchievementPayload {
  id?: string;
  year: string;
  title: string;
  category: string;
  description: string;
  image: string;
  sortOrder?: number;
}

export const DEFAULT_SCHEDULES: Array<SchedulePayload & { id: string; sortOrder: number }> = [
  {
    id: 'sch-1',
    date: 'Musim 2026',
    title: 'Specs Liga AAFI Sumut 2026',
    type: 'Turnamen',
    venue: 'Arena Liga Futsal Sumatera Utara',
    category: 'KU-10 & KU-14',
    status: 'Berlangsung',
    sortOrder: 1,
  },
  {
    id: 'sch-2',
    date: 'Program Uji Coba · 2026',
    title: 'International Match — Skuad Usia 16 Tahun',
    type: 'Turnamen',
    venue: 'Arena Indoor Internasional',
    category: 'KU-16',
    status: 'Terjadwal',
    sortOrder: 2,
  },
  {
    id: 'sch-3',
    date: 'Selasa & Kamis · 16.00 WIB',
    title: 'Latihan Terstruktur Dasar & Permainan Cepat',
    type: 'Latihan',
    venue: 'GOR Ghaza Arena',
    category: 'KU-10',
    status: 'Berlangsung',
    sortOrder: 3,
  },
  {
    id: 'sch-4',
    date: 'Sabtu · 08.30 WIB',
    title: 'Pembinaan Teknik, Taktik & Mental Bertanding',
    type: 'Latihan',
    venue: 'GOR Ghaza Arena',
    category: 'KU-14',
    status: 'Terjadwal',
    sortOrder: 4,
  },
  {
    id: 'sch-5',
    date: 'Setiap Akhir Pekan · 15.00 WIB',
    title: 'Uji Coba & Evaluasi Taktik Antar Kelompok Usia',
    type: 'Latihan',
    venue: 'GOR Ghaza Arena',
    category: 'KU-16',
    status: 'Terjadwal',
    sortOrder: 5,
  },
  { id: 'ag-01', date: 'Januari 2027', title: 'Open trial pemain baru', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sortOrder: 11 },
  { id: 'ag-02', date: 'Februari 2027', title: 'Latihan pra-musim intensif', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sortOrder: 12 },
  { id: 'ag-03', date: 'Maret 2027', title: 'Turnamen internal', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sortOrder: 13 },
  { id: 'ag-04', date: 'April 2027', title: 'Pelatihan wasit dan pelatih', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Pelatih & Ofisial', status: 'Terjadwal', sortOrder: 14 },
  { id: 'ag-05', date: 'Mei 2027', title: 'Liga Futsal Pelajar', type: 'Agenda 2027', venue: 'GOR Futsal Kota', category: 'KU-14 & KU-16', status: 'Terjadwal', sortOrder: 15 },
  { id: 'ag-06', date: 'Juni 2027', title: 'Evaluasi tengah tahun', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sortOrder: 16 },
  { id: 'ag-07', date: 'Juli 2027', title: 'Camp latihan liburan', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'KU-10 & KU-14', status: 'Terjadwal', sortOrder: 17 },
  { id: 'ag-08', date: 'Agustus 2027', title: 'Perayaan ulang tahun akademi', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sortOrder: 18 },
  { id: 'ag-09', date: 'September 2027', title: 'Turnamen antar akademi', type: 'Agenda 2027', venue: 'Arena Kompetisi Regional', category: 'KU-10, KU-14 & KU-16', status: 'Terjadwal', sortOrder: 19 },
  { id: 'ag-10', date: 'Oktober 2027', title: 'Penilaian kenaikan kelompok', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sortOrder: 20 },
  { id: 'ag-11', date: 'November 2027', title: 'Clinic dan bakti sosial anak', type: 'Agenda 2027', venue: 'Lapangan Komunitas & Arena', category: 'Komunitas & Akademi', status: 'Terjadwal', sortOrder: 21 },
  { id: 'ag-12', date: 'Desember 2027', title: 'Penutupan musim dan penghargaan', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sortOrder: 22 },
];

export const DEFAULT_COACHES: Array<CoachPayload & { id: string; sortOrder: number }> = [
  {
    id: 'coach-1',
    name: 'Heru Santoso',
    role: 'Pelatih Kepala',
    bio: 'Memimpin tim sejak awal berdiri, dengan fokus pada pola permainan cepat dan pembinaan mental pemain.',
    photo: '',
    sortOrder: 1,
  },
  {
    id: 'coach-2',
    name: 'Ilham Maulana',
    role: 'Pelatih Kiper',
    bio: 'Melatih teknik penjaga gawang, refleks, dan kemampuan membaca permainan.',
    photo: '',
    sortOrder: 2,
  },
  {
    id: 'coach-3',
    name: 'Tim Ofisial Ghaza',
    role: 'Manajemen & Pembinaan Karakter',
    bio: 'Mengelola program kompetisi sehat, pembinaan karakter holistik, dan koordinasi kelompok usia KU-10, KU-14, serta KU-16.',
    photo: '',
    sortOrder: 3,
  },
];

export const DEFAULT_GALLERY: Array<GalleryPayload & { id: string; sortOrder: number }> = [
  {
    id: 'gal-1',
    title: 'Kontrol Bola Presisi di Area Pertahanan Lawan',
    meta: 'Pertandingan Resmi · GOR Bekasi',
    image: '/src/assets/images/gallery_match_action_1796640561629.jpg',
    type: 'photo',
    subphotos: [
      { url: '/src/assets/images/hero_futsal_arena_1796640562150.jpg', caption: 'Atmosfer kick-off laga malam di arena utama' },
      { url: '/src/assets/images/gallery_team_huddle_1796640562219.jpg', caption: 'Briefing skuad sebelum memasuki babak kedua' },
    ],
    sortOrder: 1,
  },
  {
    id: 'gal-2',
    title: 'Briefing Taktik & Disiplin Skuad Sebelum Kick-Off',
    meta: 'Skuad U-15 · Coaching Session',
    image: '/src/assets/images/gallery_team_huddle_1796640562219.jpg',
    type: 'photo',
    subphotos: [
      { url: '/src/assets/images/gallery_training_drill_1796640561944.jpg', caption: 'Pemanasan kelincahan sebelum uji coba' },
    ],
    sortOrder: 2,
  },
  {
    id: 'gal-3',
    title: 'Peningkatan Kelincahan & Sentuhan Pertama',
    meta: 'Latihan Rutin · Selasa & Kamis',
    image: '/src/assets/images/gallery_training_drill_1796640561944.jpg',
    type: 'photo',
    subphotos: [
      { url: '/src/assets/images/gallery_match_action_1796640561629.jpg', caption: 'Penerapan kontrol bola pada sesi internal game' },
    ],
    sortOrder: 3,
  },
  {
    id: 'gal-4',
    title: 'Atmosfer Laga Malam Ghaza Arena',
    meta: 'Highlight Kompetisi · Bekasi',
    image: '/src/assets/images/hero_futsal_arena_1796640562150.jpg',
    type: 'photo',
    subphotos: [],
    sortOrder: 4,
  },
  {
    id: 'gal-5',
    title: 'Pola Rotasi Lapangan Sistem 4-0 & 3-1',
    meta: 'Kurikulum Taktik · Ghaza Academy',
    image: '',
    type: 'tactical',
    subphotos: [],
    sortOrder: 5,
  },
];

export const DEFAULT_SPONSORS: Array<SponsorPayload & { id: string; sortOrder: number }> = [
  {
    id: 'spn-1',
    name: 'Garuda Sportswear ID',
    tier: 'Main Partner',
    description: 'Penyedia resmi jersey tanding Home/Away dan apparel latihan seluruh kelompok usia Ghaza Academy.',
    logo: '',
    website: '',
    sortOrder: 1,
  },
  {
    id: 'spn-2',
    name: 'Klinik Medika Sport Bekasi',
    tier: 'Official Partner',
    description: 'Mitra medis dan fisioterapi olahraga untuk pemeriksaan kebugaran berkala serta pemulihan cedera atlet.',
    logo: '',
    website: '',
    sortOrder: 2,
  },
  {
    id: 'spn-3',
    name: 'HydroMax Isotonik',
    tier: 'Official Partner',
    description: 'Dukungan hidrasi dan nutrisi elektrolit di setiap sesi latihan intensif serta turnamen resmi.',
    logo: '',
    website: '',
    sortOrder: 3,
  },
  {
    id: 'spn-4',
    name: 'Nusantara Logistics',
    tier: 'Academy Supporter',
    description: 'Mitra transportasi tim saat laga tandang regional serta dukungan beasiswa atlet berprestasi.',
    logo: '',
    website: '',
    sortOrder: 4,
  },
];

export const DEFAULT_MERCH: Array<MerchPayload & { id: string; sortOrder: number }> = [
  {
    id: 'mrc-1',
    name: 'Ghaza Home Match Jersey 2026',
    category: 'Jersey',
    price: 185000,
    stock: 28,
    sizes: ['S', 'M', 'L', 'XL'],
    visual: 'home-jersey',
    image: '/src/assets/images/merch_home_jersey_1796640561348.jpg',
    sortOrder: 1,
  },
  {
    id: 'mrc-2',
    name: 'Ghaza Away Kit Set (Putih/Emas)',
    category: 'Jersey',
    price: 225000,
    stock: 19,
    sizes: ['S', 'M', 'L', 'XL'],
    visual: 'away-kit',
    image: '/src/assets/images/merch_training_kit_1796640561734.jpg',
    sortOrder: 2,
  },
  {
    id: 'mrc-3',
    name: 'Anthem Track Jacket Academy',
    category: 'Atribut',
    price: 275000,
    stock: 14,
    sizes: ['M', 'L', 'XL'],
    visual: 'svg-jacket',
    image: '',
    sortOrder: 3,
  },
  {
    id: 'mrc-4',
    name: 'Official Grip Futsal Socks',
    category: 'Atribut',
    price: 65000,
    stock: 45,
    sizes: ['All Size'],
    visual: 'svg-socks',
    image: '',
    sortOrder: 4,
  },
];

export const DEFAULT_ACHIEVEMENTS: Array<AchievementPayload & { id: string; sortOrder: number }> = [
  {
    id: 'ach-1',
    year: '2024',
    title: 'Juara Liga Futsal Pelajar Kota',
    category: 'Liga Pelajar',
    description: 'Mengalahkan delapan tim sepanjang musim reguler dengan konsistensi permainan kolektif.',
    image: '',
    sortOrder: 1,
  },
  {
    id: 'ach-2',
    year: '2025',
    title: 'Runner-up Turnamen Antar Akademi',
    category: 'Antar Akademi',
    description: 'Kalah di final adu penalti — pengalaman mental berharga untuk menghadapi musim berikutnya.',
    image: '',
    sortOrder: 2,
  },
  {
    id: 'ach-3',
    year: '2026',
    title: 'Specs Liga AAFI & International Match',
    category: 'Kompetisi Regional & KU-16',
    description: 'Berlaga di Specs Liga AAFI Sumut 2026 serta pertandingan uji coba internasional kategori Usia 16 Tahun.',
    image: '',
    sortOrder: 3,
  },
];

export function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeImage(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 260000) return '';
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  if (/^\/src\/assets\/images\/[a-zA-Z0-9_.\-]+$/.test(trimmed)) {
    return trimmed;
  }
  if (/^https:\/\/[^\s"'<>]+$/.test(trimmed)) {
    return trimmed.slice(0, 300);
  }
  return '';
}

export function sanitizeWebsite(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 300);
    }
  } catch {
    return '';
  }
  return '';
}

export function validateDocId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(trimmed)) return null;
  return trimmed;
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}
