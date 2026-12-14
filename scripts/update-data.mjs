// Downloads GameTora's character-cards file and saves a trimmed copy to data/characters.json
// Run with Node 18+:  node scripts/update-data.mjs
import { writeFile, mkdir } from 'node:fs/promises';

const BASE = 'https://gametora.com';
// Put your repository address here so GameTora can see who is fetching.
const HEADERS = { 'User-Agent': 'uma-team-trials-planner (https://github.com/KizuSeirei/Uma_TT_Planner)' };
const PATTERN = /\/data\/umamusume\/character-cards\.[0-9a-f]+\.json/;
const MAX_SCRIPTS = 40; // never fetch more script files than this
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

  const seen = [['page HTML', html]];
  const srcs = [...new Set([...html.matchAll(/\/_next\/static\/[^"']+\.js/g)].map((x) => x[0]))].slice(0, MAX_SCRIPTS);
  for (const src of srcs) {
    await sleep(500); // be gentle with the server
    const js = await (await get(BASE + src)).text();
    seen.push([src, js]);
    m = js.match(PATTERN);
    if (m) return BASE + m[0];
  }

  // Not found: print clues showing how the site refers to the file.
  console.log(`Checked the page and ${srcs.length} script files without a full match.`);
  let shown = 0;
  for (const [where, text] of seen) {
    for (const hit of text.matchAll(/.{0,100}character-cards.{0,150}/g)) {
      if (shown++ < 10) console.log(`[${where}] ${hit[0]}`);
    }
  }
  console.log('Mentions of character-cards found:', shown);
  console.log('JSON-like paths in the page:', [...new Set(html.match(/\/[\w\/.-]*\.json/g) || [])].slice(0, 30));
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
