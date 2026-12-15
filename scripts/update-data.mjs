// Downloads GameTora's character-cards and skills files and saves a trimmed copy to data/characters.json.
// Also copies the images the page needs into images/, fetching only ones not already there.
// Run with Node 18+:  node scripts/update-data.mjs
import { writeFile, readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const BASE = 'https://gametora.com';
// Put your repository address here so GameTora can see who is fetching.
const HEADERS = { 'User-Agent': 'uma-team-trials-planner (https://github.com/KizuSeirei/Uma_TT_Planner)' };

async function get(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return res;
}

// GameTora lists the current hash of every data file in a small manifest; a file's address is
// /data/umamusume/<name>.<hash>.json. When neither hash has changed since the last run, the
// data downloads are skipped entirely.
const manifest = await (await get(`${BASE}/data/manifests/umamusume.json`)).json();
const source = { cards: manifest['character-cards'], skills: manifest['skills'] };
if (!source.cards || !source.skills) throw new Error('The manifest has no entry for "character-cards" or "skills".');

const OUT = 'data/characters.json';
const old = existsSync(OUT) ? JSON.parse(await readFile(OUT, 'utf8')) : null;
let cards;
if (old && old.source && old.source.cards === source.cards && old.source.skills === source.skills) {
  cards = old.cards;
  console.log('GameTora data unchanged, nothing to download');
} else {
  const load = async (name) => {
    const url = `${BASE}/data/umamusume/${name}.${source[name === 'skills' ? 'skills' : 'cards']}.json`;
    console.log('Using', url);
    return (await get(url)).json();
  };
  const raw = await load('character-cards');
  const rawSkills = new Map((await load('skills')).map((k) => [k.id, k]));

  // A card's 2 gold skills are the rare (rarity 2) ones in its awakening list.
  // Global has its own list for a few cards; otherwise it's the first 4 of the Japanese list.
  const goldOf = (c) => (c.skills_awakening_en || (c.skills_awakening || []).slice(0, 4))
    .filter((id) => rawSkills.get(id)?.rarity === 2);
  // Each gold skill can evolve (in training) into a pink "evolved" skill (rarity 6). The gold skill's
  // "evo" list says which one, per card; evolved skills not out on Global are marked unreleased "en".
  const evoOf = (c, goldId) => ((rawSkills.get(goldId)?.evo || []).find((e) => e.card_id === c.card_id)?.evos || [])
    .find((id) => rawSkills.has(id) && !(rawSkills.get(id).unreleased || []).includes('en')) ?? null;

  // Keep every card that has a Global release date (the page hides ones not out yet).
  cards = raw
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
      gold: goldOf(c),
      evo: goldOf(c).map((id) => evoOf(c, id)), // evolved version of each gold skill, same order
      innate: c.skills_innate,
    }))
    .sort((a, b) => a.id - b.id); // by game ID, so each character's outfits sit together

  // For each skill the page shows: its Global name, kind (unique, gold or evo), and where it can activate.
  // "req" is null when running style, distance and track don't matter. Otherwise it is a list of
  // alternatives (any one is enough), each with s = running style (1 Front, 2 Pace, 3 Late, 4 End),
  // d = distance (1 Sprint, 2 Mile, 3 Medium, 4 Long), t = track (1 Turf, 2 Dirt); a key ending in
  // "!" means "anything but". Other conditions (course, weather, position...) are ignored.
  const KEYS = { running_style: 's', distance_type: 'd', ground_type: 't' };
  function requirements(k) {
    const alts = [];
    for (const g of k.condition_groups || []) {
      for (const part of String(g.condition || '').split('@')) {
        const alt = {};
        for (const [, key, op, v] of part.matchAll(/(running_style|distance_type|ground_type)(==|!=)(\d+)/g)) {
          alt[KEYS[key] + (op === '!=' ? '!' : '')] = +v;
        }
        if (!Object.keys(alt).length) return null; // one way to activate has no such limits
        alts.push(alt);
      }
    }
    if (!alts.length) return null;
    // Drop repeats (some skills list the same condition in two groups, e.g. Dirt twice).
    const unique = [...new Map(alts.map((a) => [JSON.stringify(Object.entries(a).sort()), a])).values()];
    // If it works for every style, distance and track combination, it has no real limit.
    const works = (v) => unique.some((a) => Object.entries(a).every(([k, n]) => (k.endsWith('!') ? v[k[0]] !== n : v[k] === n)));
    let everywhere = true;
    for (let st = 1; st <= 4; st++) for (let d = 1; d <= 4; d++) for (let t = 1; t <= 2; t++) if (!works({ s: st, d, t })) everywhere = false;
    return everywhere ? null : unique;
  }
  const skills = {};
  for (const c of cards) {
    for (const id of [...c.unique, ...c.gold, ...c.evo.filter(Boolean)]) {
      const k = rawSkills.get(id);
      if (!k || skills[id]) continue;
      skills[id] = { name: k.name_en || k.enname, kind: k.rarity === 2 ? 'gold' : k.rarity === 6 ? 'evo' : 'unique', req: requirements(k) };
    }
  }

  await mkdir('data', { recursive: true });
  await writeFile(OUT, JSON.stringify({ source, cards, skills }, null, 1) + '\n');
  console.log(`Saved ${cards.length} cards and ${Object.keys(skills).length} skills`);
}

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
