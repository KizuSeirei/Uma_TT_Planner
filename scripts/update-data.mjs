// Downloads GameTora's character-cards file and saves a trimmed copy to data/characters.json
// Run with Node 18+:  node scripts/update-data.mjs
import { writeFile, mkdir } from 'node:fs/promises';

const BASE = 'https://gametora.com';
// Put your repository address here so GameTora can see who is fetching.
const HEADERS = { 'User-Agent': 'uma-team-trials-planner (https://github.com/KizuSeirei/Uma_TT_Planner)' };
const PATTERN = /\/data\/umamusume\/character-cards\.[0-9a-f]+\.json/;

async function get(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return res;
}

// The file name contains a hash that changes with the data, so look up the current one.
async function findDataUrl() {
  const html = await (await get(`${BASE}/umamusume/characters`)).text();
  let m = html.match(PATTERN);
  if (m) return BASE + m[0];
  for (const [src] of html.matchAll(/\/_next\/static\/[^"']+\.js/g)) {
    m = (await (await get(BASE + src)).text()).match(PATTERN);
    if (m) return BASE + m[0];
  }
  throw new Error('Could not find the character-cards file address.');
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
