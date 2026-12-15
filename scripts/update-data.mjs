// Downloads GameTora's character-cards file and saves a trimmed copy to data/characters.json.
// Also copies the images the page needs into images/, fetching only ones not already there.
// Run with Node 18+:  node scripts/update-data.mjs
import { writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const BASE = 'https://gametora.com';
// Put your repository address here so GameTora can see who is fetching.
const HEADERS = { 'User-Agent': 'uma-team-trials-planner (https://github.com/KizuSeirei/Uma_TT_Planner)' };

async function get(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return res;
}

// GameTora lists the current hash of every data file in a small manifest.
// The data file is then /data/umamusume/character-cards.<hash>.json
async function findDataUrl() {
  const manifest = await (await get(`${BASE}/data/manifests/umamusume.json`)).json();
  const hash = manifest['character-cards'];
  if (!hash) throw new Error('The manifest has no entry for "character-cards".');
  return `${BASE}/data/umamusume/character-cards.${hash}.json`;
}

const url = await findDataUrl();
console.log('Using', url);
const raw = await (await get(url)).json();

// Keep every card that has a Global release date (the page hides ones not out yet).
const cards = raw
  .filter((c) => c.release_en)
  .map((c) => ({
    id: c.card_id,
    char: c.char_id,
    name: c.name_en,
    title: c.title_en_gl || `[${c.title}]`,
    rarity: c.rarity,
    // turf, dirt, sprint, mile, medium, long, front, pace, late, end
    apt: c.aptitude,
    release: c.release_en,
    slug: c.url_name,
    unique: c.skills_unique,
    innate: c.skills_innate,
  }));

await mkdir('data', { recursive: true });
await writeFile('data/characters.json', JSON.stringify({ cards }, null, 1) + '\n');
console.log(`Saved ${cards.length} cards`);

// Images: the 8 grade icons (G to S) once, and a 128px portrait for each card the first time it appears.
// Files already in images/ are skipped, so a normal week makes no image requests at all.
const GRADES = 'GFEDCBAS';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fetched = 0, failed = 0;
async function copy(url, file) {
  if (existsSync(file)) return;
  try {
    await writeFile(file, Buffer.from(await (await get(url)).arrayBuffer()));
    fetched++;
  } catch (e) {
    failed++; console.warn('Skipped', url, '-', e.message); // e.g. a brand-new card with no picture yet; retried next run
  }
  await wait(300); // go gently on GameTora's server
}
await mkdir('images/grades', { recursive: true });
await mkdir('images/portraits', { recursive: true });
for (let i = 0; i < GRADES.length; i++) {
  await copy(`https://media.gametora.com/umamusume/ui/rank/simple/${String(i * 2).padStart(2, '0')}.png`, `images/grades/${GRADES[i]}.png`);
}
for (const c of cards) {
  await copy(`${BASE}/images/umamusume/characters/thumb/chara_stand_${c.char}_${c.id}.png`, `images/portraits/${c.id}.png`);
}
console.log(`Images: ${fetched} downloaded, ${failed} failed`);
