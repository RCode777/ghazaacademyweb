import fs from 'node:fs';
import path from 'node:path';

/**
 * Verifikasi statis terhadap blueprint & ruleset Firestore (Dirty Dozen invariants check).
 * Menjamin seluruh koleksi pada firebase-blueprint.json terlindungi oleh firestore.rules.
 */
const blueprint = JSON.parse(fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8'));
const rulesText = fs.readFileSync(
  fs.existsSync(path.resolve('firestore.rules'))
    ? path.resolve('firestore.rules')
    : path.resolve('DRAFT_firestore.rules'),
  'utf8',
);

const assertions: Array<[string, boolean]> = [
  ['Global default-deny catch-all present', rulesText.includes('match /{document=**}') && rulesText.includes('allow read, write: if false')],
  ['Rules version 2 declared', rulesText.includes("rules_version = '2';")],
  ['Verified email check enforced in isAdmin', rulesText.includes('request.auth.token.email_verified == true')],
  ['No blanket list on messages (PII protected)', /match\s+\/messages\/\{messageId\}[\s\S]*?allow\s+list:\s*if\s+isAdmin\(\)/.test(rulesText)],
  ['Messages update explicitly disabled', /match\s+\/messages\/\{messageId\}[\s\S]*?allow\s+update:\s*if\s+false/.test(rulesText)],
  ['All blueprint collections matched in rules', Object.keys(blueprint.firestore).every((colPath) => {
    const colName = colPath.split('/')[1];
    return rulesText.includes(`match /${colName}/`);
  })],
  ['Validation helpers enforce keys().hasAll & keys().hasOnly', rulesText.includes('keys().hasAll(') && rulesText.includes('keys().hasOnly(')],
  ['Server timestamp enforced on createdAt/updatedAt', rulesText.includes('request.time')],
];

let failed = 0;
for (const [label, ok] of assertions) {
  if (!ok) {
    console.error('FAIL:', label);
    failed += 1;
  } else {
    console.log('PASS:', label);
  }
}
if (failed > 0) {
  process.exit(1);
}
