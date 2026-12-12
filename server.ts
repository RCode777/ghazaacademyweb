import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Signing key held strictly in server memory when SESSION_SECRET is not provided
const SESSION_SIGNING_KEY = process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
  ? process.env.SESSION_SECRET
  : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 jam

// ==================== DATABASE (SQLite) ====================
const dataDir = path.resolve(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.join(dataDir, 'ghaza.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS schedules (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    title TEXT NOT NULL,
    type TEXT NOT NULL,
    venue TEXT NOT NULL,
    category TEXT NOT NULL,
    status TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS coaches (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    bio TEXT NOT NULL,
    photo TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS gallery (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    meta TEXT NOT NULL,
    image TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL DEFAULT 'photo',
    subphotos TEXT NOT NULL DEFAULT '[]',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sponsors (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    tier TEXT NOT NULL,
    description TEXT NOT NULL,
    logo TEXT NOT NULL DEFAULT '',
    website TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS merch (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    price INTEGER NOT NULL,
    stock INTEGER NOT NULL,
    sizes TEXT NOT NULL,
    visual TEXT NOT NULL,
    image TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS achievements (
    id TEXT PRIMARY KEY,
    year TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL,
    image TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    name TEXT NOT NULL,
    contact TEXT NOT NULL,
    topic TEXT NOT NULL,
    message TEXT NOT NULL
  );
`);

// Safe schema migration for existing SQLite databases
const galleryCols = db.prepare('PRAGMA table_info(gallery)').all() as Array<{ name: string }>;
if (!galleryCols.some((c) => c.name === 'subphotos')) {
  db.exec("ALTER TABLE gallery ADD COLUMN subphotos TEXT NOT NULL DEFAULT '[]'");
}
const merchCols = db.prepare('PRAGMA table_info(merch)').all() as Array<{ name: string }>;
if (!merchCols.some((c) => c.name === 'image')) {
  db.exec("ALTER TABLE merch ADD COLUMN image TEXT NOT NULL DEFAULT ''");
}

const DEFAULT_SCHEDULES = [
  {
    id: 'sch-1',
    date: 'Musim 2026 · Akhir Pekan',
    title: 'Specs Liga AAFI Sumut 2026',
    type: 'Turnamen',
    venue: 'GOR Futsal Utama Sumut',
    category: 'KU-14',
    status: 'Berlangsung',
    sort_order: 1
  },
  {
    id: 'sch-2',
    date: 'Program Uji Coba · 2026',
    title: 'International Match — Skuad Usia 16 Tahun',
    type: 'Turnamen',
    venue: 'Arena Indoor Internasional',
    category: 'KU-16',
    status: 'Terjadwal',
    sort_order: 2
  },
  {
    id: 'sch-3',
    date: 'Selasa & Kamis · 16.00 WIB',
    title: 'Latihan Terstruktur Dasar & Permainan Cepat',
    type: 'Latihan',
    venue: 'GOR Ghaza Arena',
    category: 'KU-10',
    status: 'Berlangsung',
    sort_order: 3
  },
  {
    id: 'sch-4',
    date: 'Sabtu · 08.30 WIB',
    title: 'Pembinaan Teknik, Taktik & Mental Bertanding',
    type: 'Latihan',
    venue: 'GOR Ghaza Arena',
    category: 'KU-14',
    status: 'Terjadwal',
    sort_order: 4
  },
  {
    id: 'sch-5',
    date: 'Setiap Akhir Pekan · 15.00 WIB',
    title: 'Uji Coba & Evaluasi Taktik Antar Kelompok Usia',
    type: 'Latihan',
    venue: 'GOR Ghaza Arena',
    category: 'KU-16',
    status: 'Terjadwal',
    sort_order: 5
  },
  { id: 'ag-01', date: 'Januari 2027', title: 'Open trial pemain baru', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sort_order: 11 },
  { id: 'ag-02', date: 'Februari 2027', title: 'Latihan pra-musim intensif', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sort_order: 12 },
  { id: 'ag-03', date: 'Maret 2027', title: 'Turnamen internal', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sort_order: 13 },
  { id: 'ag-04', date: 'April 2027', title: 'Pelatihan wasit dan pelatih', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Pelatih & Ofisial', status: 'Terjadwal', sort_order: 14 },
  { id: 'ag-05', date: 'Mei 2027', title: 'Liga Futsal Pelajar', type: 'Agenda 2027', venue: 'GOR Futsal Kota', category: 'KU-14 & KU-16', status: 'Terjadwal', sort_order: 15 },
  { id: 'ag-06', date: 'Juni 2027', title: 'Evaluasi tengah tahun', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sort_order: 16 },
  { id: 'ag-07', date: 'Juli 2027', title: 'Camp latihan liburan', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'KU-10 & KU-14', status: 'Terjadwal', sort_order: 17 },
  { id: 'ag-08', date: 'Agustus 2027', title: 'Perayaan ulang tahun akademi', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sort_order: 18 },
  { id: 'ag-09', date: 'September 2027', title: 'Turnamen antar akademi', type: 'Agenda 2027', venue: 'Arena Kompetisi Regional', category: 'KU-10, KU-14 & KU-16', status: 'Terjadwal', sort_order: 19 },
  { id: 'ag-10', date: 'Oktober 2027', title: 'Penilaian kenaikan kelompok', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sort_order: 20 },
  { id: 'ag-11', date: 'November 2027', title: 'Clinic dan bakti sosial anak', type: 'Agenda 2027', venue: 'Lapangan Komunitas & Arena', category: 'Komunitas & Akademi', status: 'Terjadwal', sort_order: 21 },
  { id: 'ag-12', date: 'Desember 2027', title: 'Penutupan musim dan penghargaan', type: 'Agenda 2027', venue: 'GOR Ghaza Arena', category: 'Semua Kategori', status: 'Terjadwal', sort_order: 22 }
];

const DEFAULT_COACHES = [
  {
    id: 'coach-1',
    name: 'Heru Santoso',
    role: 'Pelatih Kepala',
    bio: 'Memimpin tim sejak awal berdiri, dengan fokus pada pola permainan cepat dan pembinaan mental pemain.',
    photo: '',
    sort_order: 1
  },
  {
    id: 'coach-2',
    name: 'Ilham Maulana',
    role: 'Pelatih Kiper',
    bio: 'Melatih teknik penjaga gawang, refleks, dan kemampuan membaca permainan.',
    photo: '',
    sort_order: 2
  },
  {
    id: 'coach-3',
    name: 'Tim Ofisial Ghaza',
    role: 'Manajemen & Pembinaan Karakter',
    bio: 'Mengelola program kompetisi sehat, pembinaan karakter holistik, dan koordinasi kelompok usia KU-10, KU-14, serta KU-16.',
    photo: '',
    sort_order: 3
  }
];

const DEFAULT_GALLERY = [
  {
    id: 'gal-1',
    title: 'Kontrol Bola Presisi di Area Pertahanan Lawan',
    meta: 'Pertandingan Resmi · GOR Bekasi',
    image: '/src/assets/images/gallery_match_action_1796640561629.jpg',
    type: 'photo',
    subphotos: [
      { url: '/src/assets/images/hero_futsal_arena_1796640562150.jpg', caption: 'Atmosfer kick-off laga malam di arena utama' },
      { url: '/src/assets/images/gallery_team_huddle_1796640562219.jpg', caption: 'Briefing skuad sebelum memasuki babak kedua' }
    ],
    sort_order: 1
  },
  {
    id: 'gal-2',
    title: 'Briefing Taktik & Disiplin Skuad Sebelum Kick-Off',
    meta: 'Skuad U-15 · Coaching Session',
    image: '/src/assets/images/gallery_team_huddle_1796640562219.jpg',
    type: 'photo',
    subphotos: [
      { url: '/src/assets/images/gallery_training_drill_1796640561944.jpg', caption: 'Pemanasan kelincahan sebelum uji coba' }
    ],
    sort_order: 2
  },
  {
    id: 'gal-3',
    title: 'Peningkatan Kelincahan & Sentuhan Pertama',
    meta: 'Latihan Rutin · Selasa & Kamis',
    image: '/src/assets/images/gallery_training_drill_1796640561944.jpg',
    type: 'photo',
    subphotos: [
      { url: '/src/assets/images/gallery_match_action_1796640561629.jpg', caption: 'Penerapan kontrol bola pada sesi internal game' }
    ],
    sort_order: 3
  },
  {
    id: 'gal-4',
    title: 'Atmosfer Laga Malam Ghaza Arena',
    meta: 'Highlight Kompetisi · Bekasi',
    image: '/src/assets/images/hero_futsal_arena_1796640562150.jpg',
    type: 'photo',
    subphotos: [],
    sort_order: 4
  },
  {
    id: 'gal-5',
    title: 'Pola Rotasi Lapangan Sistem 4-0 & 3-1',
    meta: 'Kurikulum Taktik · Ghaza Academy',
    image: '',
    type: 'tactical',
    subphotos: [],
    sort_order: 5
  }
];

const DEFAULT_SPONSORS = [
  {
    id: 'spn-1',
    name: 'Garuda Sportswear ID',
    tier: 'Main Partner',
    description: 'Penyedia resmi jersey tanding Home/Away dan apparel latihan seluruh kelompok usia Ghaza Academy.',
    logo: '',
    website: '',
    sort_order: 1
  },
  {
    id: 'spn-2',
    name: 'Klinik Medika Sport Bekasi',
    tier: 'Official Partner',
    description: 'Mitra medis dan fisioterapi olahraga untuk pemeriksaan kebugaran berkala serta pemulihan cedera atlet.',
    logo: '',
    website: '',
    sort_order: 2
  },
  {
    id: 'spn-3',
    name: 'HydroMax Isotonik',
    tier: 'Official Partner',
    description: 'Dukungan hidrasi dan nutrisi elektrolit di setiap sesi latihan intensif serta turnamen resmi.',
    logo: '',
    website: '',
    sort_order: 3
  },
  {
    id: 'spn-4',
    name: 'Nusantara Logistics',
    tier: 'Academy Supporter',
    description: 'Mitra transportasi tim saat laga tandang regional serta dukungan beasiswa atlet berprestasi.',
    logo: '',
    website: '',
    sort_order: 4
  }
];

const DEFAULT_MERCH = [
  {
    id: 'mrc-1',
    name: 'Ghaza Home Match Jersey 2026',
    category: 'Jersey',
    price: 185000,
    stock: 28,
    sizes: ['S', 'M', 'L', 'XL'],
    visual: 'home-jersey',
    image: '/src/assets/images/merch_home_jersey_1796640561348.jpg',
    sort_order: 1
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
    sort_order: 2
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
    sort_order: 3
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
    sort_order: 4
  }
];

const DEFAULT_ACHIEVEMENTS = [
  {
    id: 'ach-1',
    year: '2024',
    title: 'Juara Liga Futsal Pelajar Kota',
    category: 'Liga Pelajar',
    description: 'Mengalahkan delapan tim sepanjang musim reguler dengan konsistensi permainan kolektif.',
    image: '',
    sort_order: 1
  },
  {
    id: 'ach-2',
    year: '2025',
    title: 'Runner-up Turnamen Antar Akademi',
    category: 'Antar Akademi',
    description: 'Kalah di final adu penalti — pengalaman mental berharga untuk menghadapi musim berikutnya.',
    image: '',
    sort_order: 2
  },
  {
    id: 'ach-3',
    year: '2026',
    title: 'Specs Liga AAFI & International Match',
    category: 'Kompetisi Regional & KU-16',
    description: 'Berlaga di Specs Liga AAFI Sumut 2026 serta pertandingan uji coba internasional kategori Usia 16 Tahun.',
    image: '',
    sort_order: 3
  }
];

function seedInitialData(forceReset: boolean): void {
  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    if (forceReset) {
      db.prepare('DELETE FROM schedules').run();
      db.prepare('DELETE FROM coaches').run();
      db.prepare('DELETE FROM gallery').run();
      db.prepare('DELETE FROM sponsors').run();
      db.prepare('DELETE FROM merch').run();
      db.prepare('DELETE FROM achievements').run();
      db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('players_count', '42');
      db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
        'schedule_types',
        JSON.stringify(['Turnamen', 'Latihan', 'Agenda 2027'])
      );
    } else {
      db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run('players_count', '42');
      db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run(
        'schedule_types',
        JSON.stringify(['Turnamen', 'Latihan', 'Agenda 2027'])
      );
    }

    const schedCount = (db.prepare('SELECT COUNT(*) AS cnt FROM schedules').get() as { cnt: number }).cnt;
    if (schedCount === 0) {
      const stmt = db.prepare(
        'INSERT INTO schedules (id, date, title, type, venue, category, status, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const s of DEFAULT_SCHEDULES) {
        stmt.run(s.id, s.date, s.title, s.type, s.venue, s.category, s.status, s.sort_order, now);
      }
    }

    const coachCount = (db.prepare('SELECT COUNT(*) AS cnt FROM coaches').get() as { cnt: number }).cnt;
    if (coachCount === 0) {
      const stmt = db.prepare(
        'INSERT INTO coaches (id, name, role, bio, photo, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      for (const c of DEFAULT_COACHES) {
        stmt.run(c.id, c.name, c.role, c.bio, c.photo, c.sort_order, now);
      }
    }

    const galCount = (db.prepare('SELECT COUNT(*) AS cnt FROM gallery').get() as { cnt: number }).cnt;
    if (galCount === 0) {
      const stmt = db.prepare(
        'INSERT INTO gallery (id, title, meta, image, type, subphotos, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const g of DEFAULT_GALLERY) {
        stmt.run(g.id, g.title, g.meta, g.image, g.type, JSON.stringify(g.subphotos), g.sort_order, now);
      }
    }

    const sponsorCount = (db.prepare('SELECT COUNT(*) AS cnt FROM sponsors').get() as { cnt: number }).cnt;
    if (sponsorCount === 0) {
      const stmt = db.prepare(
        'INSERT INTO sponsors (id, name, tier, description, logo, website, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const sp of DEFAULT_SPONSORS) {
        stmt.run(sp.id, sp.name, sp.tier, sp.description, sp.logo, sp.website, sp.sort_order, now);
      }
    }

    const merchCount = (db.prepare('SELECT COUNT(*) AS cnt FROM merch').get() as { cnt: number }).cnt;
    if (merchCount === 0) {
      const stmt = db.prepare(
        'INSERT INTO merch (id, name, category, price, stock, sizes, visual, image, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const m of DEFAULT_MERCH) {
        stmt.run(m.id, m.name, m.category, m.price, m.stock, JSON.stringify(m.sizes), m.visual, m.image, m.sort_order, now);
      }
    }

    const achCount = (db.prepare('SELECT COUNT(*) AS cnt FROM achievements').get() as { cnt: number }).cnt;
    if (achCount === 0) {
      const stmt = db.prepare(
        'INSERT INTO achievements (id, year, title, category, description, image, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const a of DEFAULT_ACHIEVEMENTS) {
        stmt.run(a.id, a.year, a.title, a.category, a.description, a.image, a.sort_order, now);
      }
    }

    if (!forceReset) {
      const msgCount = (db.prepare('SELECT COUNT(*) AS cnt FROM messages').get() as { cnt: number }).cnt;
      if (msgCount === 0) {
        db.prepare(
          'INSERT INTO messages (id, created_at, name, contact, topic, message) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          'msg-1',
          '07 Des 2026, 09:15',
          'Fajar Nugroho',
          '0813-4421-9900',
          'Pendaftaran Trial Akademi',
          'Mohon informasi jadwal seleksi untuk kelompok usia U-15 posisi flank.'
        );
      }
    }
  });
  tx();
}

seedInitialData(false);

// One-time upgrade of untouched initial placeholder records to official PDF profile details
const profileSynced = db.prepare("SELECT value FROM settings WHERE key = 'pdf_profile_synced_v1'").get();
if (!profileSynced) {
  db.transaction(() => {
    db.prepare(
      "UPDATE coaches SET name = ?, role = ?, bio = ? WHERE id = 'coach-1' AND name = 'Raka Alamsyah'"
    ).run(DEFAULT_COACHES[0].name, DEFAULT_COACHES[0].role, DEFAULT_COACHES[0].bio);
    db.prepare(
      "UPDATE coaches SET name = ?, role = ?, bio = ? WHERE id = 'coach-2' AND name = 'Dimas Firdaus'"
    ).run(DEFAULT_COACHES[1].name, DEFAULT_COACHES[1].role, DEFAULT_COACHES[1].bio);
    db.prepare(
      "UPDATE coaches SET name = ?, role = ?, bio = ? WHERE id = 'coach-3' AND name = 'Naufal Hakim'"
    ).run(DEFAULT_COACHES[2].name, DEFAULT_COACHES[2].role, DEFAULT_COACHES[2].bio);

    db.prepare(
      "UPDATE schedules SET date = ?, title = ?, type = ?, venue = ?, category = ?, status = ? WHERE id = 'sch-1' AND title = 'Ghaza Academy vs Rajawali Futsal'"
    ).run(
      DEFAULT_SCHEDULES[0].date,
      DEFAULT_SCHEDULES[0].title,
      DEFAULT_SCHEDULES[0].type,
      DEFAULT_SCHEDULES[0].venue,
      DEFAULT_SCHEDULES[0].category,
      DEFAULT_SCHEDULES[0].status
    );
    db.prepare(
      "UPDATE schedules SET date = ?, title = ?, type = ?, venue = ?, category = ?, status = ? WHERE id = 'sch-2' AND title = 'Liga Pelajar Jabodetabek — Pekan 4'"
    ).run(
      DEFAULT_SCHEDULES[1].date,
      DEFAULT_SCHEDULES[1].title,
      DEFAULT_SCHEDULES[1].type,
      DEFAULT_SCHEDULES[1].venue,
      DEFAULT_SCHEDULES[1].category,
      DEFAULT_SCHEDULES[1].status
    );
    db.prepare(
      "UPDATE schedules SET date = ?, title = ?, type = ?, venue = ?, category = ?, status = ? WHERE id = 'sch-3' AND title = 'Latihan Penguasaan Bola & Pressing 4-0'"
    ).run(
      DEFAULT_SCHEDULES[2].date,
      DEFAULT_SCHEDULES[2].title,
      DEFAULT_SCHEDULES[2].type,
      DEFAULT_SCHEDULES[2].venue,
      DEFAULT_SCHEDULES[2].category,
      DEFAULT_SCHEDULES[2].status
    );
    db.prepare(
      "UPDATE schedules SET date = ?, title = ?, type = ?, venue = ?, category = ?, status = ? WHERE id = 'sch-4' AND title = 'Sesi Kebugaran, Finishing & Set-Piece'"
    ).run(
      DEFAULT_SCHEDULES[3].date,
      DEFAULT_SCHEDULES[3].title,
      DEFAULT_SCHEDULES[3].type,
      DEFAULT_SCHEDULES[3].venue,
      DEFAULT_SCHEDULES[3].category,
      DEFAULT_SCHEDULES[3].status
    );
    db.prepare(
      "UPDATE schedules SET date = ?, title = ?, type = ?, venue = ?, category = ?, status = ? WHERE id = 'sch-5' AND title = 'Fundamental Dribbling & Passing Dasar'"
    ).run(
      DEFAULT_SCHEDULES[4].date,
      DEFAULT_SCHEDULES[4].title,
      DEFAULT_SCHEDULES[4].type,
      DEFAULT_SCHEDULES[4].venue,
      DEFAULT_SCHEDULES[4].category,
      DEFAULT_SCHEDULES[4].status
    );

    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('pdf_profile_synced_v1', '1')").run();
  })();
}

// One-time unification of Agenda 2027 items into schedules & default schedule types
const agendaSynced = db.prepare("SELECT value FROM settings WHERE key = 'pdf_agenda_unified_v1'").get();
if (!agendaSynced) {
  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      "INSERT OR IGNORE INTO settings (key, value) VALUES ('schedule_types', ?)"
    ).run(JSON.stringify(['Turnamen', 'Latihan', 'Agenda 2027']));

    const stmt = db.prepare(
      'INSERT OR IGNORE INTO schedules (id, date, title, type, venue, category, status, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const s of DEFAULT_SCHEDULES) {
      if (s.id.startsWith('ag-')) {
        stmt.run(s.id, s.date, s.title, s.type, s.venue, s.category, s.status, s.sort_order, now);
      }
    }
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('pdf_agenda_unified_v1', '1')").run();
  })();
}

// ==================== VALIDATION & SANITIZATION ====================
function cleanText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  // Remove ASCII control chars except newline where needed, collapse safely
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function validateSafeImageUrl(input: unknown): string {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (trimmed.length > 1_500_000) return '';

  // Allow local bundled asset path
  if (/^\/src\/assets\/images\/[a-zA-Z0-9._-]+$/.test(trimmed)) {
    return trimmed;
  }

  // Allow safe raster data URLs only (explicitly disallow SVG/HTML data URLs)
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }

  // Allow http/https URLs only
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function validateSafeWebsiteUrl(input: unknown): string {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 300) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeSubphotos(input: unknown): Array<{ url: string; caption: string }> {
  if (!Array.isArray(input)) return [];
  const result: Array<{ url: string; caption: string }> = [];
  for (const item of input.slice(0, 15)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { url?: unknown; caption?: unknown };
    const safeUrl = validateSafeImageUrl(obj.url);
    if (!safeUrl) continue;
    const caption = cleanText(obj.caption, 120);
    result.push({ url: safeUrl, caption });
  }
  return result;
}

function validateId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim();
  return /^[a-zA-Z0-9_-]{2,64}$/.test(cleaned) ? cleaned : '';
}

// ==================== AUTH & TOKEN HELPERS ====================
function getEnvPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function getDbPasswordHash(): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('admin_password_hash') as { value: string } | undefined;
  return row ? row.value : '';
}

function getAuthMode(): 'env' | 'db' | 'unclaimed' {
  if (getEnvPassword().length > 0) return 'env';
  if (getDbPasswordHash().length > 0) return 'db';
  return 'unclaimed';
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyScrypt(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const actual = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function verifyEnvPassword(password: string, envPass: string): boolean {
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(envPass).digest();
  return crypto.timingSafeEqual(a, b);
}

function issueSessionToken(): string {
  const payload = JSON.stringify({
    role: 'admin',
    iat: Date.now(),
    exp: Date.now() + TOKEN_TTL_MS,
    jti: crypto.randomBytes(12).toString('hex')
  });
  const encoded = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;
  try {
    const expectedSig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(encoded).digest();
    const actualSig = Buffer.from(sig, 'base64url');
    if (expectedSig.length !== actualSig.length) return false;
    if (!crypto.timingSafeEqual(expectedSig, actualSig)) return false;

    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as { role?: string; exp?: number };
    return payload.role === 'admin' && typeof payload.exp === 'number' && payload.exp > Date.now();
  } catch {
    return false;
  }
}

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return '';
  return authHeader.slice(7).trim();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!verifySessionToken(token)) {
    res.status(401).json({ error: 'Sesi admin tidak valid atau sudah berakhir. Silakan login kembali.' });
    return;
  }
  next();
}

// Simple in-memory rate limiter for login & contact endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(bucketKey);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

function getStoredScheduleTypes(): string[] {
  const base = ['Turnamen', 'Latihan', 'Agenda 2027'];
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('schedule_types') as { value: string } | undefined;
  let stored: string[] = [];
  if (row) {
    try {
      const parsed = JSON.parse(row.value);
      if (Array.isArray(parsed)) {
        stored = parsed.map((x) => cleanText(x, 40)).filter((x) => x.length >= 2);
      }
    } catch {}
  }
  const dbTypes = (db.prepare('SELECT DISTINCT type FROM schedules ORDER BY sort_order ASC, created_at ASC').all() as Array<{ type: string }>)
    .map((r) => cleanText(r.type, 40))
    .filter((x) => x.length >= 2);

  const merged: string[] = [];
  for (const t of [...base, ...stored, ...dbTypes]) {
    if (!merged.includes(t)) merged.push(t);
  }
  return merged;
}

function registerScheduleType(typeName: string): string[] {
  const cleaned = cleanText(typeName, 40);
  const current = getStoredScheduleTypes();
  if (cleaned.length >= 2 && !current.includes(cleaned)) {
    current.push(cleaned);
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('schedule_types', JSON.stringify(current));
  }
  return current;
}

// ==================== DATA QUERY HELPERS ====================
function readPublicPayload() {
  const playersRow = db.prepare('SELECT value FROM settings WHERE key = ?').get('players_count') as { value: string } | undefined;
  const playersCount = playersRow ? Number(playersRow.value) || 42 : 42;
  const scheduleTypes = getStoredScheduleTypes();

  const schedules = db.prepare(
    'SELECT id, date, title, type, venue, category, status FROM schedules ORDER BY sort_order ASC, created_at DESC'
  ).all();

  const coaches = db.prepare(
    'SELECT id, name, role, bio, photo FROM coaches ORDER BY sort_order ASC, created_at ASC'
  ).all();

  const galleryRows = db.prepare(
    'SELECT id, title, meta, image, type, subphotos FROM gallery ORDER BY sort_order ASC, created_at DESC'
  ).all() as Array<{ id: string; title: string; meta: string; image: string; type: string; subphotos: string }>;

  const gallery = galleryRows.map((g) => {
    let subphotos: Array<{ url: string; caption: string }> = [];
    try {
      subphotos = sanitizeSubphotos(JSON.parse(g.subphotos || '[]'));
    } catch {}
    return {
      id: g.id,
      title: g.title,
      meta: g.meta,
      image: g.image,
      type: g.type,
      subphotos
    };
  });

  const sponsors = db.prepare(
    'SELECT id, name, tier, description, logo, website FROM sponsors ORDER BY sort_order ASC, created_at ASC'
  ).all();

  const merchRows = db.prepare(
    'SELECT id, name, category, price, stock, sizes, visual, image FROM merch ORDER BY sort_order ASC, created_at DESC'
  ).all() as Array<{ id: string; name: string; category: string; price: number; stock: number; sizes: string; visual: string; image: string }>;

  const merch = merchRows.map((m) => {
    let parsedSizes: string[] = ['All Size'];
    try {
      const arr = JSON.parse(m.sizes);
      if (Array.isArray(arr) && arr.length > 0) parsedSizes = arr.map((x) => String(x));
    } catch {}
    return {
      id: m.id,
      name: m.name,
      category: m.category,
      price: m.price,
      stock: m.stock,
      sizes: parsedSizes,
      visual: m.visual,
      image: m.image || ''
    };
  });

  const achievements = db.prepare(
    'SELECT id, year, title, category, description, image FROM achievements ORDER BY sort_order ASC, year DESC, created_at DESC'
  ).all();

  return { playersCount, scheduleTypes, schedules, coaches, gallery, sponsors, merch, achievements };
}

// ==================== EXPRESS APP ====================
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '12mb' }));

// Authenticated Admin SSE Notification Subscribers
const adminNotificationClients = new Set<express.Response>();

function broadcastAdminNotification(eventName: string, payload: unknown): void {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const clientRes of adminNotificationClients) {
    try {
      clientRes.write(frame);
    } catch {
      adminNotificationClients.delete(clientRes);
    }
  }
}

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Public Data Read
app.get('/api/public/data', (_req, res) => {
  res.json(readPublicPayload());
});

// Public Contact Submission
app.post('/api/contact', (req, res) => {
  const clientIp = req.ip || 'unknown';
  if (!checkRateLimit(`contact:${clientIp}`, 12, 5 * 60 * 1000)) {
    res.status(429).json({ error: 'Terlalu banyak pengiriman pesan. Silakan tunggu beberapa menit.' });
    return;
  }

  const name = cleanText(req.body?.name, 80);
  const contact = cleanText(req.body?.contact, 100);
  const allowedTopics = [
    'Pendaftaran Trial Akademi',
    'Jadwal Sparring / Uji Coba',
    'Pengajuan Sponsorship',
    'Pertanyaan Merchandise'
  ];
  const rawTopic = cleanText(req.body?.topic, 60);
  const topic = allowedTopics.includes(rawTopic) ? rawTopic : 'Pendaftaran Trial Akademi';
  const message = cleanText(req.body?.message, 1000);

  if (name.length < 2 || contact.length < 5 || message.length < 8) {
    res.status(400).json({ error: 'Mohon lengkapi nama, kontak yang valid, serta pesan minimal 8 karakter.' });
    return;
  }

  const now = new Date();
  const stamp = now.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) +
    ', ' + now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const id = `msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  db.prepare(
    'INSERT INTO messages (id, created_at, name, contact, topic, message) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, stamp, name, contact, topic, message);

  broadcastAdminNotification('new-message', {
    id,
    createdAt: stamp,
    name,
    contact,
    topic,
    message
  });

  res.status(201).json({ ok: true, id });
});

// Admin Auth Status
app.get('/api/admin/auth-status', (req, res) => {
  const mode = getAuthMode();
  const authenticated = verifySessionToken(extractBearerToken(req));
  res.json({ mode, authenticated });
});

// One-Time First-Run Admin Password Setup (only when ADMIN_PASSWORD env is unset & DB hash is empty)
app.post('/api/admin/setup', (req, res) => {
  if (getAuthMode() !== 'unclaimed') {
    res.status(403).json({ error: 'Password admin sudah dikonfigurasi. Silakan login seperti biasa.' });
    return;
  }
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password minimal 8 karakter.' });
    return;
  }
  if (password !== confirmPassword) {
    res.status(400).json({ error: 'Konfirmasi password tidak cocok.' });
    return;
  }

  const hash = hashPasswordScrypt(password);
  const result = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run('admin_password_hash', hash);
  if (result.changes === 0) {
    res.status(403).json({ error: 'Password admin sudah diatur sebelumnya.' });
    return;
  }

  const token = issueSessionToken();
  res.status(201).json({ token });
});

// Admin Login
app.post('/api/admin/login', (req, res) => {
  const clientIp = req.ip || 'unknown';
  if (!checkRateLimit(`login:${clientIp}`, 10, 5 * 60 * 1000)) {
    res.status(429).json({ error: 'Terlalu banyak percobaan login. Coba lagi dalam 5 menit.' });
    return;
  }

  const mode = getAuthMode();
  if (mode === 'unclaimed') {
    res.status(400).json({ error: 'Password admin belum dibuat. Silakan buat password admin terlebih dahulu.' });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!password) {
    res.status(400).json({ error: 'Password wajib diisi.' });
    return;
  }

  let ok = false;
  if (mode === 'env') {
    ok = verifyEnvPassword(password, getEnvPassword());
  } else {
    ok = verifyScrypt(password, getDbPasswordHash());
  }

  if (!ok) {
    res.status(401).json({ error: 'Password admin salah.' });
    return;
  }

  const token = issueSessionToken();
  res.json({ token });
});

// Protected Admin Data Read
app.get('/api/admin/data', requireAdmin, (_req, res) => {
  const publicData = readPublicPayload();
  const messages = db.prepare(
    'SELECT id, created_at AS createdAt, name, contact, topic, message FROM messages ORDER BY rowid DESC'
  ).all();
  res.json({ ...publicData, messages });
});

// Protected Real-Time Admin Notification Stream (SSE over authenticated fetch)
app.get('/api/admin/notifications/stream', requireAdmin, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  res.write(': connected\n\n');

  adminNotificationClients.add(res);
  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
      adminNotificationClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    adminNotificationClients.delete(res);
  });
});

// Protected Players Count Update
app.patch('/api/admin/players', requireAdmin, (req, res) => {
  const count = Number(req.body?.playersCount);
  if (!Number.isInteger(count) || count < 0 || count > 9999) {
    res.status(400).json({ error: 'Jumlah pemain harus bilangan bulat antara 0 sampai 9999.' });
    return;
  }
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('players_count', String(count));
  res.json({ playersCount: count });
});

// Protected Custom Schedule Type Tabs
app.post('/api/admin/schedule-types', requireAdmin, (req, res) => {
  const typeName = cleanText(req.body?.type, 40);
  if (typeName.length < 2) {
    res.status(400).json({ error: 'Nama jenis jadwal minimal 2 karakter.' });
    return;
  }
  const scheduleTypes = registerScheduleType(typeName);
  res.status(201).json({ type: typeName, scheduleTypes });
});

// Protected Schedules CRUD
app.post('/api/admin/schedules', requireAdmin, (req, res) => {
  const date = cleanText(req.body?.date, 80);
  const title = cleanText(req.body?.title, 140);
  const type = cleanText(req.body?.type, 40);
  const venue = cleanText(req.body?.venue, 120);
  const category = cleanText(req.body?.category, 40);
  const allowedStatus = ['Terjadwal', 'Berlangsung', 'Selesai'];
  const rawStatus = cleanText(req.body?.status, 30);
  const status = allowedStatus.includes(rawStatus) ? rawStatus : 'Terjadwal';

  if (date.length < 3 || title.length < 3 || venue.length < 3 || type.length < 2 || category.length < 2) {
    res.status(400).json({ error: 'Tanggal, nama event, jenis jadwal, lokasi, dan kategori wajib diisi dengan benar.' });
    return;
  }

  const id = `sch-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  db.prepare(
    'INSERT INTO schedules (id, date, title, type, venue, category, status, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)'
  ).run(id, date, title, type, venue, category, status, new Date().toISOString());
  registerScheduleType(type);

  res.status(201).json({ id, date, title, type, venue, category, status });
});

app.put('/api/admin/schedules/:id', requireAdmin, (req, res) => {
  const id = validateId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID jadwal tidak valid.' });
    return;
  }
  const date = cleanText(req.body?.date, 80);
  const title = cleanText(req.body?.title, 140);
  const type = cleanText(req.body?.type, 40);
  const venue = cleanText(req.body?.venue, 120);
  const category = cleanText(req.body?.category, 40);
  const allowedStatus = ['Terjadwal', 'Berlangsung', 'Selesai'];
  const rawStatus = cleanText(req.body?.status, 30);
  const status = allowedStatus.includes(rawStatus) ? rawStatus : 'Terjadwal';

  if (date.length < 3 || title.length < 3 || venue.length < 3 || type.length < 2 || category.length < 2) {
    res.status(400).json({ error: 'Tanggal, nama event, jenis jadwal, lokasi, dan kategori wajib diisi dengan benar.' });
    return;
  }

  const info = db.prepare(
    'UPDATE schedules SET date = ?, title = ?, type = ?, venue = ?, category = ?, status = ? WHERE id = ?'
  ).run(date, title, type, venue, category, status, id);

  if (info.changes === 0) {
    res.status(404).json({ error: 'Jadwal tidak ditemukan.' });
    return;
  }
  registerScheduleType(type);
  res.json({ id, date, title, type, venue, category, status });
});

app.post('/api/admin/schedules/bulk-delete', requireAdmin, (req, res) => {
  const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const cleanIds: string[] = [];
  for (const item of rawIds) {
    const valid = validateId(item);
    if (valid && !cleanIds.includes(valid)) {
      cleanIds.push(valid);
    }
    if (cleanIds.length >= 100) break;
  }

  if (cleanIds.length === 0) {
    res.status(400).json({ error: 'Pilih minimal satu jadwal untuk dihapus.' });
    return;
  }

  const delStmt = db.prepare('DELETE FROM schedules WHERE id = ?');
  let deletedCount = 0;
  const tx = db.transaction(() => {
    for (const id of cleanIds) {
      const info = delStmt.run(id);
      deletedCount += info.changes;
    }
  });
  tx();

  res.json({ ok: true, deletedCount });
});

app.delete('/api/admin/schedules/:id', requireAdmin, (req, res) => {
  const id = validateId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID jadwal tidak valid.' });
    return;
  }
  db.prepare('DELETE FROM schedules WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Protected Coaches CRUD
app.post('/api/admin/coaches', requireAdmin, (req, res) => {
  const name = cleanText(req.body?.name, 80);
  const role = cleanText(req.body?.role, 80);
  const bio = cleanText(req.body?.bio, 400);
  const photo = validateSafeImageUrl(req.body?.photo);

  if (name.length < 2 || role.length < 2 || bio.length < 5) {
    res.status(400).json({ error: 'Nama, jabatan, dan profil singkat pelatih wajib diisi.' });
    return;
  }

  const id = `coach-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  db.prepare(
    'INSERT INTO coaches (id, name, role, bio, photo, sort_order, created_at) VALUES (?, ?, ?, ?, ?, 99, ?)'
  ).run(id, name, role, bio, photo, new Date().toISOString());

  res.status(201).json({ id, name, role, bio, photo });
});

app.put('/api/admin/coaches/:id', requireAdmin, (req, res) => {
  const id = validateId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID pelatih tidak valid.' });
    return;
  }
  const name = cleanText(req.body?.name, 80);
  const role = cleanText(req.body?.role, 80);
  const bio = cleanText(req.body?.bio, 400);
  const photo = validateSafeImageUrl(req.body?.photo);

  if (name.length < 2 || role.length < 2 || bio.length < 5) {
    res.status(400).json({ error: 'Nama, jabatan, dan profil singkat pelatih wajib diisi.' });
    return;
  }

  const info = db.prepare(
    'UPDATE coaches SET name = ?, role = ?, bio = ?, photo = ? WHERE id = ?'
  ).run(name, role, bio, photo, id);

  if (info.changes === 0) {
    res.status(404).json({ error: 'Data pelatih tidak ditemukan.' });
    return;
  }
  res.json({ id, name, role, bio, photo });
});

app.delete('/api/admin/coaches/:id', requireAdmin, (req, res) => {
  const id = validateId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID pelatih tidak valid.' });
    return;
  }
  db.prepare('DELETE FROM coaches WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Protected Gallery CRUD (Cover + Multi Subphotos)
app.post('/api/admin/gallery', requireAdmin, (req, res) => {
  const title = cleanText(req.body?.title, 140);
  const meta = cleanText(req.body?.meta, 100);
  const rawImage = validateSafeImageUrl(req.body?.image);
  const image = rawImage || '/src/assets/images/hero_futsal_arena_1796640562150.jpg';
  const type = 'photo';
  const subphotos = sanitizeSubphotos(req.body?.subphotos);

  if (title.length < 3 || meta.length < 2) {
    res.status(400).json({ error: 'Judul album dan kategori lokasi wajib diisi.' });
    return;
  }

  const id = `gal-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  db.prepare(
    'INSERT INTO gallery (id, title, meta, image, type, subphotos, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
  ).run(id, title, meta, image, type, JSON.stringify(subphotos), new Date().toISOString());

  res.status(201).json({ id, title, meta, image, type, subphotos });
});

app.put('/api/admin/gallery/:id', requireAdmin, (req, res) => {
  const id = validateId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID galeri tidak valid.' });
    return;
  }
  const existing = db.prepare('SELECT type FROM gallery WHERE id = ?').get(id) as { type: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Item galeri tidak ditemukan.' });
    return;
  }

  const title = cleanText(req.body?.title, 140);
  const meta = cleanText(req.body?.meta, 100);
  const rawImage = validateSafeImageUrl(req.body?.image);
  const keepTactical = existing.type === 'tactical' && !rawImage;
  const image = keepTactical ? '' : (rawImage || '/src/assets/images/hero_futsal_arena_1796640562150.jpg');
  const type = keepTactical ? 'tactical' : 'photo';
  const subphotos = sanitizeSubphotos(req.body?.subphotos);

  if (title.length < 3 || meta.length < 2) {
    res.status(400).json({ error: 'Judul album dan kategori lokasi wajib diisi.' });
    return;
  }

  db.prepare('UPDATE gallery SET title = ?, meta = ?, image = ?, type = ?, subphotos = ? WHERE id = ?')
    .run(title, meta, image, type, JSON.stringify(subphotos), id);
  res.json({ id, title, meta, image, type, subphotos });
});

app.delete('/api/admin/gallery/:id', requireAdmin, (req, res) => {
  const id = validateId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID galeri tidak valid.' });
    return;
  }
  db.prepare('DELETE FROM gallery WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Protected Sponsors CRUD
app.post('/api/admin/sponsors', requireAdmin, (req, res) => {
  const name = cleanText(req.body?.name, 100);
  const allowedTiers = ['Main Partner', 'Official Kit & Apparel', 'Official Partner', 'Academy Supporter'];
  const rawTier = cleanText(req.body?.tier, 40);
  const tier = allowedTiers.includes(rawTier) ? rawTier : 'Official Partner';
  const description = cleanText(req.body?.description, 320);
  const logo = validateSafeImageUrl(req.body?.logo);
  const website = validateSafeWebsiteUrl(req.body?.website);

  if (name.length < 2 || description.length < 5) {
    res.status(400).json({ error: 'Nama sponsor dan deskripsi kemitraan wajib diisi.' });
    return;
  }

  const id = `spn-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  db.prepare(
    'INSERT INTO sponsors (id, name, tier, description, logo, website, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, 99, ?)'
  ).run(id, name, tier, description, logo, website, new Date().toISOString());

  res.status(201).json({ id, name, tier, description, logo, website });
});

app.put('/api/admin/sponsors/:id', requireAdmin, (req, res) => {
  const id = validateId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID sponsor tidak valid.' });
    return;
  }
  const name = cleanText(req.body?.name, 100);
  const allowedTiers = ['Main Partner', 'Official Kit & Apparel', 'Official Partner', 'Academy Supporter'];
  const rawTier = cleanText(req.body?.tier, 40);
  const tier = allowedTiers.includes(rawTier) ? rawTier : 'Official Partner';
  const description = cleanText(req.body?.description, 320);
  const logo = validateSafeImageUrl(req.body?.logo);
  const website = validateSafeWebsiteUrl(req.body?.website);

  if (name.length < 2 || description.length < 5) {
    res.status(400).json({ error: 'Nama sponsor dan deskripsi kemitraan wajib diisi.' });
    return;
  }

  const info = db.prepare(
    'UPDATE sponsors SET name = ?, tier = ?, description = ?, logo = ?, website = ? WHERE id = ?'
  ).run(name, tier, description, logo, website, id);

  if (info.changes === 0) {
    res.status(404).json({ error: 'Sponsor tidak ditemukan.' });
    return;
  }
  res.json({ id, name, tier, description, logo, website });
});

app.delete('/api/admin/sponsors/:id', requireAdmin, (req, res) => {
  const id = validateId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID sponsor tidak valid.' });
    return;
  }
  db.prepare('DELETE FROM sponsors WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Protected Merchandise CRUD
app.post('/api/admin/merch', requireAdmin, (req, res) => {
  const name = cleanText(req.body?.name, 120);
  const category = req.body?.category === 'Jersey' ? 'Jersey' : 'Atribut';
  const price = Number(req.body?.price);
  const stock = Number(req.body?.stock);
  const allowedVisuals = ['home-jersey', 'away-kit', 'svg-jacket', 'svg-socks'];
  const visual = allowedVisuals.includes(String(req.body?.visual)) ? String(req.body.visual) : 'svg-socks';
  const image = validateSafeImageUrl(req.body?.image);
  const sizesInput = Array.isArray(req.body?.sizes) ? req.body.sizes : [];
  const sizes = sizesInput.map((s: unknown) => cleanText(s, 20)).filter(Boolean).slice(0, 8);
  const finalSizes = sizes.length > 0 ? sizes : ['All Size'];

  if (name.length < 2 || !Number.isFinite(price) || price < 0 || !Number.isInteger(stock) || stock < 0) {
    res.status(400).json({ error: 'Nama produk, harga, dan stok harus valid.' });
    return;
  }

  const id = `mrc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  db.prepare(
    'INSERT INTO merch (id, name, category, price, stock, sizes, visual, image, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)'
  ).run(id, name, category, Math.round(price), stock, JSON.stringify(finalSizes), visual, image, new Date().toISOString());

  res.status(201).json({ id, name, category, price: Math.round(price), stock, sizes: finalSizes, visual, image });
});

app.put('/api/admin/merch/:id', requireAdmin, (req, res) => {
  const id = validateId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID produk tidak valid.' });
    return;
  }
  const name = cleanText(req.body?.name, 120);
  const category = req.body?.category === 'Jersey' ? 'Jersey' : 'Atribut';
  const price = Number(req.body?.price);
  const stock = Number(req.body?.stock);
  const allowedVisuals = ['home-jersey', 'away-kit', 'svg-jacket', 'svg-socks'];
  const visual = allowedVisuals.includes(String(req.body?.visual)) ? String(req.body.visual) : 'svg-socks';
  const image = validateSafeImageUrl(req.body?.image);
  const sizesInput = Array.isArray(req.body?.sizes) ? req.body.sizes : [];
  const sizes = sizesInput.map((s: unknown) => cleanText(s, 20)).filter(Boolean).slice(0, 8);
  const finalSizes = sizes.length > 0 ? sizes : ['All Size'];

  if (name.length < 2 || !Number.isFinite(price) || price < 0 || !Number.isInteger(stock) || stock < 0) {
    res.status(400).json({ error: 'Nama produk, harga, dan stok harus valid.' });
    return;
  }

  const info = db.prepare(
    'UPDATE merch SET name = ?, category = ?, price = ?, stock = ?, sizes = ?, visual = ?, image = ? WHERE id = ?'
  ).run(name, category, Math.round(price), stock, JSON.stringify(finalSizes), visual, image, id);

  if (info.changes === 0) {
    res.status(404).json({ error: 'Produk tidak ditemukan.' });
    return;
  }
  res.json({ id, name, category, price: Math.round(price), stock, sizes: finalSizes, visual, image });
});

app.delete('/api/admin/merch/:id', requireAdmin, (req, res) => {
  const id = validateId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID produk tidak valid.' });
    return;
  }
  db.prepare('DELETE FROM merch WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Protected Achievements & Trophies CRUD
app.post('/api/admin/achievements', requireAdmin, (req, res) => {
  const year = cleanText(req.body?.year, 24);
  const title = cleanText(req.body?.title, 140);
  const category = cleanText(req.body?.category, 80);
  const description = cleanText(req.body?.description, 320);
  const image = validateSafeImageUrl(req.body?.image);

  if (year.length < 2 || title.length < 2 || description.length < 4) {
    res.status(400).json({ error: 'Tahun, nama prestasi/trophy, dan keterangan wajib diisi.' });
    return;
  }

  const id = `ach-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  db.prepare(
    'INSERT INTO achievements (id, year, title, category, description, image, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
  ).run(id, year, title, category, description, image, new Date().toISOString());

  res.status(201).json({ id, year, title, category, description, image });
});

app.put('/api/admin/achievements/:id', requireAdmin, (req, res) => {
  const id = validateId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID prestasi tidak valid.' });
    return;
  }
  const year = cleanText(req.body?.year, 24);
  const title = cleanText(req.body?.title, 140);
  const category = cleanText(req.body?.category, 80);
  const description = cleanText(req.body?.description, 320);
  const image = validateSafeImageUrl(req.body?.image);

  if (year.length < 2 || title.length < 2 || description.length < 4) {
    res.status(400).json({ error: 'Tahun, nama prestasi/trophy, dan keterangan wajib diisi.' });
    return;
  }

  const info = db.prepare(
    'UPDATE achievements SET year = ?, title = ?, category = ?, description = ?, image = ? WHERE id = ?'
  ).run(year, title, category, description, image, id);

  if (info.changes === 0) {
    res.status(404).json({ error: 'Data prestasi tidak ditemukan.' });
    return;
  }
  res.json({ id, year, title, category, description, image });
});

app.delete('/api/admin/achievements/:id', requireAdmin, (req, res) => {
  const id = validateId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID prestasi tidak valid.' });
    return;
  }
  db.prepare('DELETE FROM achievements WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.delete('/api/admin/messages/:id', requireAdmin, (req, res) => {
  const id = validateId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID pesan tidak valid.' });
    return;
  }
  db.prepare('DELETE FROM messages WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Unmatched API routes should return JSON 404 rather than HTML fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
});

// ==================== VITE / STATIC SERVER ====================
async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'custom'
    });
    app.use(vite.middlewares);
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'index.html'));
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ghaza Academy server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
