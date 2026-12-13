// node backup.test.mjs : vérifie le format de sauvegarde (pack puis unpack)
import assert from 'node:assert/strict';
import { pack, unpack, BAD_FILE } from './backup.js';

const a = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
const b = new Blob([new Uint8Array([9, 8, 7, 6, 5])], { type: 'image/png' });
const header = { createdAt: '2026-12-13', settings: { bandsVisible: '1' }, scores: [{ id: 's1', title: 'Ave verum é' }], marks: [] };
const file = pack(header, [{ meta: { scoreId: 's1', n: 0 }, blob: a }, { meta: { scoreId: 's1', n: 1 }, blob: b }]);

const { header: h, page } = await unpack(file);
assert.equal(h.scores[0].title, 'Ave verum é', 'en-tête relu (UTF-8)');
assert.equal(h.pages.length, 2);
assert.deepEqual([...new Uint8Array(await page(h.pages[0]).arrayBuffer())], [1, 2, 3], 'page 1 identique');
assert.deepEqual([...new Uint8Array(await page(h.pages[1]).arrayBuffer())], [9, 8, 7, 6, 5], 'page 2 identique');
assert.equal(page(h.pages[1]).type, 'image/png');

await assert.rejects(unpack(new Blob(['pas une sauvegarde du tout'])), { message: BAD_FILE });
await assert.rejects(unpack(new Blob(['PARTBK01'])), { message: BAD_FILE }, 'fichier tronqué');

console.log('backup: OK', file.size, 'octets');
