// Partido en vivo: marcador estilo transmisión, cancha animada, jugada a jugada, cambios, tiempos muertos y tácticas

import type { Game, Player, Tactics } from '../sim/types';
import type { GEvent, Match } from '../sim/engine';
import { Court, type CourtTeam } from '../render/court';
import { TEAM } from '../data/teams';
import { shortName, fullName } from '../sim/players';
import { S, W, render, finishGame, modal, closeModal } from './app';
import { esc, badge, ovr, textOn } from './h';

export interface LiveState {
  g: Game; m: Match; side: number; court: Court | null;
  speed: number; paused: boolean; timer: number; seen: number;
  feed: GEvent[]; tab: 'pbp' | 'box' | 'stats'; sel: number | null; finished: boolean; last: GEvent | null; shownIdx: number;
  colors: [string, string];
  mount(): void;
}

function colorDist(a: string, b: string) {
  const p = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const x = p(a), y = p(b); return Math.sqrt(x.reduce((s, v, i) => s + (v - y[i]) ** 2, 0));
}

export function startLive(g: Game, side: number): LiveState {
  const w = W();
  const m = w.newMatch(g, true);
  // táctica propia del partido (los cambios en vivo no tocan la configuración del equipo)
  for (const sd of m.s) sd.inp.tactics = { ...sd.inp.tactics };
  const h = TEAM[g.h], a = TEAM[g.a];
  // si los colores chocan, la visita juega de blanco (como en la NBA)
  const awayColor = colorDist(h.c1, a.c1) < 120 ? '#f4f6fa' : a.c1;
  const L: LiveState = {
    g, m, side, court: null, speed: 1, paused: false, timer: 0, seen: 0, feed: [], tab: 'pbp', sel: null, finished: false, last: null, shownIdx: -1,
    colors: [h.c1, awayColor],
    mount() {
      const cv = document.getElementById('court') as HTMLCanvasElement | null; if (!cv) return;
      const nums = (t: number) => Object.fromEntries(m.s[t].inp.players.map(p => [p.id, p.num || p.ln.slice(0, 1)]));
      const home: CourtTeam = { c1: L.colors[0], c2: h.c2, abbr: h.abbr, nums: nums(0), logo: `logos/${L.g.h}.png` };
      const away: CourtTeam = { c1: L.colors[1], c2: L.colors[1] === a.c1 ? a.c2 : a.c1, abbr: a.abbr, nums: nums(1) };
      L.court?.destroy();
      L.court = new Court(cv, home, away);
      L.court.setLineups(m.lineups());
      if (L.last) L.court.play(L.last, 0.01);
      if (!L.finished) schedule(L, 400);
      window.scrollTo(0, 0);
    },
  };
  return L;
}

const DUR: Record<string, number> = { shot: 1.5, ft: 0.75, reb: 0.7, to: 1.0, foul: 0.8, sub: 0.3, timeout: 1.4, period: 1.6, tip: 1.3, end: 1.5, inj: 1.4 };

function schedule(L: LiveState, ms: number) { clearTimeout(L.timer); L.timer = window.setTimeout(() => tick(L), ms); }

function tick(L: LiveState) {
  if (S.live !== L || L.finished) return;
  if (L.paused) return;
  const m = L.m;
  if (L.seen >= m.events.length) {
    if (m.done) { finish(L); return; }
    m.step();
    if (L.seen >= m.events.length) { schedule(L, 0); return; }
  }
  const e = m.events[L.seen++];
  const np = L.court?.isNewPoss(e) ?? false;
  const base = e.kind === 'shot' ? (np ? 2.8 : 1.7) : e.kind === 'to' && np ? 1.7 : (DUR[e.kind] ?? 0.8);
  const dur = base / L.speed;
  const anim = dur * 0.88;
  L.court?.play(e, anim);
  if (e.kind === 'end') { show(L, e); finish(L); return; }
  // el marcador, el texto y el jugada a jugada cambian cuando la pelota llega (no antes del tiro)
  const land = e.kind === 'shot' || e.kind === 'ft' ? anim * 1000 : e.kind === 'reb' ? anim * 550 : 0;
  if (land > 30) window.setTimeout(() => { if (S.live === L) show(L, e); }, land); else show(L, e);
  // pausa automática en los finales de cuarto si el usuario lo prefiere
  schedule(L, dur * 1000);
}

/** Muestra un evento en el marcador y el jugada a jugada (en orden) */
function show(L: LiveState, e: GEvent) {
  const idx = L.m.events.indexOf(e);
  if (idx <= L.shownIdx) return;
  L.shownIdx = idx;
  L.feed.unshift(e); if (L.feed.length > 160) L.feed.length = 160;
  L.last = e;
  update(L, e);
}
function fmtClock(s: number) { const m = Math.floor(s / 60), x = Math.floor(s % 60); return `${m}:${String(x).padStart(2, '0')}`; }
const qName = (q: number) => (q <= 4 ? `${q}.º C` : `OT${q - 4 > 1 ? q - 4 : ''}`);

function scoreboard(L: LiveState) {
  const m = L.m; const h = TEAM[L.g.h], a = TEAM[L.g.a];
  const sc = m.done && L.finished ? m.score : (L.last?.score ?? [0, 0]);
  const clk = L.last ? L.last.clock : 720, qq = L.last ? L.last.q : 1;
  const fouls = (i: number) => `${m.s[i].tf >= 5 ? '<b style="color:#fde047">BONUS</b> · ' : ''}Faltas ${m.s[i].tf} · TM ${m.s[i].tos}`;
  return `<div class="side-t a" style="--ac1:${L.colors[1]};color:${textOn(L.colors[1])}"><div style="text-align:right"><div class="tn">${esc(a.name)}</div><div class="fouls">${fouls(1)}</div></div>${badge(L.g.a, 48)}<div class="score">${sc[1]}</div></div>
    <div class="clock"><b>${L.finished ? 'FINAL' : fmtClock(clk)}</b><div class="small muted">${L.finished ? (m.ot ? `${m.ot > 1 ? m.ot : ''}OT` : '') : qName(qq)}</div></div>
    <div class="side-t h" style="--hc1:${L.colors[0]};color:${textOn(L.colors[0])}"><div class="score">${sc[0]}</div>${badge(L.g.h, 48)}<div><div class="tn">${esc(h.name)}</div><div class="fouls">${fouls(0)}</div></div></div>`;
}
function quarters(L: LiveState) {
  const m = L.m; const q = m.quarters;
  return `<table class="t quarters"><thead><tr><th></th>${q.map((_, i) => `<th>${i < 4 ? i + 1 : 'OT' + (i - 3 > 1 ? i - 3 : '')}</th>`).join('')}<th>T</th></tr></thead><tbody>
    <tr><td>${TEAM[L.g.a].abbr}</td>${q.map(x => `<td>${x[1]}</td>`).join('')}<td><b>${m.score[1]}</b></td></tr>
    <tr><td>${TEAM[L.g.h].abbr}</td>${q.map(x => `<td>${x[0]}</td>`).join('')}<td><b>${m.score[0]}</b></td></tr></tbody></table>`;
}
function feedHtml(L: LiveState) {
  const cols = [L.colors[0], L.colors[1]];
  return L.feed.filter(e => e.kind !== 'sub' || e.team === L.side).slice(0, 90).map(e => `<div class="ev ${e.big || (e.kind === 'shot' && e.made && e.shot === 'three') ? 'big' : ''}" style="--evc:${cols[e.team]}"><span class="tm">${qName(e.q)} ${fmtClock(e.clock)}</span><span>${esc(e.text)}</span><b class="cond">${e.score[1]}-${e.score[0]}</b></div>`).join('');
}
function spectatorHtml(L: LiveState) {
  const m = L.m;
  const team = (i: number) => {
    const sd = m.s[i];
    const ps = sd.inp.players.filter(p => sd.on.includes(p) || (m.box.get(p.id)?.min ?? 0) > 0).sort((a, b) => Number(sd.on.includes(b)) - Number(sd.on.includes(a)) || m.box.get(b.id)!.pts - m.box.get(a.id)!.pts);
    return `<div class="lab" style="margin:6px 0 4px">${badge(i ? L.g.a : L.g.h, 16)} ${esc(sd.inp.name)}</div><table class="t lineup-tbl"><tbody>${ps.map(p => { const b = m.box.get(p.id)!; const on = sd.on.includes(p); const e = Math.round((sd.energy.get(p.id) ?? 1) * 100); return `<tr style="${on ? '' : 'opacity:.55'}"><td>${on ? '●' : ''}</td><td>${p.pos}</td><td><b>${esc(shortName(p))}</b></td><td><span class="energy"><i style="width:${e}%"></i></span></td><td class="n">${b.pts}</td><td class="n">${b.oreb + b.dreb}</td><td class="n">${b.ast}</td><td class="n">${sd.fouls.get(p.id) ?? 0}</td></tr>`; }).join('')}</tbody></table>`;
  };
  return `<div class="muted tiny">● en cancha · PTS · REB · AST · faltas</div>${team(1)}${team(0)}`;
}
function lineupHtml(L: LiveState) {
  if (L.side < 0) return spectatorHtml(L);
  const m = L.m; const sd = m.s[L.side];
  const row = (p: Player, on: boolean) => {
    const e = Math.round((sd.energy.get(p.id) ?? 1) * 100); const b = m.box.get(p.id)!; const f = sd.fouls.get(p.id) ?? 0; const out = sd.out.has(p.id) || f >= 6;
    return `<tr class="${L.sel === p.id ? 'me' : ''} ${out ? '' : 'click'}" ${out ? '' : `data-a="lvSel" data-id="${p.id}" data-on="${on ? 1 : 0}"`} style="${out ? 'opacity:.35' : ''}"><td>${p.pos}</td><td>${ovr(p.ovr)}</td><td><b>${esc(shortName(p))}</b></td><td><span class="energy"><i style="width:${e}%"></i></span></td><td class="n">${b.pts}</td><td class="n">${b.oreb + b.dreb}</td><td class="n">${b.ast}</td><td class="n ${f >= 5 ? 'bad' : f >= 4 ? 'warn' : ''}">${f}</td></tr>`;
  };
  const on = sd.on, bench = sd.bench.slice().sort((a, b) => (m.box.get(b.id)!.min ?? 0) - (m.box.get(a.id)!.min ?? 0) || b.ovr - a.ovr);
  return `<table class="t lineup-tbl"><thead><tr><th></th><th></th><th>En cancha</th><th>Energía</th><th class="n">P</th><th class="n">R</th><th class="n">A</th><th class="n">F</th></tr></thead><tbody>${on.map(p => row(p, true)).join('')}</tbody>
    <thead><tr><th></th><th></th><th>Banca</th><th></th><th></th><th></th><th></th><th></th></tr></thead><tbody>${bench.map(p => row(p, false)).join('')}</tbody></table>
    <div class="muted tiny" style="margin-top:6px">${L.sel ? 'Ahora toca al jugador que entra o sale para hacer el cambio.' : 'Toca un jugador en cancha y otro de la banca para hacer un cambio.'}</div>`;
}
function boxHtml(L: LiveState) {
  const m = L.m;
  const side = (i: number) => {
    const ps = m.s[i].inp.players.filter(p => (m.box.get(p.id)?.min ?? 0) > 0 || m.s[i].on.includes(p) || L.m.starters.has(p.id))
      .sort((a, b) => Number(m.starters.has(b.id)) - Number(m.starters.has(a.id)) || (m.box.get(b.id)!.pts - m.box.get(a.id)!.pts));
    return `<div class="lab" style="margin:8px 0 4px">${esc(m.s[i].inp.name)}</div><table class="t lineup-tbl"><thead><tr><th>Jugador</th><th class="n">PTS</th><th class="n">REB</th><th class="n">AST</th><th class="n">TC</th><th class="n">3P</th><th class="n">TL</th><th class="n">+/-</th></tr></thead><tbody>${ps.map(p => { const b = m.box.get(p.id)!; return `<tr><td>${m.s[i].on.includes(p) ? '● ' : ''}${esc(shortName(p))}</td><td class="n"><b>${b.pts}</b></td><td class="n">${b.oreb + b.dreb}</td><td class="n">${b.ast}</td><td class="n">${b.fgm}-${b.fga}</td><td class="n">${b.tpm}-${b.tpa}</td><td class="n">${b.ftm}-${b.fta}</td><td class="n">${b.pm > 0 ? '+' : ''}${b.pm}</td></tr>`; }).join('')}</tbody></table>`;
  };
  return side(1) + side(0);
}
function teamStatsHtml(L: LiveState) {
  const [h, a] = L.m.ts;
  const pc = (m: number, x: number) => (x ? `${Math.round(m / x * 100)}%` : '—');
  const rows: [string, string, string, number, number][] = [
    ['Tiros de campo', `${a.fgm}-${a.fga} (${pc(a.fgm, a.fga)})`, `${h.fgm}-${h.fga} (${pc(h.fgm, h.fga)})`, a.fga ? a.fgm / a.fga : 0, h.fga ? h.fgm / h.fga : 0],
    ['Triples', `${a.tpm}-${a.tpa}`, `${h.tpm}-${h.tpa}`, a.tpm, h.tpm], ['Tiros libres', `${a.ftm}-${a.fta}`, `${h.ftm}-${h.fta}`, a.ftm, h.ftm],
    ['Rebotes', `${a.oreb + a.dreb}`, `${h.oreb + h.dreb}`, a.oreb + a.dreb, h.oreb + h.dreb], ['Asistencias', `${a.ast}`, `${h.ast}`, a.ast, h.ast],
    ['Robos', `${a.stl}`, `${h.stl}`, a.stl, h.stl], ['Tapones', `${a.blk}`, `${h.blk}`, a.blk, h.blk], ['Pérdidas', `${a.tov}`, `${h.tov}`, -a.tov, -h.tov],
    ['Puntos en la pintura', `${a.paintPts}`, `${h.paintPts}`, a.paintPts, h.paintPts], ['Contraataque', `${a.fbPts}`, `${h.fbPts}`, a.fbPts, h.fbPts],
    ['Puntos de la banca', `${a.benchPts}`, `${h.benchPts}`, a.benchPts, h.benchPts], ['Máxima ventaja', `${a.maxLead}`, `${h.maxLead}`, a.maxLead, h.maxLead],
  ];
  return rows.map(([l, x, y, vx, vy]) => { const tot = Math.abs(vx) + Math.abs(vy) || 1; const share = vx < 0 || vy < 0 ? Math.abs(vy) / tot : Math.abs(vx) / tot; return `<div style="padding:5px 0"><div class="row small"><b style="width:90px">${x}</b><span class="grow muted" style="text-align:center">${l}</span><b style="width:90px;text-align:right">${y}</b></div><div class="row" style="gap:3px;margin-top:3px"><div style="height:5px;border-radius:5px;background:${L.colors[1]};flex:${share}"></div><div style="height:5px;border-radius:5px;background:${L.colors[0]};flex:${1 - share}"></div></div></div>`; }).join('');
}
function panelHtml(L: LiveState) { return L.tab === 'box' ? boxHtml(L) : L.tab === 'stats' ? teamStatsHtml(L) : `<div class="feed">${feedHtml(L)}</div>`; }

function update(L: LiveState, e: GEvent | null) {
  const set = (id: string, html: string) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
  set('sb', scoreboard(L));
  set('tick', e ? `<b style="color:${L.colors[e.team]}">${TEAM[e.team ? L.g.a : L.g.h].abbr}</b><span>${esc(e.text)}</span>` : '');
  if (L.tab === 'pbp' || L.seen % 4 === 0 || !e || e.kind === 'end') set('lvPanel', panelHtml(L));
  set('lineup', lineupHtml(L));
  if (!e || L.seen >= L.m.events.length || e.kind === 'period' || e.kind === 'end') set('qs', quarters(L));
  if (L.side >= 0) set('tos', `${L.m.s[L.side].tos}`);
}

function finish(L: LiveState) {
  L.finished = true; clearTimeout(L.timer);
  update(L, L.last);
  const m = L.m; const h = TEAM[L.g.h], a = TEAM[L.g.a];
  const top = (i: number) => m.s[i].inp.players.slice().sort((x, y) => m.box.get(y.id)!.pts - m.box.get(x.id)!.pts).slice(0, 3);
  const line = (p: Player) => { const b = m.box.get(p.id)!; return `<div class="row small" style="padding:4px 0">${ovr(p.ovr)}<span class="grow"><b>${esc(fullName(p))}</b></span><span>${b.pts} PTS · ${b.oreb + b.dreb} REB · ${b.ast} AST</span></div>`; };
  const wonSide = m.score[0] > m.score[1] ? 0 : 1;
  modal(`<div style="text-align:center"><div class="lab">Final${m.ot ? ` (${m.ot > 1 ? m.ot : ''}OT)` : ''}</div>
    <div class="row" style="justify-content:center;gap:24px;margin:10px 0">${badge(L.g.a, 70)}<div class="cond" style="font-size:58px;line-height:1">${m.score[1]} <span class="muted">-</span> ${m.score[0]}</div>${badge(L.g.h, 70)}</div>
    <h2>${L.side < 0 ? `Gana ${esc((wonSide ? a : h).name)}` : wonSide === L.side ? '¡Victoria!' : 'Derrota'}</h2></div>
    <div class="grid g2" style="margin-top:12px"><div class="card flat"><h3>${esc(a.name)}</h3>${top(1).map(line).join('')}</div><div class="card flat"><h3>${esc(h.name)}</h3>${top(0).map(line).join('')}</div></div>
    <div class="btns" style="justify-content:center;margin-top:16px"><button class="btn pri big" data-a="lvDone">Continuar ▸</button></div>`);
}

function simRest(L: LiveState, untilQuarterEnd: boolean) {
  const m = L.m; const q0 = m.q;
  while (!m.done && (!untilQuarterEnd || m.q === q0)) m.step();
  // eventos saltados: solo los importantes al feed
  const skipped = m.events.slice(L.seen); L.seen = m.events.length; L.shownIdx = m.events.length - 1;
  for (const e of skipped) if (e.kind === 'period' || e.big || (e.kind === 'shot' && e.made)) { L.feed.unshift(e); }
  if (L.feed.length > 160) L.feed.length = 160;
  const last = skipped[skipped.length - 1] ?? L.last; L.last = last;
  L.court?.setLineups(m.lineups()); if (last) L.court?.play(last, 0.2);
  update(L, last);
  if (m.done) finish(L); else schedule(L, 600);
}

export function renderLive(L: LiveState): string {
  const m = L.m; const spec = L.side < 0; const sd = m.s[spec ? 0 : L.side]; const tac = sd.inp.tactics;
  const tseg = (k: keyof Tactics, opts: [string, string][]) => `<div class="seg">${opts.map(([v, l]) => `<button class="${String(tac[k]) === v ? 'on' : ''}" data-a="lvTac" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div>`;
  return `<div class="live">
    <div class="sb" id="sb">${scoreboard(L)}</div>
    <div class="livebody">
      <div class="col">
        <div class="courtwrap"><canvas id="court"></canvas></div>
        <div class="ticker card flat" id="tick" style="padding:10px 14px"></div>
        <div class="row wrap">
          <div class="seg">${[1, 2, 4, 10].map(s => `<button class="${L.speed === s ? 'on' : ''}" data-a="lvSpeed" data-v="${s}">${s}×</button>`).join('')}</div>
          <button class="btn sm" data-a="lvPause">${L.paused ? '▶ Seguir' : '⏸ Pausa'}</button>
          <button class="btn sm" data-a="lvQuarter">⏭ Fin del cuarto</button>
          <button class="btn sm" data-a="lvEnd">⏩ Simular el resto</button>
          <div class="grow"></div>
          ${spec ? '<span class="pill">🔭 Modo espectador</span>' : `<button class="btn sm team" data-a="lvTimeout">⏱ Tiempo muerto (<span id="tos">${sd.tos}</span>)</button>`}
        </div>
        ${spec ? '' : `<div class="card"><div class="ttl"><h3>Tácticas de ${esc(sd.inp.name)}</h3><div class="grow"></div><label class="row small"><input type="checkbox" data-on="lvAuto" ${sd.userCtl ? '' : 'checked'}> Rotación automática</label></div>
          <div class="row wrap" style="gap:12px">${tseg('pace', [['slow', 'Lento'], ['normal', 'Normal'], ['fast', 'Rápido']])}${tseg('focus', [['inside', 'Pintura'], ['balanced', 'Equilibrado'], ['outside', 'Triples']])}${tseg('defense', [['man', 'Individual'], ['switch', 'Cambios'], ['zone', 'Zona']])}</div></div>`}
      </div>
      <div class="col">
        <div class="card" style="padding:10px" id="qs">${quarters(L)}</div>
        <div class="card" style="padding:10px"><div id="lineup">${lineupHtml(L)}</div></div>
        <div class="card" style="padding:10px"><div class="ttl" style="margin-bottom:8px"><div class="seg">${([['pbp', 'Jugada a jugada'], ['box', 'Box score'], ['stats', 'Equipos']] as const).map(([k, l]) => `<button class="${L.tab === k ? 'on' : ''}" data-a="lvTab" data-v="${k}">${l}</button>`).join('')}</div></div><div id="lvPanel">${panelHtml(L)}</div></div>
      </div>
    </div></div>`;
}

const cur = () => S.live!;
export const liveActions: Record<string, (d: DOMStringMap) => void> = {
  lvSpeed: d => { const L = cur(); L.speed = +d.v!; document.querySelectorAll('[data-a="lvSpeed"]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.v === d.v)); },
  lvPause: () => { const L = cur(); L.paused = !L.paused; const b = document.querySelector('[data-a="lvPause"]'); if (b) b.textContent = L.paused ? '▶ Seguir' : '⏸ Pausa'; if (!L.paused) schedule(L, 50); },
  lvQuarter: () => { const L = cur(); if (!L.finished) simRest(L, true); },
  lvEnd: () => { const L = cur(); if (!L.finished) simRest(L, false); },
  lvTimeout: () => { const L = cur(); if (L.finished) return; if (L.m.userTimeout(L.side)) { L.paused = true; const b = document.querySelector('[data-a="lvPause"]'); if (b) b.textContent = '▶ Seguir'; update(L, L.last); schedule(L, 10); } },
  lvAuto: d => { const L = cur(); L.m.s[L.side].userCtl = !d.checked; },
  lvTac: d => { const L = cur(); (L.m.s[L.side].inp.tactics as any)[d.k!] = d.v; document.querySelectorAll(`[data-a="lvTac"][data-k="${d.k}"]`).forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.v === d.v)); },
  lvTab: d => { const L = cur(); L.tab = d.v as LiveState['tab']; document.querySelectorAll('[data-a="lvTab"]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.v === d.v)); const el = document.getElementById('lvPanel'); if (el) el.innerHTML = panelHtml(L); },
  lvSel: d => {
    const L = cur(); const id = +d.id!; const sd = L.m.s[L.side];
    if (L.sel == null || L.sel === id) { L.sel = L.sel === id ? null : id; }
    else {
      const a = L.sel, b = id;
      const aOn = sd.on.some(p => p.id === a), bOn = sd.on.some(p => p.id === b);
      if (aOn !== bOn) { const out = aOn ? a : b, inn = aOn ? b : a; L.m.userSub(L.side, out, inn); L.sel = null; }
      else L.sel = id;
    }
    const el = document.getElementById('lineup'); if (el) el.innerHTML = lineupHtml(L);
  },
  lvDone: () => { const L = cur(); clearTimeout(L.timer); L.court?.destroy(); closeModal(); const r = L.m.result(); S.live = null; finishGame(L.g, r); },
};
void render;
