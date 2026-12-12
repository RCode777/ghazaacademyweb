import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore/lite';
import {
  collection as rtCollection,
  limit as rtLimit,
  onSnapshot,
  orderBy as rtOrderBy,
  query as rtQuery,
  type Query,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, dbLite, googleProvider } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import {
  ALLOWED_CONTACT_TOPICS,
  ALLOWED_MERCH_CATEGORIES,
  ALLOWED_MERCH_VISUALS,
  ALLOWED_SCHEDULE_STATUS,
  ALLOWED_SPONSOR_TIERS,
  cleanText,
  DEFAULT_ACHIEVEMENTS,
  DEFAULT_COACHES,
  DEFAULT_GALLERY,
  DEFAULT_MERCH,
  DEFAULT_PLAYERS_COUNT,
  DEFAULT_SCHEDULE_TYPES,
  DEFAULT_SCHEDULES,
  DEFAULT_SPONSORS,
  generateDocId,
  sanitizeImage,
  sanitizeWebsite,
  validateDocId,
} from './defaultAcademyData';

const BOOTSTRAPPED_ADMIN_EMAIL = 'systemsupport46@gmail.com';

let authReady = false;
let currentUser: User | null = null;
let currentIsAdmin = false;
let authWaiters: Array<() => void> = [];

async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if ((user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return true;
  }
  try {
    const snap = await getDoc(doc(dbLite, 'admins', user.uid));
    return snap.exists();
  } catch (err) {
    // Expected permission denial if non-admin checks anything else; own uid check is allowed by rules
    console.warn('Admin check failed:', err);
    return false;
  }
}

const authInitPromise = new Promise<void>((resolve) => {
  onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    currentIsAdmin = await checkIsAdminUser(user);
    authReady = true;
    resolve();
    const pending = authWaiters.slice();
    authWaiters = [];
    pending.forEach((fn) => fn());
  });
});

async function waitForAuthReady(): Promise<void> {
  if (authReady) return;
  await authInitPromise;
}

function assertAdminOrThrow(): void {
  if (!currentUser || !currentIsAdmin) {
    throw new Error('Akses ditolak. Silakan masuk dengan akun Google Admin terlebih dahulu.');
  }
}

async function ensureSettingsExists(playersCount = DEFAULT_PLAYERS_COUNT, scheduleTypes = DEFAULT_SCHEDULE_TYPES): Promise<void> {
  const settingsRef = doc(dbLite, 'settings', 'public');
  try {
    const snap = await getDoc(settingsRef);
    if (!snap.exists()) {
      await setDoc(settingsRef, {
        playersCount,
        scheduleTypes: scheduleTypes.slice(0, 20),
        seeded: true,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/public');
  }
}

function isOfflineOrNetworkError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    msg.includes('client is offline') ||
    msg.includes('network') ||
    msg.includes('unavailable') ||
    msg.includes('failed to fetch') ||
    msg.includes('load failed') ||
    msg.includes('deadline-exceeded') ||
    msg.includes('could not reach cloud firestore')
  );
}

async function fetchPublicCollections(includeMessages: boolean) {
  let playersCount = DEFAULT_PLAYERS_COUNT;
  let scheduleTypes = [...DEFAULT_SCHEDULE_TYPES];
  let seeded = false;

  try {
    const settingsSnap = await getDoc(doc(dbLite, 'settings', 'public'));
    if (settingsSnap.exists()) {
      const sData = settingsSnap.data();
      seeded = Boolean(sData.seeded);
      if (typeof sData.playersCount === 'number' && Number.isInteger(sData.playersCount)) {
        playersCount = sData.playersCount;
      }
      if (Array.isArray(sData.scheduleTypes) && sData.scheduleTypes.length > 0) {
        scheduleTypes = sData.scheduleTypes.map((t) => cleanText(t, 40)).filter((t) => t.length >= 2).slice(0, 20);
      }
    }
  } catch (error) {
    if (!includeMessages && isOfflineOrNetworkError(error)) {
      console.warn('Firestore sedang offline; menampilkan data bawaan akademi sementara.');
      return {
        seeded: false,
        playersCount: DEFAULT_PLAYERS_COUNT,
        scheduleTypes: [...DEFAULT_SCHEDULE_TYPES],
        schedules: DEFAULT_SCHEDULES,
        coaches: DEFAULT_COACHES,
        gallery: DEFAULT_GALLERY,
        sponsors: DEFAULT_SPONSORS,
        merch: DEFAULT_MERCH,
        achievements: DEFAULT_ACHIEVEMENTS,
        messages: [],
      };
    }
    handleFirestoreError(error, OperationType.GET, 'settings/public');
  }

  async function readSorted(colName: string) {
    try {
      const q = query(collection(dbLite, colName), orderBy('sortOrder', 'asc'), limit(100));
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (error) {
      if (!includeMessages && isOfflineOrNetworkError(error)) {
        return null;
      }
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  }

  const [schedulesRaw, coachesRaw, galleryRaw, sponsorsRaw, merchRaw, achievementsRaw] = await Promise.all([
    readSorted('schedules'),
    readSorted('coaches'),
    readSorted('gallery'),
    readSorted('sponsors'),
    readSorted('merch'),
    readSorted('achievements'),
  ]);

  if (
    !includeMessages &&
    (schedulesRaw === null ||
      coachesRaw === null ||
      galleryRaw === null ||
      sponsorsRaw === null ||
      merchRaw === null ||
      achievementsRaw === null)
  ) {
    return {
      seeded: false,
      playersCount: DEFAULT_PLAYERS_COUNT,
      scheduleTypes: [...DEFAULT_SCHEDULE_TYPES],
      schedules: DEFAULT_SCHEDULES,
      coaches: DEFAULT_COACHES,
      gallery: DEFAULT_GALLERY,
      sponsors: DEFAULT_SPONSORS,
      merch: DEFAULT_MERCH,
      achievements: DEFAULT_ACHIEVEMENTS,
      messages: [],
    };
  }

  const schedules = schedulesRaw || [];
  const coaches = coachesRaw || [];
  const gallery = galleryRaw || [];
  const sponsors = sponsorsRaw || [];
  const merch = merchRaw || [];
  const achievements = achievementsRaw || [];

  let messages: Array<Record<string, unknown>> = [];
  if (includeMessages) {
    try {
      const msgQ = query(collection(dbLite, 'messages'), orderBy('createdAt', 'desc'), limit(100));
      const msgSnap = await getDocs(msgQ);
      messages = msgSnap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          createdAt: raw.createdLabel || '',
          name: raw.name || '',
          contact: raw.contact || '',
          topic: raw.topic || '',
          message: raw.message || '',
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'messages');
    }
  }

  // If DB is not yet seeded and not in admin mode (or public preview), provide in-memory defaults read-only
  const hasAnyDocs =
    seeded ||
    schedules.length > 0 ||
    coaches.length > 0 ||
    gallery.length > 0 ||
    sponsors.length > 0 ||
    merch.length > 0 ||
    achievements.length > 0;

  if (!hasAnyDocs && !includeMessages) {
    return {
      seeded: false,
      playersCount: DEFAULT_PLAYERS_COUNT,
      scheduleTypes: [...DEFAULT_SCHEDULE_TYPES],
      schedules: DEFAULT_SCHEDULES,
      coaches: DEFAULT_COACHES,
      gallery: DEFAULT_GALLERY,
      sponsors: DEFAULT_SPONSORS,
      merch: DEFAULT_MERCH,
      achievements: DEFAULT_ACHIEVEMENTS,
      messages: [],
    };
  }

  return {
    seeded: hasAnyDocs,
    playersCount,
    scheduleTypes,
    schedules,
    coaches,
    gallery,
    sponsors,
    merch,
    achievements,
    messages,
  };
}

function normalizeSizes(rawSizes: unknown): string[] {
  const arr = Array.isArray(rawSizes)
    ? rawSizes
    : typeof rawSizes === 'string'
      ? rawSizes.split(',')
      : [];
  const cleaned = arr
    .map((s) => cleanText(s, 20))
    .filter((s) => s.length >= 1)
    .slice(0, 15);
  return cleaned.length ? cleaned : ['All Size'];
}

function normalizeSubphotos(raw: unknown): Array<{ url: string; caption: string }> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ url: string; caption: string }> = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const url = sanitizeImage(obj.url);
    if (!url) continue;
    const caption = cleanText(obj.caption, 160);
    out.push({ url, caption });
    if (out.length >= 8) break;
  }
  return out;
}

export const ghazaFirebase = {
  async getAuthStatus() {
    await waitForAuthReady();
    return {
      authenticated: Boolean(currentUser),
      isAdmin: currentIsAdmin,
      email: currentUser?.email || '',
      displayName: currentUser?.displayName || '',
    };
  },

  async signInAdminWithGoogle() {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    currentUser = user;
    currentIsAdmin = await checkIsAdminUser(user);
    if (!currentIsAdmin) {
      const triedEmail = user.email || 'Akun Google ini';
      await signOut(auth);
      currentUser = null;
      throw new Error(
        `${triedEmail} tidak terdaftar sebagai Admin resmi Ghaza Academy.`,
      );
    }
    return {
      authenticated: true,
      isAdmin: true,
      email: user.email || '',
      displayName: user.displayName || '',
    };
  },

  async signOutAdmin() {
    await signOut(auth);
    currentUser = null;
    currentIsAdmin = false;
  },

  async fetchPublicData() {
    return fetchPublicCollections(false);
  },

  async fetchAdminData() {
    await waitForAuthReady();
    assertAdminOrThrow();
    return fetchPublicCollections(true);
  },

  async seedDefaultAcademyData() {
    await waitForAuthReady();
    assertAdminOrThrow();

    const batch = writeBatch(dbLite);
    const settingsRef = doc(dbLite, 'settings', 'public');
    batch.set(settingsRef, {
      playersCount: DEFAULT_PLAYERS_COUNT,
      scheduleTypes: [...DEFAULT_SCHEDULE_TYPES],
      seeded: true,
      updatedAt: serverTimestamp(),
    });

    for (const s of DEFAULT_SCHEDULES) {
      batch.set(doc(dbLite, 'schedules', s.id), {
        date: s.date,
        title: s.title,
        type: s.type,
        venue: s.venue,
        category: s.category,
        status: s.status,
        sortOrder: s.sortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const c of DEFAULT_COACHES) {
      batch.set(doc(dbLite, 'coaches', c.id), {
        name: c.name,
        role: c.role,
        bio: c.bio,
        photo: c.photo,
        sortOrder: c.sortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const g of DEFAULT_GALLERY) {
      batch.set(doc(dbLite, 'gallery', g.id), {
        title: g.title,
        meta: g.meta,
        image: g.image,
        type: g.type,
        subphotos: g.subphotos,
        sortOrder: g.sortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const sp of DEFAULT_SPONSORS) {
      batch.set(doc(dbLite, 'sponsors', sp.id), {
        name: sp.name,
        tier: sp.tier,
        description: sp.description,
        logo: sp.logo,
        website: sp.website,
        sortOrder: sp.sortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const m of DEFAULT_MERCH) {
      batch.set(doc(dbLite, 'merch', m.id), {
        name: m.name,
        category: m.category,
        price: m.price,
        stock: m.stock,
        sizes: m.sizes,
        visual: m.visual,
        image: m.image,
        sortOrder: m.sortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const a of DEFAULT_ACHIEVEMENTS) {
      batch.set(doc(dbLite, 'achievements', a.id), {
        year: a.year,
        title: a.title,
        category: a.category,
        description: a.description,
        image: a.image,
        sortOrder: a.sortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'batch-seed');
    }
  },

  subscribeAdminMessages(
    onNewMessage: (msg: Record<string, unknown>) => void,
  ): Unsubscribe {
    if (!authReady || !currentUser || !currentIsAdmin) {
      return () => {};
    }
    let initialDone = false;
    const seenIds = new Set<string>();
    const q = rtQuery(
      rtCollection(db, 'messages'),
      rtOrderBy('createdAt', 'desc'),
      rtLimit(50),
    );
    return onSnapshotSafe(q, seenIds, () => {
      const wasInit = initialDone;
      initialDone = true;
      return wasInit;
    }, onNewMessage);
  },

  async submitContactMessage(payload: {
    name?: string;
    contact?: string;
    topic?: string;
    message?: string;
  }) {
    const name = cleanText(payload.name, 80);
    const contact = cleanText(payload.contact, 100);
    const rawTopic = cleanText(payload.topic, 60);
    const topic = (ALLOWED_CONTACT_TOPICS as readonly string[]).includes(rawTopic)
      ? rawTopic
      : 'Pendaftaran Trial Akademi';
    const message = cleanText(payload.message, 1000);

    if (name.length < 2 || contact.length < 5 || message.length < 8) {
      throw new Error(
        'Mohon lengkapi nama, kontak yang valid, serta pesan minimal 8 karakter.',
      );
    }

    const now = new Date();
    const createdLabel =
      now.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }) +
      ', ' +
      now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const id = generateDocId('msg');

    try {
      await setDoc(doc(dbLite, 'messages', id), {
        createdLabel: cleanText(createdLabel, 60),
        name,
        contact,
        topic,
        message,
        createdAt: serverTimestamp(),
      });
      return { ok: true, id };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `messages/${id}`);
    }
  },

  async updatePlayersCount(rawCount: number) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const count = Math.trunc(Number(rawCount));
    if (!Number.isInteger(count) || count < 0 || count > 9999) {
      throw new Error('Jumlah pemain harus bilangan bulat antara 0 sampai 9999.');
    }
    const settingsRef = doc(dbLite, 'settings', 'public');
    try {
      const snap = await getDoc(settingsRef);
      if (!snap.exists()) {
        await setDoc(settingsRef, {
          playersCount: count,
          scheduleTypes: [...DEFAULT_SCHEDULE_TYPES],
          seeded: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(settingsRef, {
          playersCount: count,
          updatedAt: serverTimestamp(),
        });
      }
      return { playersCount: count };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'settings/public');
    }
  },

  async addScheduleType(rawType: string) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const typeName = cleanText(rawType, 40);
    if (typeName.length < 2) {
      throw new Error('Nama jenis jadwal minimal 2 karakter.');
    }
    const settingsRef = doc(dbLite, 'settings', 'public');
    try {
      const snap = await getDoc(settingsRef);
      const existingTypes =
        snap.exists() && Array.isArray(snap.data().scheduleTypes)
          ? snap.data().scheduleTypes.map((t: unknown) => cleanText(t, 40)).filter(Boolean)
          : [...DEFAULT_SCHEDULE_TYPES];
      const hasDup = existingTypes.some(
        (t: string) => t.toLowerCase() === typeName.toLowerCase(),
      );
      const nextTypes = hasDup ? existingTypes : [...existingTypes, typeName].slice(0, 20);
      if (!snap.exists()) {
        await setDoc(settingsRef, {
          playersCount: DEFAULT_PLAYERS_COUNT,
          scheduleTypes: nextTypes,
          seeded: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(settingsRef, {
          scheduleTypes: nextTypes,
          updatedAt: serverTimestamp(),
        });
      }
      return { type: typeName, scheduleTypes: nextTypes };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'settings/public');
    }
  },

  async saveSchedule(editId: string | null, payload: Record<string, unknown>) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const date = cleanText(payload.date, 80);
    const title = cleanText(payload.title, 140);
    const type = cleanText(payload.type, 40);
    const venue = cleanText(payload.venue, 120);
    const category = cleanText(payload.category, 40);
    const rawStatus = cleanText(payload.status, 30);
    const status = (ALLOWED_SCHEDULE_STATUS as readonly string[]).includes(rawStatus)
      ? rawStatus
      : 'Terjadwal';

    if (
      date.length < 3 ||
      title.length < 3 ||
      venue.length < 3 ||
      type.length < 2 ||
      category.length < 2
    ) {
      throw new Error(
        'Tanggal, nama event, jenis jadwal, lokasi, dan kategori wajib diisi dengan benar.',
      );
    }

    await ensureSettingsExists();
    await this.addScheduleType(type);

    if (editId) {
      const validId = validateDocId(editId);
      if (!validId) throw new Error('ID jadwal tidak valid.');
      try {
        await updateDoc(doc(dbLite, 'schedules', validId), {
          date,
          title,
          type,
          venue,
          category,
          status,
          updatedAt: serverTimestamp(),
        });
        return { id: validId };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `schedules/${validId}`);
      }
    } else {
      const id = generateDocId('sch');
      try {
        await setDoc(doc(dbLite, 'schedules', id), {
          date,
          title,
          type,
          venue,
          category,
          status,
          sortOrder: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { id };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `schedules/${id}`);
      }
    }
  },

  async deleteSchedule(rawId: string) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const id = validateDocId(rawId);
    if (!id) throw new Error('ID jadwal tidak valid.');
    try {
      await deleteDoc(doc(dbLite, 'schedules', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `schedules/${id}`);
    }
  },

  async bulkDeleteSchedules(rawIds: unknown[]) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const cleanIds: string[] = [];
    for (const raw of rawIds) {
      const id = validateDocId(raw);
      if (id && !cleanIds.includes(id)) cleanIds.push(id);
      if (cleanIds.length >= 100) break;
    }
    if (!cleanIds.length) {
      throw new Error('Pilih minimal satu jadwal untuk dihapus.');
    }
    const batch = writeBatch(dbLite);
    cleanIds.forEach((id) => batch.delete(doc(dbLite, 'schedules', id)));
    try {
      await batch.commit();
      return { ok: true, deletedCount: cleanIds.length };
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'schedules/bulk');
    }
  },

  async saveCoach(editId: string | null, payload: Record<string, unknown>) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const name = cleanText(payload.name, 80);
    const role = cleanText(payload.role, 80);
    const bio = cleanText(payload.bio, 320);
    const photo = sanitizeImage(payload.photo);

    if (name.length < 2 || role.length < 2 || bio.length < 5) {
      throw new Error('Nama pelatih, jabatan, dan deskripsi wajib diisi.');
    }
    await ensureSettingsExists();

    if (editId) {
      const validId = validateDocId(editId);
      if (!validId) throw new Error('ID pelatih tidak valid.');
      try {
        await updateDoc(doc(dbLite, 'coaches', validId), {
          name,
          role,
          bio,
          photo,
          updatedAt: serverTimestamp(),
        });
        return { id: validId };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `coaches/${validId}`);
      }
    } else {
      const id = generateDocId('coach');
      try {
        await setDoc(doc(dbLite, 'coaches', id), {
          name,
          role,
          bio,
          photo,
          sortOrder: 99,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { id };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `coaches/${id}`);
      }
    }
  },

  async deleteCoach(rawId: string) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const id = validateDocId(rawId);
    if (!id) throw new Error('ID pelatih tidak valid.');
    try {
      await deleteDoc(doc(dbLite, 'coaches', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `coaches/${id}`);
    }
  },

  async saveGallery(editId: string | null, payload: Record<string, unknown>) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const title = cleanText(payload.title, 120);
    const meta = cleanText(payload.meta, 120);
    const type: 'photo' | 'tactical' =
      payload.type === 'tactical' ? 'tactical' : 'photo';
    const rawImage = sanitizeImage(payload.image);
    const image =
      type === 'tactical'
        ? ''
        : rawImage || '/src/assets/images/hero_futsal_arena_1796640562150.jpg';
    const subphotos = normalizeSubphotos(payload.subphotos);

    if (title.length < 3 || meta.length < 3) {
      throw new Error('Judul dan keterangan galeri wajib diisi.');
    }
    await ensureSettingsExists();

    if (editId) {
      const validId = validateDocId(editId);
      if (!validId) throw new Error('ID galeri tidak valid.');
      try {
        await updateDoc(doc(dbLite, 'gallery', validId), {
          title,
          meta,
          image,
          type,
          subphotos,
          updatedAt: serverTimestamp(),
        });
        return { id: validId };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `gallery/${validId}`);
      }
    } else {
      const id = generateDocId('gal');
      try {
        await setDoc(doc(dbLite, 'gallery', id), {
          title,
          meta,
          image,
          type,
          subphotos,
          sortOrder: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { id };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `gallery/${id}`);
      }
    }
  },

  async deleteGallery(rawId: string) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const id = validateDocId(rawId);
    if (!id) throw new Error('ID galeri tidak valid.');
    try {
      await deleteDoc(doc(dbLite, 'gallery', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `gallery/${id}`);
    }
  },

  async saveSponsor(editId: string | null, payload: Record<string, unknown>) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const name = cleanText(payload.name, 100);
    const rawTier = cleanText(payload.tier, 40);
    const tier = (ALLOWED_SPONSOR_TIERS as readonly string[]).includes(rawTier)
      ? rawTier
      : 'Official Partner';
    const description = cleanText(payload.description, 320);
    const logo = sanitizeImage(payload.logo);
    const website = sanitizeWebsite(payload.website);

    if (name.length < 2 || description.length < 5) {
      throw new Error('Nama sponsor dan deskripsi kerja sama wajib diisi.');
    }
    await ensureSettingsExists();

    if (editId) {
      const validId = validateDocId(editId);
      if (!validId) throw new Error('ID sponsor tidak valid.');
      try {
        await updateDoc(doc(dbLite, 'sponsors', validId), {
          name,
          tier,
          description,
          logo,
          website,
          updatedAt: serverTimestamp(),
        });
        return { id: validId };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `sponsors/${validId}`);
      }
    } else {
      const id = generateDocId('spn');
      try {
        await setDoc(doc(dbLite, 'sponsors', id), {
          name,
          tier,
          description,
          logo,
          website,
          sortOrder: 99,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { id };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `sponsors/${id}`);
      }
    }
  },

  async deleteSponsor(rawId: string) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const id = validateDocId(rawId);
    if (!id) throw new Error('ID sponsor tidak valid.');
    try {
      await deleteDoc(doc(dbLite, 'sponsors', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `sponsors/${id}`);
    }
  },

  async saveMerch(editId: string | null, payload: Record<string, unknown>) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const name = cleanText(payload.name, 120);
    const rawCategory = cleanText(payload.category, 40);
    const category = (ALLOWED_MERCH_CATEGORIES as readonly string[]).includes(
      rawCategory,
    )
      ? rawCategory
      : 'Jersey';
    const price = Math.trunc(Number(payload.price));
    const stock = Math.trunc(Number(payload.stock));
    const sizes = normalizeSizes(payload.sizes);
    const image = sanitizeImage(payload.image);
    const rawVisual = cleanText(payload.visual, 40);
    const visual = image
      ? 'custom-image'
      : (ALLOWED_MERCH_VISUALS as readonly string[]).includes(rawVisual)
        ? rawVisual
        : 'home-jersey';

    if (
      name.length < 2 ||
      !Number.isInteger(price) ||
      price < 0 ||
      price > 50000000 ||
      !Number.isInteger(stock) ||
      stock < 0 ||
      stock > 99999
    ) {
      throw new Error('Data produk merchandise tidak valid.');
    }
    await ensureSettingsExists();

    if (editId) {
      const validId = validateDocId(editId);
      if (!validId) throw new Error('ID produk tidak valid.');
      try {
        await updateDoc(doc(dbLite, 'merch', validId), {
          name,
          category,
          price,
          stock,
          sizes,
          visual,
          image,
          updatedAt: serverTimestamp(),
        });
        return { id: validId };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `merch/${validId}`);
      }
    } else {
      const id = generateDocId('mrc');
      try {
        await setDoc(doc(dbLite, 'merch', id), {
          name,
          category,
          price,
          stock,
          sizes,
          visual,
          image,
          sortOrder: 99,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { id };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `merch/${id}`);
      }
    }
  },

  async deleteMerch(rawId: string) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const id = validateDocId(rawId);
    if (!id) throw new Error('ID produk tidak valid.');
    try {
      await deleteDoc(doc(dbLite, 'merch', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `merch/${id}`);
    }
  },

  async saveAchievement(editId: string | null, payload: Record<string, unknown>) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const year = cleanText(payload.year, 20);
    const title = cleanText(payload.title, 120);
    const category = cleanText(payload.category, 60);
    const description = cleanText(payload.description, 320);
    const image = sanitizeImage(payload.image);

    if (
      year.length < 2 ||
      title.length < 3 ||
      category.length < 2 ||
      description.length < 5
    ) {
      throw new Error(
        'Tahun, nama prestasi/trophy, kategori, dan deskripsi wajib diisi.',
      );
    }
    await ensureSettingsExists();

    if (editId) {
      const validId = validateDocId(editId);
      if (!validId) throw new Error('ID prestasi tidak valid.');
      try {
        await updateDoc(doc(dbLite, 'achievements', validId), {
          year,
          title,
          category,
          description,
          image,
          updatedAt: serverTimestamp(),
        });
        return { id: validId };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `achievements/${validId}`);
      }
    } else {
      const id = generateDocId('ach');
      try {
        await setDoc(doc(dbLite, 'achievements', id), {
          year,
          title,
          category,
          description,
          image,
          sortOrder: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { id };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `achievements/${id}`);
      }
    }
  },

  async deleteAchievement(rawId: string) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const id = validateDocId(rawId);
    if (!id) throw new Error('ID prestasi tidak valid.');
    try {
      await deleteDoc(doc(dbLite, 'achievements', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `achievements/${id}`);
    }
  },

  async deleteMessage(rawId: string) {
    await waitForAuthReady();
    assertAdminOrThrow();
    const id = validateDocId(rawId);
    if (!id) throw new Error('ID pesan tidak valid.');
    try {
      await deleteDoc(doc(dbLite, 'messages', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `messages/${id}`);
    }
  },
};

function onSnapshotSafe(
  q: Query,
  seenIds: Set<string>,
  checkAndMarkInit: () => boolean,
  onNewMessage: (msg: Record<string, unknown>) => void,
): Unsubscribe {
  return onSnapshot(
    q,
    (snapshot) => {
      const wasInitialDone = checkAndMarkInit();
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const docId = change.doc.id;
          if (!wasInitialDone) {
            seenIds.add(docId);
            return;
          }
          if (seenIds.has(docId)) return;
          seenIds.add(docId);
          const raw = change.doc.data();
          onNewMessage({
            id: docId,
            createdAt: raw.createdLabel || '',
            name: raw.name || '',
            contact: raw.contact || '',
            topic: raw.topic || '',
            message: raw.message || '',
          });
        }
      });
    },
    (error) => {
      if (isOfflineOrNetworkError(error)) {
        console.warn('Live listener pesan admin sedang offline:', error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, 'messages');
    },
  );
}

declare global {
  interface Window {
    ghazaFirebase: typeof ghazaFirebase;
  }
}

window.ghazaFirebase = ghazaFirebase;
window.dispatchEvent(new CustomEvent('ghaza:firebase-ready'));
