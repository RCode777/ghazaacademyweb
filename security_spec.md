# Security Specification — Ghaza Futsal Academy Firestore

## 1. Data Invariants
1. **Default-Deny Catch-All**: Semua path yang tidak didefinisikan secara eksplisit ditolak (`allow read, write: if false;`).
2. **PII Isolation (`messages`)**: Data pesan kontak pengunjung (`name`, `contact`, `message`) hanya boleh dibuat oleh pengunjung (`create` dengan validasi skema ketat & `createdAt == request.time`), tidak boleh dibaca (`get`/`list`), diubah (`update`), atau dihapus (`delete`) oleh siapa pun kecuali admin terverifikasi (`email_verified == true`).
3. **Public Content vs Admin Mutation**: Koleksi konten publik (`schedules`, `coaches`, `gallery`, `sponsors`, `merch`, `achievements`, `settings/public`) dapat dibaca publik, tetapi hanya dapat dibuat, diubah, atau dihapus oleh admin terverifikasi.
4. **Validation Blueprints & Temporal Integrity**: Setiap dokumen wajib lolos validasi tipe, batas panjang string/array, allowlist key (`hasAll` + `hasOnly`), immutability `createdAt`, serta server timestamp `request.time`.
5. **Privilege Escalation Prevention (`admins`)**: Pengguna tidak dapat mendaftarkan dirinya sendiri sebagai admin atau membaca daftar admin jika bukan admin terverifikasi.

## 2. "Dirty Dozen" Adversarial Payloads (Harus Menghasilkan PERMISSION_DENIED)
1. **Unauthenticated Write to Public Schedule**: Visitor anonim mengirim `create` ke `/schedules/sch-evil` -> DITOLAK.
2. **Shadow Field Injection on Contact Message**: Pengunjung mengirim `/messages/msg-1` disertai field tambahan `isAdmin: true` -> DITOLAK (`keys().hasOnly`).
3. **Oversized Document ID Poisoning**: Pengirim menyisipkan ID > 128 karakter atau karakter ilegal (`../hack`) -> DITOLAK (`isValidId`).
4. **Unverified Admin Email Spoofing**: Akun dengan `email == 'systemsupport46@gmail.com'` tetapi `email_verified == false` mencoba `update` `/settings/public` -> DITOLAK (`isVerifiedUser`).
5. **PII Scraping (`messages` list/get)**: Pengguna login non-admin mencoba membaca `/messages` atau `/messages/msg-1` -> DITOLAK.
6. **Client Timestamp Tampering**: Pengirim menyisipkan `createdAt` masa lalu/depan (bukan `serverTimestamp()`) saat mengirim pesan -> DITOLAK (`createdAt == request.time`).
7. **Immutable Field Mutation**: Admin mencoba mengubah `createdAt` pada update dokumen jadwal -> DITOLAK (`incoming().createdAt == existing().createdAt`).
8. **Self-Assigned Admin Escalation**: Pengguna login non-admin mencoba `create` `/admins/{uid}` untuk UID miliknya sendiri -> DITOLAK.
9. **Value Poisoning on Status Enum**: Pengirim mencoba menulis `status: "Hacked"` pada jadwal atau `topic: "Spam"` pada pesan -> DITOLAK.
10. **Oversized Array / String Exhaustion**: Pengirim mengirim `message` > 1000 karakter atau `subphotos` > 8 item -> DITOLAK.
11. **Settings Path Enumeration**: Pengunjung mencoba membaca/menulis `/settings/secret` selain `/settings/public` -> DITOLAK.
12. **Message Tampering After Submission**: Pengirim/non-admin mencoba `update` dokumen `/messages/msg-1` -> DITOLAK (`allow update: if false`).
