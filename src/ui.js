// Everything that is a web page rather than 3D: menu, score, prompts and panels.
import { CONFIG as C } from './config.js';
import { LOOKS } from './looks.js';
import { STATS } from './sim/stats.js';
import { sfx, initAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const KEY = 'sandy-spike-settings';

const MATES = Math.max(...Object.keys(C.court.size)) - 1;

// The teammates picked for this team size; places left open are not in it.
export const chosen = (s) => s.mates.slice(0, s.teamSize - 1).filter((i) => i >= 0);

export function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* private mode or bad data */ }
  const out = { ...C.defaults };
  for (const k in out) if (typeof s[k] === typeof out[k]) out[k] = s[k];
  if (!C.court.size[out.teamSize]) out.teamSize = C.defaults.teamSize;
  if (!C.skill[out.difficulty]) out.difficulty = C.defaults.difficulty;
  if (!LOOKS[out.look]) out.look = 0;
  if (![7, 11, 15, 21].includes(out.points)) out.points = C.defaults.points;
  if (!['high', 'low'].includes(out.quality)) out.quality = C.defaults.quality;
  // teammates: real people, nobody twice, and not yourself
  const list = Array.isArray(s.mates) ? s.mates : [];
  out.mates = Array.from({ length: MATES }, (_, j) => (Number.isInteger(list[j]) && LOOKS[list[j]] && list[j] !== out.look && list.indexOf(list[j]) === j ? list[j] : -1));
  out.sensitivity = Math.max(0.3, Math.min(2.5, out.sensitivity));
  return out;
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* fine */ } }

const REASON = {
  ace: ['Ace!', 'Aced'], kill: ['Point!', 'They score'], block: ['Block!', 'Blocked'],
  out: ['Out! Your point', 'Out'], net: ['Net! Your point', 'In the net'], drop: ['Your point', 'Dropped it'], point: ['Your point', 'They score'],
};

// A player's card: picture, name and four stats out of ten.
const card = (i) => {
  const l = LOOKS[i];
  return `<div class="pic"><img data-pic="${i}" alt="" hidden></div><strong>${l.name}</strong><dl>${STATS.map((k, j) => `<div class="${k}"><dt>${k[0].toUpperCase() + k.slice(1)}</dt><dd><i style="width:${l.stats[j] * 10}%"></i></dd><b>${l.stats[j]}</b></div>`).join('')}</dl>`;
};

export class UI {
  constructor(settings, on) {
    this.s = settings; this.on = on; this.last = {}; this.slot = null;
    for (const seg of document.querySelectorAll('.seg')) {
      const key = seg.dataset.key;
      seg.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        const raw = b.dataset.v, type = typeof C.defaults[key];
        this.s[key] = type === 'number' ? Number(raw) : type === 'boolean' ? raw === 'true' : raw;
        initAudio(); sfx.click(); this.sync(); on.setting(key);
      });
    }
    this.pics = [];
    $('cards').innerHTML = LOOKS.map((_, i) => `<button class="pcard" data-i="${i}">${card(i)}</button>`).join('');
    $('cards').onclick = (e) => {
      const b = e.target.closest('.pcard'); if (!b) return;
      const i = Number(b.dataset.i); initAudio(); sfx.click();
      if (this.slot === null) { this.be(i); $('pick').hidden = true; $('myCard').focus(); } else this.choose(i);
    };
    $('myCard').onclick = () => { initAudio(); sfx.click(); this.open(null); };
    $('mates').onclick = (e) => { const b = e.target.closest('button'); if (b) { initAudio(); sfx.click(); this.open(Number(b.dataset.slot)); } };
    $('squad').onclick = (e) => { const b = e.target.closest('button'); if (b) { initAudio(); sfx.click(); this.slot = Number(b.dataset.slot); this.sync(); this.focusSlot(); } };
    $('anyone').onclick = () => { initAudio(); sfx.click(); this.s.mates = this.s.mates.map(() => -1); this.slot = 0; this.sync(); on.setting('mates'); };
    $('pick').onclick = (e) => { if (e.target === $('pick') || e.target.closest('.close')) $('pick').hidden = true; };
    addEventListener('keydown', (e) => { if (e.code === 'Escape') $('pick').hidden = $('how').hidden = true; });
    const step = (d) => () => {                          // the arrows pass over people already on your team
      let i = this.s.look; do i = (i + d + LOOKS.length) % LOOKS.length; while (chosen(this.s).includes(i));
      initAudio(); sfx.click(); this.be(i);
    };
    $('prevLook').onclick = step(-1); $('nextLook').onclick = step(1);
    $('sens').oninput = (e) => { this.s.sensitivity = Number(e.target.value); on.setting('sensitivity'); };
    const click = (id, f) => { $(id).onclick = (e) => { e.currentTarget.blur(); initAudio(); sfx.click(); f(); }; };
    click('play', on.play); click('resume', on.resume); click('restart', on.play); click('quit', on.menu);
    click('again', on.play); click('toMenu', on.menu); click('pauseBtn', on.pause);
    click('howBtn', () => { $('how').hidden = false; });
    $('how').querySelector('.close').onclick = () => { $('how').hidden = true; };
    this.sync();
  }

  // Play as somebody. If they were on your team, you trade places.
  be(i) {
    const j = this.s.mates.indexOf(i);
    if (j >= 0) this.s.mates[j] = j < this.s.teamSize - 1 ? this.s.look : -1;
    this.s.look = i; this.sync(); this.on.setting('look');
  }

  // Put somebody in the marked place on your team, or take them out again if they are on it already.
  choose(i) {
    const m = this.s.mates, n = this.s.teamSize - 1, j = m.indexOf(i);
    if (i === this.s.look) return;
    if (j >= 0 && j < n) { m[j] = -1; this.slot = j; } else {
      if (j >= 0) m[j] = -1;
      m[this.slot] = i;
      const free = m.slice(0, n).indexOf(-1); if (free >= 0) this.slot = free;
    }
    this.sync(); this.on.setting('mates');
  }

  // Everybody's cards: to choose who you are (slot is null), or a teammate for one of the places.
  open(slot) {
    this.slot = slot; this.sync(); $('pick').hidden = false;
    const i = slot === null ? this.s.look : Math.max(0, this.s.mates[slot]), c = $('cards').children[i];
    c.focus({ preventScroll: true }); $('cards').scrollTop = c.offsetTop - $('cards').offsetTop - 8;
  }
  focusSlot() { $('squad').children[this.slot]?.focus(); }

  // The places on your team, in the menu and above the cards.
  team() {
    const n = this.s.teamSize - 1, now = this.s.mates.slice(0, n), on = this.slot !== null;
    if (on && this.slot >= n) this.slot = 0;
    const key = [n, now, this.s.look, this.slot].join();
    if (this.last.team === key) return;
    this.last.team = key;
    const face = (i) => (i < 0 ? '<span class="any">?</span>' : `<img data-pic="${i}" alt="" ${this.pics[i] ? `src="${this.pics[i]}"` : 'hidden'}>`), who = (i) => (i < 0 ? 'Anyone' : LOOKS[i].name);
    $('mates').innerHTML = now.map((i, j) => `<button data-slot="${j}" title="${who(i)}" aria-label="Teammate ${j + 1}: ${who(i)}">${face(i)}</button>`).join('');
    $('squad').innerHTML = now.map((i, j) => `<button data-slot="${j}" class="${j === this.slot ? 'on' : ''}" aria-pressed="${j === this.slot}" aria-label="Teammate ${j + 1}: ${who(i)}"><span class="face">${face(i)}</span>${who(i)}</button>`).join('');
    $('squadRow').hidden = !on;
    $('pickTitle').textContent = !on ? 'Choose your player' : n > 1 ? 'Choose your teammates' : 'Choose your teammate';
    $('pickDone').textContent = on ? 'Done' : 'Back';
    [...$('cards').children].forEach((b, i) => {
      const me = i === this.s.look, mate = now.includes(i), mark = on ? mate : me;
      b.classList.toggle('on', mark); b.setAttribute('aria-pressed', mark); b.disabled = on && me;
      if (me || mate) b.dataset.tag = me ? 'You' : 'On your team'; else delete b.dataset.tag;
    });
  }

  sync() {
    for (const seg of document.querySelectorAll('.seg')) for (const b of seg.children) {
      const on = b.dataset.v === String(this.s[seg.dataset.key]);
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    }
    if (this.last.look !== this.s.look) {
      this.last.look = this.s.look; $('myCard').innerHTML = card(this.s.look);
      if (this.pics[this.s.look]) this.picture(this.s.look, this.pics[this.s.look]);
    }
    this.team();
    $('sens').value = this.s.sensitivity;
    saveSettings(this.s);
  }

  // A picture for a card is ready.
  picture(i, url) {
    this.pics[i] = url;
    for (const img of document.querySelectorAll(`img[data-pic="${i}"]`)) { img.src = url; img.hidden = false; }
  }

  // which: menu | play | pause | over
  show(which) {
    $('menu').hidden = which !== 'menu';
    $('hud').hidden = which === 'menu';
    $('pause').hidden = which !== 'pause';
    $('over').hidden = which !== 'over';
    $('how').hidden = $('pick').hidden = true;
    document.body.className = which === 'play' ? 'playing' : 'in-' + which;
    if (which === 'over') this.cue(null);
  }

  toggleKeys() { $('keys').hidden = !$('keys').hidden; }

  score(m) {
    const now = [m.teams[0].score, m.teams[1].score, m.serving, m.touches, m.lastTeam, m.phase].join();
    if (now === this.last.score) return;
    this.last.score = now;
    [0, 1].forEach((i) => {
      $('s' + i).textContent = m.teams[i].score;
      $('s' + i).parentElement.classList.toggle('serving', m.serving === i);
      const n = m.lastTeam === i && m.phase === 'rally' ? m.touches : 0;
      [...$('p' + i).children].forEach((u, k) => u.classList.toggle('on', k < n));
    });
    const [a, b] = m.teams.map((t) => t.score), top = Math.max(a, b);
    $('target').textContent = m.phase !== 'over' && top >= m.points - 1 && a !== b ? (a > b ? 'Match point' : 'Their match point')
      : top >= m.points - 1 ? 'Win by 2' : 'First to ' + m.points;
  }

  pop(text, cls = '') {
    const p = $('pop'); p.textContent = text; p.className = ''; void p.offsetWidth; p.className = 'go ' + cls;
  }
  point(e, mine) { const r = REASON[e.reason] || REASON.point; this.pop(mine ? r[0] : r[1], (mine ? 'good' : 'bad') + ' long'); }

  cue(c) {
    let t = '', cls = '';
    if (c) switch (c.kind) {
      case 'serve': t = c.charging ? 'Let go in the green!' : 'Your serve: hold left click'; break;
      case 'five': t = 'Click for a high five!'; break;
      case 'yours': t = c.touch === 1 ? 'Yours!' : c.touch === 2 ? 'Set it up!' : 'Send it over!'; break;
      case 'hit': t = 'Hit!'; cls = 'now'; break;
      case 'attack': t = 'Your spike! Get to the ring'; break;
      case 'jump': t = 'Jump!'; cls = 'now'; break;
      case 'swing': t = 'Spike!'; cls = 'now'; break;
      case 'leave': t = 'Going out, leave it!'; cls = 'no'; break;
      case 'block': t = 'Get ready to block'; break;
      case 'blockNow': t = 'Jump to block!'; cls = 'now'; break;
    }
    if (this.last.cue !== t) { this.last.cue = t; $('cue').textContent = t; $('cue').className = cls; }
  }

  meter(on, v) { $('meter').classList.toggle('on', on); if (on) $('meter').querySelector('.fill').style.transform = `scaleX(${v})`; }

  ballArrow(a) {
    const el = $('ballArrow'); el.style.display = a ? 'block' : 'none';
    if (a) { el.style.left = a.x + 'px'; el.style.top = a.y + 'px'; el.style.transform = `rotate(${a.r}rad)`; }
  }

  over(m) {
    const [a, b] = m.teams.map((t) => t.score), won = m.winner === 0;
    $('overTitle').textContent = won ? 'You win!' : 'So close! Rivals win';
    if (!won && b - a > 4) $('overTitle').textContent = 'Rivals win this one';
    $('overScore').textContent = `${a} – ${b}`;
    const st = m.human ? m.human.stats : {};
    $('overStats').innerHTML = [['Kills', st.kills], ['Aces', st.aces], ['Blocks', st.blocks], ['Digs', st.digs]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v || 0}</dd></div>`).join('');
    this.show('over');
  }
}
