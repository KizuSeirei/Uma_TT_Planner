// Uma TT Planner - the page's script. Sections: basics, saving (link and browser), team changes,
// skills and warnings, drawing, buttons and lists, light/dark, tooltips, start.

// ---- Basics ----
// Aptitude order in the data: turf, dirt, sprint, mile, medium, long, front, pace, late, end
const GR = 'GFEDCBAS', PER = 3; // grades low to high; 3 slots per team
const CATS = [['Sprint', 2, 0], ['Mile', 3, 0], ['Medium', 4, 0], ['Long', 5, 0], ['Dirt', 3, 1]]; // team, distance index, track index (Dirt races are Mile)
const TRACK = [['Turf', 0], ['Dirt', 1]], DIST = [['Sprint', 2], ['Mile', 3], ['Medium', 4], ['Long', 5]];
const POS = [['Front', 6], ['Pace', 7], ['Late', 8], ['End', 9]];
const STYLES = ['Front Runner', 'Pace Chaser', 'Late Surger', 'End Closer'];
const today = new Date().toISOString().slice(0, 10);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
// The status line above the teams. Warnings (red) go away after a few seconds, or after the next click or tap anywhere.
// Cleared only after that click has been handled: clearing it first would move the page up under the pointer
// (e.g. away from the × you were clicking). A warning that same click shows is kept.
let sayTimer = 0, sayCount = 0;
function say(t, warn) {
  clearTimeout(sayTimer); sayCount++;
  $('msg').textContent = t; $('msg').className = warn ? 'warn' : '';
  if (warn && t) sayTimer = setTimeout(() => say(''), 4000);
}
document.addEventListener('click', () => {
  if ($('msg').className !== 'warn') return;
  const before = sayCount;
  setTimeout(() => { if (sayCount === before) say(''); }); // runs after the click: only if it didn't say something new
}, true);
const list = (names) => names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

let cards = [], byId = new Map(), skills = {};
let slots = Array(CATS.length * PER).fill(null); // each: { card, style }
let selected = null, query = '';
const filters = { track: null, dist: null, style: null }; // each: aptitude index or null
let minGrade = 'A'; // the list filters' threshold, picked in the dropdown above the list
const best = (c) => { const a = c.apt.slice(6); return a.indexOf(a.reduce((m, v) => (GR.indexOf(v) > GR.indexOf(m) ? v : m))); };
const good = (v) => GR.indexOf(v) >= 6; // A or better: what a slot needs

// ---- Saving: in the page address (for sharing) and in this browser ----
// The team is saved in the page address as "#" + a format letter + a short code.
// Each slot, in order, is packed into bits: an empty slot is "0"; a filled one is "1", then
// the character (card ID / 100, minus 1000), the outfit (card ID % 100, minus 1) and the
// running style (0 Front, 1 Pace, 2 Late, 3 End) in 2 bits. The bits are written 6 at a time
// with URL-safe letters, and trailing "A"s (all-zero, i.e. empty slots) are dropped.
// Formats, tightest first; a team uses the first one all its cards fit into:
//   u: character 9 bits (IDs 1000-1511), outfit 2 bits (1-4)   -> 14 bits per trainee
//   t: character 10 bits (IDs 1000-2023), outfit 5 bits (1-32)  -> 18 bits per trainee
// If even "t" is too small, the long form "cardId.style" per slot, joined by "_", is used.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const FORMATS = { u: [9, 2], t: [10, 5] }; // letter: [character bits, outfit bits]
const fitsFormat = (id, [cb, ob]) => {
  const ch = Math.floor(id / 100) - 1000, of = (id % 100) - 1;
  return ch >= 0 && ch < 2 ** cb && of >= 0 && of < 2 ** ob;
};
function encode() {
  const used = slots.filter(Boolean);
  if (!used.length) return '';
  const letter = Object.keys(FORMATS).find((f) => used.every((s) => fitsFormat(s.card.id, FORMATS[f])));
  if (!letter) return slots.map((s) => (s ? `${s.card.id}.${s.style}` : '-')).join('_');
  const [cb, ob] = FORMATS[letter], bin = (v, n) => v.toString(2).padStart(n, '0');
  let bits = slots.map((s) => (s ? '1' + bin(Math.floor(s.card.id / 100) - 1000, cb)
    + bin((s.card.id % 100) - 1, ob) + bin(s.style, 2) : '0')).join('');
  bits = bits.padEnd(Math.ceil(bits.length / 6) * 6, '0');
  let out = '';
  for (let i = 0; i < bits.length; i += 6) out += B64[parseInt(bits.slice(i, i + 6), 2)];
  return letter + out.replace(/A+$/, '');
}
function decode(letter, code) {
  const [cb, ob] = FORMATS[letter];
  const bits = [...code].map((ch) => Math.max(0, B64.indexOf(ch)).toString(2).padStart(6, '0')).join('');
  let p = 0;
  const read = (n) => { const v = parseInt(bits.slice(p, p + n).padEnd(n, '0'), 2); p += n; return v; };
  return slots.map(() => {
    if (!read(1)) return null;
    const id = (read(cb) + 1000) * 100 + read(ob) + 1, style = read(2), card = byId.get(id);
    return card ? { card, style } : null;
  });
}
function load() {
  const h = location.hash.slice(1);
  if (FORMATS[h[0]]) { slots = decode(h[0], h.slice(1)); return; }
  // Older links: 15 entries "cardId.style" or "-", joined by "_"
  const parts = h.split('_');
  slots = slots.map((_, i) => {
    const [id, style] = (parts[i] || '-').split('.');
    const card = byId.get(+id);
    return card ? { card, style: +style || 0 } : null;
  });
}
// This browser's storage ("localStorage"): the team, dismissed warnings and the light/dark choice.
// Nothing is sent anywhere. Wrapped in try, because some browsers block storage (e.g. private mode).
const store = {
  get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
  set(key, value) { try { value ? localStorage.setItem(key, value) : localStorage.removeItem(key); } catch (e) {} },
};
// Warnings dismissed with ×, kept by their exact text: if anything about the problem changes
// (trainee, style, grades, skills), the text changes and the warning shows again.
let dismissed = new Set(JSON.parse(store.get('dismissed') || '[]'));
let shownIssues = []; // the plain text of every current warning, dismissed or not
const saveDismissed = () => store.set('dismissed', dismissed.size ? JSON.stringify([...dismissed]) : '');

// ---- Changing the team ----
// After every change: update the address, redraw, and (unless just opening a link) save the team here.
// Opening someone's link doesn't replace your own saved team; changing their team does.
function commit(save = true) {
  const code = encode();
  history.replaceState(null, '', code ? '#' + code : location.pathname + location.search);
  if (save) store.set('team', code);
  render();
  // Forget dismissals for warnings that no longer exist
  if (save && [...dismissed].some((t) => !shownIssues.includes(t))) {
    dismissed = new Set([...dismissed].filter((t) => shownIssues.includes(t))); saveDismissed();
  }
}
function select(id) {
  selected = id;
  document.body.classList.toggle('placing', !!id);
  say(id ? `Placing ${byId.get(id).name}: tap an empty slot.` : '');
}
// A character can only be on the team once, whatever the outfit.
function place(i, card) {
  if (!card) return;
  if (slots.some((s, j) => s && j !== i && s.card.char === card.char)) { say(`${card.name} is already on your team.`, true); return; }
  const same = slots[i] && slots[i].card.id === card.id;
  slots[i] = { card, style: same ? slots[i].style : best(card) };
  select(null); commit();
}
function swap(a, b) { if (a === b) return; [slots[a], slots[b]] = [slots[b], slots[a]]; commit(); }

// ---- Skills and warnings ----
// Skills (see "req" in scripts/update-data.mjs): s = style 1-4, d = distance 1-4, t = track 1-2.
// A skill can activate if any one of its alternatives matches the slot's style, distance and track.
function skillWorks(req, style, dist, track) {
  if (!req) return true;
  const v = { s: style + 1, d: dist - 1, t: track + 1 }; // our indexes -> GameTora's numbers
  return req.some((alt) => Object.entries(alt).every(([k, n]) => (k.endsWith('!') ? v[k[0]] !== n : v[k] === n)));
}
const REQ_NAMES = { s: STYLES, d: DIST.map((p) => p[0]), t: TRACK.map((p) => p[0]) };
const needText = (req) => [...new Set(req.map((alt) => Object.entries(alt)
  .map(([k, n]) => (k.endsWith('!') ? 'not ' : '') + REQ_NAMES[k[0]][n - 1]).join(' + ')))].join(' or ');
// Ends a sentence after a skill name, without a second mark when the name already ends in ! ? or .
const stop = (t) => (/[!?.]$/.test(t) ? '' : '.');
// A card's unique skill, then its gold skills, each gold one with its evolved (pink) version.
// Cards that start at 1-2 stars list two unique skills: the one they start with, and the stronger one it becomes
// at 3 stars (higher ID, e.g. Gold Ship's Warning Shot! -> Anchors Aweigh!). Team Trials teams are normally uncapped,
// so the 3-star one is shown and the earlier one is named in its tooltip.
const uniqueSkill = (c) => {
  const ids = [...(c.unique || [])].sort((a, b) => a - b), top = skills[ids[ids.length - 1]];
  return top ? [{ ...top, early: ids.length > 1 ? skills[ids[0]] : null }] : [];
};
const cardSkills = (c) => [
  ...uniqueSkill(c),
  ...(c.gold || []).map((id, n) => skills[id] && { ...skills[id], evo: skills[(c.evo || [])[n]] || null }),
].filter(Boolean);
// ok: works as is. fix: only works once evolved. off: won't work here either way.
const skillState = (k, style, dist, track) => (skillWorks(k.req, style, dist, track) ? 'ok'
  : k.evo && skillWorks(k.evo.req, style, dist, track) ? 'fix' : 'off');
// What's wrong with a filled slot: used aptitudes below A, teammates with the same running style,
// and skills that won't activate (dead) or only once evolved (fix).
function problems(i, dist, track) {
  const s = slots[i];
  const weak = [[track, TRACK], [dist, DIST], [6 + s.style, POS]]
    .filter(([idx]) => !good(s.card.apt[idx]))
    .map(([idx, names]) => [idx === 6 + s.style ? STYLES[s.style] : names.find((p) => p[1] === idx)[0], s.card.apt[idx]]);
  const start = i - (i % PER);
  const mates = slots.slice(start, start + PER).filter((o, k) => o && start + k !== i && o.style === s.style);
  const sk = cardSkills(s.card);
  const dead = sk.filter((k) => skillState(k, s.style, dist, track) === 'off');
  const fix = sk.filter((k) => skillState(k, s.style, dist, track) === 'fix');
  return { weak, mates, dead, fix };
}
// The panel above the teams: one line per problem, grouped by team. Each line can be dismissed.
function renderIssues() {
  const lines = [];
  CATS.forEach(([team, dist, track], g) => {
    const idx = [...Array(PER)].map((_, k) => g * PER + k).filter((i) => slots[i]);
    idx.forEach((i) => {
      const { weak, dead, fix } = problems(i, dist, track), c = slots[i].card;
      if (weak.length) lines.push(`<b>${team}:</b> ${esc(c.name)} has ${list(weak.map(([l, gr]) => `${gr} in ${l}`))}. Raising ${weak.length > 1 ? 'these aptitudes' : 'this aptitude'} is recommended.`);
      if (dead.length) lines.push(`<b>${team}:</b> ${esc(c.name)}'s ${list(dead.map((k) => `${esc(k.name)} (needs ${esc(needText(k.req))})`))} won't activate here.`);
      fix.forEach((k) => lines.push(`<b>${team}:</b> ${esc(c.name)}'s ${esc(k.name)} (needs ${esc(needText(k.req))}) only activates here once evolved into <i>${esc(k.evo.name)}</i>${stop(k.evo.name)}`));
    });
    STYLES.forEach((style, k) => {
      const same = idx.filter((i) => slots[i].style === k);
      if (same.length > 1) lines.push(`<b>${team}:</b> ${list(same.map((i) => esc(slots[i].card.name)))} are ${same.length === 2 ? 'both' : 'all'} ${style}s. Different running styles would give a higher score.`);
    });
  });
  shownIssues = lines.map((l) => l.replace(/<[^>]*>/g, '')); // plain text = the key for dismissing
  const keep = lines.map((l, n) => [l, shownIssues[n]]).filter(([, t]) => !dismissed.has(t)), hiddenCount = lines.length - keep.length;
  $('issues').hidden = !keep.length;
  $('help').hidden = keep.length > 0; // warnings take the explanation's place
  $('issues').innerHTML = keep.length ? `<h2>Check your team</h2><ul>${keep.map(([l, t]) =>
    `<li>${l}<button class="dismiss" type="button" data-t="${esc(t)}" aria-label="Dismiss this warning">&times;</button></li>`).join('')}</ul>` : '';
  $('unhide').hidden = !hiddenCount;
  $('unhide').textContent = `Show ${hiddenCount} dismissed warning${hiddenCount > 1 ? 's' : ''}`;
}

// ---- Drawing cards, slots and the list ----
// Images are copied into images/ by scripts/update-data.mjs.
const img = (c) => `<img class="pic" src="images/portraits/${c.id}.png" alt="" width="52" height="52" loading="lazy" onerror="this.style.visibility='hidden'">`;
const stars = (c) => `<span class="stars" role="img" aria-label="${c.rarity} star${c.rarity > 1 ? 's' : ''}">${'★'.repeat(c.rarity || 0)}</span>`;
const grade = (v) => `<img src="images/grades/${v}.png" alt="${v}" width="17" height="17">`;
const charLink = (c) => `<a href="https://gametora.com/umamusume/characters/${encodeURIComponent(c.slug)}" target="_blank" rel="noopener">${esc(c.name)}</a>`;
// A skill's name in a tooltip, linked to GameTora's condition viewer (GameTora has no page per skill).
const skillName = (k, cls = '') => `<a class="${cls}" href="https://gametora.com/umamusume/skill-condition-viewer?skill=${encodeURIComponent(k.id)}" target="_blank" rel="noopener">${esc(k.name)}</a>`;

// Three rows: track, distance, position. With ctx (a slot) the cells it uses are outlined and positions are clickable.
function aptGrid(c, ctx) {
  const mk = ([label, idx], k) => {
    const v = c.apt[idx], isPos = ctx && k !== undefined;
    const use = ctx && (idx === ctx.track || idx === ctx.dist || (isPos && k === ctx.style));
    const bad = !good(v) || (isPos && ctx.dup); // below A, or running style shared with a teammate
    const cls = 'ap' + (use ? ' use' + (bad ? ' low' : '') : '');
    const inner = `<span>${label}</span>${grade(v)}`;
    return isPos
      ? `<button type="button" class="${cls} pos" data-k="${k}" aria-label="${STYLES[k]}, ${v}" aria-pressed="${k === ctx.style}">${inner}</button>`
      : `<span class="${cls}">${inner}</span>`;
  };
  return `<span class="apt"><span class="ar">${TRACK.map((p) => mk(p)).join('')}</span><span class="ar">${DIST.map((p) => mk(p)).join('')}</span><span class="ar">${POS.map((p, k) => mk(p, k)).join('')}</span></span>`;
}
// The unique skill and the 2 gold skills of a slot, with what they need in the tooltip.
function skillRow(c, { style, dist, track }) {
  return `<div class="sk">${cardSkills(c).map((k) => {
    const st = skillState(k, style, dist, track), kind = k.kind === 'gold' ? 'Gold skill' : 'Unique skill';
    const nm = skillName(k), ev = k.evo && skillName(k.evo, 'evo'), need = k.req ? esc(needText(k.req)) : '';
    let tip = `${nm} (${kind})`;
    if (st === 'fix') tip = `${ev} (evolved from ${nm}) - works here once evolved. As is, ${nm} needs ${need}.`;
    else if (st === 'off') tip += ` - won't activate here, needs ${need}.` + (ev ? ` Evolves into ${ev}${stop(k.evo.name)}` : ''); // unique skills don't evolve
    else if (ev) tip += `. Evolves into ${ev}${stop(k.evo.name)}`;
    if (k.early) tip += `${st === 'ok' ? '.' : ''} At 1-2 stars it's ${skillName(k.early)}${stop(k.early.name)}`;
    const shown = st === 'fix' ? k.evo.name : k.name; // suggest the evolved skill by its own name
    return `<span class="skill ${k.kind}${st === 'ok' ? '' : ' ' + st}" data-tip="${esc(tip)}">${esc(shown)}</span>`;
  }).join('')}</div>`;
}
function slotEl(i, [, dist, track]) {
  const s = slots[i], div = document.createElement('div');
  const pr = s ? problems(i, dist, track) : null;
  const bad = pr && (pr.weak.length > 0 || pr.mates.length > 0); // red border: aptitude below A or a shared style (not skills)
  div.className = 'slot ' + (s ? 'filled' : 'empty') + (bad ? ' bad' : '');
  if (!s) {
    div.innerHTML = '<button class="drop" type="button"><b>+</b>Add trainee</button>';
  } else {
    const c = s.card;
    div.draggable = true;
    div.innerHTML = `<div class="head">${img(c)}<div class="info" data-tip="${esc(charLink(c) + ' ' + esc(c.title))}" data-tip-cut>${stars(c)}<div class="name">${charLink(c)}</div><div class="title">${esc(c.title)}</div></div>
      <button class="x" type="button" aria-label="Remove ${esc(c.name)}">&times;</button></div>${aptGrid(c, { track, dist, style: s.style, dup: pr.mates.length > 0 })}${skillRow(c, { track, dist, style: s.style })}`;
    div.querySelector('.x').onclick = (e) => { e.stopPropagation(); slots[i] = null; commit(); };
    div.querySelectorAll('.pos').forEach((b) => { b.onclick = () => { slots[i].style = +b.dataset.k; commit(); }; });
  }
  div.addEventListener('click', (e) => {
    if (e.target.closest('.pos,.x')) return;
    if (selected) place(i, byId.get(selected)); else if (!s) say('Pick a trainee from the list first, then tap a slot.', true);
  });
  div.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', 's' + i));
  div.addEventListener('dragover', (e) => { e.preventDefault(); div.classList.add('over'); });
  div.addEventListener('dragleave', () => div.classList.remove('over'));
  div.addEventListener('drop', (e) => {
    e.preventDefault(); div.classList.remove('over');
    const d = e.dataTransfer.getData('text/plain');
    if (d[0] === 'c') place(i, byId.get(+d.slice(1))); else if (d[0] === 's') swap(+d.slice(1), i);
  });
  return div;
}
function renderTeams() {
  const el = $('teams'); el.innerHTML = '';
  CATS.forEach((cat, g) => {
    const sec = document.createElement('section');
    sec.className = 'team';
    sec.innerHTML = `<h2>${cat[0]}</h2><div class="slots"></div>`;
    for (let k = 0; k < PER; k++) sec.lastChild.appendChild(slotEl(g * PER + k, cat));
    el.appendChild(sec);
  });
}
function renderList() {
  const used = new Set(slots.filter(Boolean).map((s) => s.card.char)), q = query.toLowerCase();
  // Characters already on the team stay in the list, greyed out (a character can only be on the team once)
  const items = cards.filter((c) => (!q || `${c.name} ${c.title}`.toLowerCase().includes(q))
    && Object.values(filters).every((idx) => idx === null || GR.indexOf(c.apt[idx]) >= GR.indexOf(minGrade)));
  $('count').textContent = items.length;
  $('list').innerHTML = items.map((c) => {
    const taken = used.has(c.char);
    return `<button type="button" class="card${taken ? ' used' : selected === c.id ? ' sel' : ''}" draggable="${!taken}" data-id="${c.id}"${taken ? ' aria-disabled="true"' : ''}>${img(c)}
    <span class="cinfo">${stars(c)}<span class="name">${esc(c.name)}</span><span class="title">${esc(c.title)}</span>${aptGrid(c)}</span></button>`;
  }).join('')
    || '<p class="empty-list">No trainees match.</p>';
}
function render() { hideTip(); renderIssues(); renderTeams(); renderList(); }

// ---- Buttons, search and filters ----
$('list').addEventListener('click', (e) => {
  const b = e.target.closest('.card'); if (!b) return;
  if (b.classList.contains('used')) { say(`${byId.get(+b.dataset.id).name} is already on your team.`, true); return; }
  select(selected === +b.dataset.id ? null : +b.dataset.id); renderList();
});
$('list').addEventListener('dragstart', (e) => {
  const b = e.target.closest('.card'); if (b) e.dataTransfer.setData('text/plain', 'c' + b.dataset.id);
});
$('q').addEventListener('input', (e) => { query = e.target.value; renderList(); });
// Filter buttons: one choice per row; tap again to clear it. Rows combine.
const ROWS = [['f-track', TRACK, 'track'], ['f-dist', DIST, 'dist'], ['f-style', POS, 'style']];
function renderChips() {
  ROWS.forEach(([id, names, key]) => {
    $(id).innerHTML = names.map(([label, idx]) => `<button type="button" class="chip" data-i="${idx}" aria-pressed="${idx === filters[key]}">${label}</button>`).join('');
  });
}
ROWS.forEach(([id, , key]) => $(id).addEventListener('click', (e) => {
  const b = e.target.closest('.chip'); if (!b) return;
  filters[key] = filters[key] === +b.dataset.i ? null : +b.dataset.i; renderChips(); renderList();
}));
renderChips();
$('min').innerHTML = [...GR.slice(0, 7)].reverse() // A down to G: base aptitudes never go above A
  .map((g) => `<option${g === minGrade ? ' selected' : ''}>${g}</option>`).join('');
$('min').addEventListener('change', (e) => { minGrade = e.target.value; renderList(); });
$('issues').addEventListener('click', (e) => {
  const b = e.target.closest('.dismiss'); if (!b) return;
  dismissed.add(b.dataset.t); saveDismissed(); renderIssues();
});
$('unhide').addEventListener('click', () => { dismissed.clear(); saveDismissed(); renderIssues(); });
$('clear').addEventListener('click', () => { slots = slots.map(() => null); select(null); commit(); });
window.addEventListener('hashchange', () => { load(); render(); });

// ---- Light/dark button in the footer ----
// Once clicked, the choice is remembered; until then the system setting is followed (see the script in index.html).
const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z"/></svg>';
function showTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  $('theme').innerHTML = dark ? SUN : MOON;
  $('theme').setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
}
$('theme').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  store.set('theme', next);
  showTheme();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  if (!store.get('theme')) { document.documentElement.dataset.theme = e.matches ? 'dark' : 'light'; showTheme(); }
});
showTheme();

// ---- Tooltips: any element with data-tip (HTML we build ourselves) ----
// data-tip-cut = only when its name or outfit is cut off with "…".
const tipEl = document.createElement('div');
tipEl.id = 'tip'; tipEl.setAttribute('role', 'tooltip'); document.body.appendChild(tipEl);
let tipFor = null, tipTimer = 0;
function hideTip() { clearTimeout(tipTimer); tipFor = null; tipEl.classList.remove('on'); }
function showTip(el) {
  clearTimeout(tipTimer);
  if (el.hasAttribute('data-tip-cut') && ![...el.querySelectorAll('.name,.title')].some((c) => c.scrollWidth > c.clientWidth)) { hideTip(); return; }
  tipFor = el; tipEl.innerHTML = el.dataset.tip; tipEl.classList.add('on');
  tipEl.style.left = tipEl.style.top = '0px'; // measure it away from the screen edge, or it squeezes to fit there and lands in the wrong spot
  const r = el.getBoundingClientRect(), t = tipEl.getBoundingClientRect();
  const x = Math.max(6, Math.min(r.left + r.width / 2 - t.width / 2, innerWidth - t.width - 6));
  // Right against the element (1px overlap), so the mouse goes straight from it onto the tooltip.
  const y = r.top - t.height + 1 < 6 ? r.bottom - 1 : r.top - t.height + 1; // above, or below if no room
  tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
}
// Hover: opens once the mouse rests on an element for a moment (no flashing when sweeping across),
// switches at once while a tooltip is open, and closes as soon as the mouse is on neither the element nor the tooltip.
const tipTarget = (e) => {
  if (tipEl.contains(e.target)) { clearTimeout(tipTimer); return; } // on the tooltip itself: keep it (and let links work)
  const el = e.target.closest && e.target.closest('[data-tip]');
  if (!el || !el.isConnected) { hideTip(); return; } // (a click may have just redrawn the slot)
  if (el === tipFor) return;
  if (e.type !== 'mouseover' || tipFor) showTip(el); // clicks/taps, keyboard, or already open: at once
  else { clearTimeout(tipTimer); tipTimer = setTimeout(() => showTip(el), 150); }
};
document.addEventListener('mouseover', tipTarget);
document.addEventListener('focusin', tipTarget);
document.addEventListener('click', tipTarget); // phones: tap a chip to see its tooltip, tap elsewhere to close
document.addEventListener('scroll', hideTip, true);
document.documentElement.addEventListener('mouseleave', hideTip); // mouse left the window

// ---- Save the team as a picture ----
// Drawn from the page's own HTML and style.css, no outside code: the teams are copied into an SVG (inside a
// <foreignObject>), which the browser then draws onto a canvas. An SVG drawn as a picture can't load files,
// so the portraits and grade icons are put inside it as data.
const SHOT_W = 1560; // wide enough for the 5-column desktop layout, whatever the device
const asData = (url) => fetch(url).then((r) => r.blob()).then((b) => new Promise((ok, no) => {
  const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b);
}));
async function teamPicture() {
  const box = document.createElement('div');
  box.className = 'shot';
  box.innerHTML = `<div class="shot-head"><h1>Team Trials <span>Planner</span></h1><span>kizuseirei.github.io/Uma_TT_Planner</span></div>
    ${$('teams').outerHTML}<div class="shot-foot">Character data from GameTora · Umamusume: Pretty Derby is © Cygames, Inc.</div>`;
  box.querySelectorAll('.x').forEach((b) => b.remove());
  box.querySelector('#teams').style.gridTemplateColumns = 'repeat(5,minmax(0,1fr))';
  const imgs = [...box.querySelectorAll('img')], data = new Map();
  imgs.forEach((im) => { const u = im.getAttribute('src'); if (!data.has(u)) data.set(u, asData(u)); });
  for (const im of imgs) { im.src = await data.get(im.getAttribute('src')); im.removeAttribute('loading'); im.removeAttribute('onerror'); }
  // Measure it in the page (off screen) at the picture's width
  box.style.cssText = `position:absolute;left:${-2 * SHOT_W}px;top:0;width:${SHOT_W}px`;
  document.body.appendChild(box);
  const h = Math.ceil(box.getBoundingClientRect().height);
  box.remove(); box.style.cssText = '';
  const style = document.createElement('style');
  style.textContent = await fetch('style.css').then((r) => r.text());
  box.prepend(style);
  // In the SVG, its <svg> element is the ":root" the colours hang on, so the theme goes there.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SHOT_W}" height="${h}" data-theme="${document.documentElement.dataset.theme}">`
    + `<foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(box)}</foreignObject></svg>`;
  const pic = new Image();
  pic.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await pic.decode();
  const scale = 2, cv = document.createElement('canvas'); // twice the size, so it stays sharp when zoomed
  cv.width = SHOT_W * scale; cv.height = h * scale;
  const ctx = cv.getContext('2d'); ctx.scale(scale, scale); ctx.drawImage(pic, 0, 0);
  return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no()), 'image/png'));
}
// Phones: the share sheet (send it on, or save to photos). Computers, or if sharing isn't possible: a download.
$('snap').addEventListener('click', async () => {
  if (!slots.some(Boolean)) { say('Add some trainees first, then save the picture.', true); return; }
  $('snap').disabled = true;
  try {
    const blob = await teamPicture(), file = new File([blob], 'team-trials.png', { type: 'image/png' });
    let shared = false;
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); shared = true; } catch (e) { shared = e.name === 'AbortError'; } // closed by the user: fine
    }
    if (!shared) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
  } catch (e) { say("Sorry, this browser couldn't make the picture.", true); }
  $('snap').disabled = false;
});

// ---- Start: load the character data, then the team (from the link, or else the one saved here) ----
fetch('data/characters.json')
  .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
  .then((d) => {
    cards = d.cards.filter((c) => c.release <= today) // Global releases only
      .sort((a, b) => a.id - b.id); // by game ID: each character's outfits sit together
    byId = new Map(cards.map((c) => [c.id, c]));
    skills = Object.fromEntries(Object.entries(d.skills || {}).map(([id, k]) => [id, { ...k, id }]));
    if (!location.hash.slice(1) && store.get('team')) history.replaceState(null, '', '#' + store.get('team'));
    load(); commit(false); // also turns an old-style link into the short form
  })
  .catch(() => say('Character data is missing. Run the "Update character data" workflow on GitHub, then pull the new file.', true));
