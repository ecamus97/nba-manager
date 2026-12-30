// Núcleo de la interfaz: estado, navegación, barra superior, avance del calendario y acciones

import { World, advanceAuto, createWorld, PHASE_NAME, dayLabel, seasonLabel, DEADLINE, ASB } from '../sim/league';
import type { Game } from '../sim/types';
import { TEAM, TEAMS } from '../data/teams';
import { career, careerSeasonEnd, newCareer, type CareerState } from '../sim/career';
import { capNums } from '../sim/market';
import { esc, badge, money, icon, nbaLogo } from './h';
import { saveWorld, loadWorld } from './save';
import { tradeStatus } from '../sim/trade';
import { renderScreen, openPlayer, openBox, openTeam, screenActions, marketSummaryModal } from './screens';
import { renderMenu, menuActions } from './menu';
import { renderLive, startLive, liveActions, type LiveState } from './live';

export type Screen = 'home' | 'roster' | 'rotation' | 'schedule' | 'standings' | 'stats' | 'playoffs' | 'trade' | 'fa' | 'draft' | 'finances' | 'career' | 'league' | 'news' | 'moves' | 'history';
export const S = {
  w: null as World | null,
  screen: 'home' as Screen,
  menu: 'main' as string,
  ui: {} as Record<string, any>,         // estado de cada pantalla (pestañas, orden, filtros, selección)
  live: null as LiveState | null,
  busy: false, stopReq: false, progress: '',
};
export const W = () => S.w!;
export const C = (): CareerState => career(W());
export const me = () => C().team;

const app = () => document.getElementById('app')!;

// ---------- avisos y modales ----------
export function toast(msg: string, bad = false) {
  const el = document.createElement('div'); el.className = 't' + (bad ? ' bad' : ''); el.innerHTML = msg;
  const box = document.getElementById('toast')!; box.appendChild(el); while (box.children.length > 2) box.firstElementChild!.remove(); setTimeout(() => el.remove(), bad ? 4200 : 2800);
}
/** Abre un modal. Si ya hay uno abierto, queda debajo y vuelve al cerrar este (salvo replace) */
const modalStack: string[] = [];
export function modal(html: string, cls = '', replace = false) {
  const el = document.getElementById('modal')!;
  if (el.innerHTML && !replace) modalStack.push(el.innerHTML);
  el.innerHTML = `<div class="ov" data-a="closeModalBg"><div class="box ${cls}" data-stop="1">${html}</div></div>`;
  applySorts(el);
  if (modalStack.length) el.querySelector('.box')!.insertAdjacentHTML('afterbegin', '<button class="btn sm" data-a="closeModal" style="margin-bottom:10px">← Volver</button>');
}
/** Cierra todos los modales (al navegar a otra pantalla) */
export function closeAll() { modalStack.length = 0; document.getElementById('modal')!.innerHTML = ''; const next = modalQueue.shift(); if (next) next(); }
const modalQueue: (() => void)[] = [];
export const modalOpen = () => !!document.getElementById('modal')!.innerHTML;
/** Muestra un modal cuando se cierre el que está abierto (si hay uno) */
export function queueModal(fn: () => void) { if (modalOpen()) modalQueue.push(fn); else fn(); }
export function closeModal() { const el = document.getElementById('modal')!; const prev = modalStack.pop(); if (prev) { el.innerHTML = prev; return; } el.innerHTML = ''; const next = modalQueue.shift(); if (next) next(); }

// ---------- colores del equipo ----------
export function setTheme(team?: string) {
  const t = team ? TEAM[team] : null; const r = document.documentElement.style;
  r.setProperty('--c1', t?.c1 ?? '#1d428a'); r.setProperty('--c2', t?.c2 ?? '#ffc72c');
  const pick = (h: string) => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const lum = v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11; const sat = Math.max(...v) - Math.min(...v); return lum > 95 && sat > 70; };
  r.setProperty('--acc', t && pick(t.c2) ? t.c2 : t && pick(t.c1) ? t.c1 : '#ffc72c');
}

// ---------- render ----------
export function render() {
  if (!S.w) { setTheme(); app().innerHTML = renderMenu(); return; }
  if (S.live) { app().innerHTML = renderLive(S.live); S.live.mount(); return; }
  const w = W(); const c = C();
  setTheme(c.clubless || c.sim ? undefined : c.team);
  app().innerHTML = `<div class="shell">${sidebar()}<div class="main">${topbar()}<div class="page">${renderScreen(S.screen)}</div></div></div>`;
  applySorts(app());
  void w;
}

const NAV: [Screen, string, string][] = [
  ['home', 'Inicio', 'home'], ['roster', 'Plantel', 'roster'], ['rotation', 'Rotación y tácticas', 'rot'], ['schedule', 'Calendario', 'cal'],
  ['standings', 'Clasificación', 'table'], ['playoffs', 'Playoffs', 'po'], ['stats', 'Estadísticas', 'stats'],
  ['trade', 'Traspasos', 'trade'], ['fa', 'Agentes libres', 'fa'], ['draft', 'Draft', 'draft'], ['finances', 'Finanzas', 'fin'],
  ['career', 'Directiva y carrera', 'board'], ['league', 'Equipos', 'league'], ['news', 'Noticias', 'news'], ['moves', 'Mercado', 'trade'], ['history', 'Historia y premios', 'table'],
];
function sidebar() {
  const c = C(); const sim = c.sim;
  const items = NAV.filter(([k]) => !(sim && ['career', 'roster', 'rotation', 'trade', 'finances'].includes(k)) && !(c.clubless && ['roster', 'rotation', 'trade', 'fa', 'finances'].includes(k)))
    .map(([k, l, ic]) => [k, sim && k === 'schedule' ? 'Jornada' : l, ic] as [Screen, string, string]);
  return `<aside class="side">
    <div class="brand">${nbaLogo(30)}<div><b>NBA MANAGER</b><div class="tiny muted">${sim ? 'Modo simulador' : 'Modo carrera'}</div></div></div>
    ${items.map(([k, label, ic]) => `${k === 'trade' || k === 'career' ? '<div class="sep"></div>' : ''}<div class="nav ${S.screen === k ? 'on' : ''}" data-a="go" data-s="${k}"><span class="ic">${icon(ic)}</span>${label}${k === 'draft' && ['lottery', 'draft'].includes(W().s.phase) ? ' <span class="tag gold">EN VIVO</span>' : ''}${k === 'fa' && W().s.phase === 'fa' ? ' <span class="tag gold">ABIERTA</span>' : ''}</div>`).join('')}
    <div class="grow"></div><div class="sep"></div>
    <div class="nav" data-a="save"><span class="ic">💾</span>Guardar partida</div>
    <div class="nav" data-a="toMenu"><span class="ic">⏏</span>Menú principal</div>
  </aside>`;
}

/** Partidos que se juegan en el próximo paso del calendario */
export function todayGames(w: World): Game[] {
  const s = w.s;
  if (s.phase === 'regular') return s.games.filter(g => g.day === s.day && !g.played && g.kind === 'reg');
  if (s.phase === 'playin') return w.playinGames().filter(g => !g.played && g.day <= s.day);
  if (s.phase === 'playoffs') return w.playoffGamesToday().filter(g => g.day <= s.day);
  return [];
}
export function userGameToday(): Game | undefined { const w = W(); return todayGames(w).find(g => w.follows(g.h) || w.follows(g.a)); }
export function nextUserGame(): Game | undefined {
  const w = W(); const t = me();
  return w.s.games.filter(g => !g.played && (g.h === t || g.a === t)).sort((a, b) => a.day - b.day)[0];
}

function primaryAction(): { label: string; a: string; sub?: string } {
  const w = W(); const ph = w.s.phase; const c = C();
  if (S.busy) return { label: 'Detener', a: 'stop' };
  if (c.sim) {
    if (['regular', 'playin', 'playoffs'].includes(ph)) return { label: todayGames(w).length ? 'Simular jornada' : 'Avanzar día', a: 'advance' };
    if (ph === 'lottery') return { label: 'Ver la lotería', a: 'goLottery' };
    if (ph === 'draft') return { label: 'Simular draft', a: 'draftSim' };
    return { label: `Simular hasta ${seasonLabel(w.s.year + 1)}`, a: 'simOffseason' };
  }
  switch (ph) {
    case 'regular': case 'playin': case 'playoffs': {
      const g = userGameToday();
      if (g && !c.clubless) return { label: g.kind === 'po' ? 'Jugar partido de playoffs' : 'Jugar partido', a: 'playToday', sub: `vs ${TEAM[g.h === c.team ? g.a : g.h].name}` };
      return { label: todayGames(w).length ? 'Simular jornada' : 'Avanzar día', a: 'advance' };
    }
    case 'lottery': return { label: 'Ver la lotería', a: 'goLottery' };
    case 'draft': { const sl = w.s.draft?.[w.s.draftPos]; const mine = (w.s.draft ?? []).slice(w.s.draftPos).some(x => w.isUser(x.team)); return sl && w.isUser(sl.team) ? { label: `Elegir (pick ${sl.pk})`, a: 'go', sub: 'draft' } : { label: !sl ? 'Terminar draft' : mine ? 'Simular hasta mi pick' : 'Simular el draft (ya no tienes picks)', a: 'draftSim' }; }
    case 'resign': return { label: c.sim || c.clubless || !w.expiring(c.team).length || c.resignDone ? 'Abrir agencia libre' : 'Terminar renovaciones', a: 'endResign' };
    case 'fa': return { label: `Día ${w.s.fa!.day + 1} de agencia libre`, a: 'faDay' };
    case 'preseason': return { label: `Comenzar ${seasonLabel(w.s.year + 1)}`, a: 'newSeason' };
  }
}

function topbar() {
  const w = W(); const c = C(); const s = w.s; const t = c.clubless || c.sim ? null : TEAM[c.team]; const T = t ? s.teams[c.team] : null;
  const pa = primaryAction();
  const capY = ['regular', 'playin', 'playoffs'].includes(s.phase) ? s.year : s.year + 1;
  const pay = t ? w.payroll(c.team, capY) : 0; const cn = capNums(capY);
  const sims = s.phase === 'regular' ? `<div class="seg" title="Simular varios días (tus partidos se simulan con tu rotación)">
      <button data-a="simDays" data-n="7">+7 días</button><button data-a="simTo" data-to="month">Mes</button>${s.day < ASB[0] ? '<button data-a="simTo" data-to="asb">All-Star</button>' : ''}${s.day < DEADLINE ? '<button data-a="simTo" data-to="deadline" title="Fecha límite de traspasos">Límite</button>' : ''}<button data-a="simTo" data-to="regEnd" title="Hasta el final de la temporada regular">Fin</button></div>`
    : ['playin', 'playoffs'].includes(s.phase) ? `<div class="seg"><button data-a="simTo" data-to="poEnd">Simular playoffs</button></div>`
      : ['fa'].includes(s.phase) ? `<div class="seg"><button data-a="simTo" data-to="faEnd">Cerrar agencia libre</button></div>` : '';
  return `<div class="top"><div class="in">
    ${c.sim ? nbaLogo(40) : t ? badge(c.team, 44) : '<span style="font-size:34px">🧳</span>'}
    <div><div class="tname">${c.sim ? 'Liga NBA · simulador' : t ? `${esc(t.city)} ${esc(t.name)}` : 'Sin equipo'}</div>
      <div class="sub">${T ? `<b>${T.w}-${T.l}</b> · ` : ''}${seasonLabel(s.year)} · ${PHASE_NAME[s.phase]}${s.phase === 'regular' || s.phase === 'playin' || s.phase === 'playoffs' ? ' · ' + dayLabel(s.year, s.day) : ''}${c.sim ? '' : ` · ${esc(c.manager)}`}</div></div>
    <div class="grow"></div>
    ${t ? `<div class="pill" title="Planilla ${seasonLabel(capY)} · tope ${money(cn.cap)} · impuesto ${money(cn.tax)}">💵 ${money(pay)} <span class="muted">/ tope ${money(cn.cap)}</span></div>
    ${!c.sim ? `<div class="pill" title="Confianza de la directiva">🏛 ${Math.round(c.board)}</div>` : ''}` : ''}
    ${t && !c.sim ? (() => { const ts = tradeStatus(w); return `<div class="pill click" data-a="go" data-s="trade" title="${esc(ts.long)}" style="${ts.open ? '' : 'opacity:.7'}">${ts.open ? '🔁' : '🔒'} ${esc(ts.short)}</div>`; })() : ''}
    ${S.busy ? `<div class="pill"><span class="spin"></span> ${esc(S.progress)}</div>` : sims}
    <button class="btn pri big" data-a="${pa.a}" ${pa.a === 'go' ? `data-s="${pa.sub}"` : ''}>${pa.label}${pa.sub && pa.a !== 'go' ? ` <span style="font-weight:600;opacity:.75">${esc(pa.sub)}</span>` : ''} ▸</button>
  </div></div>`;
}

// ---------- avance del calendario ----------
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Un paso automático (sin partidos en vivo). Devuelve false si hay que parar. */
function stepOnce(): boolean {
  const w = W(); const ph0 = w.s.phase; const y0 = w.s.year;
  if (ph0 === 'lottery') return false;
  const ok = advanceAuto(w, { userDecides: !C().sim && !C().clubless });
  if (!ok) return false;
  const ph = w.s.phase;
  if (ph !== ph0 || w.s.year !== y0) return false;
  return true;
}
function afterPhaseChange(ph0: string) {
  const w = W(); const ph = w.s.phase;
  if (ph === ph0) return;
  if (ph === 'playin') { toast('🎟️ Terminó la temporada regular: ¡arranca el play-in!'); S.screen = 'standings'; }
  if (ph === 'playoffs' && ph0 === 'playin') { toast('🏆 ¡Comienzan los playoffs!'); S.screen = 'playoffs'; }
  if (ph === 'lottery') { queueModal(seasonEndModal); S.screen = 'draft'; }
  if (ph === 'draft') S.screen = 'draft';
  if (ph === 'resign') { S.screen = 'draft'; S.ui.faTab = 'resign'; toast('🧢 Terminó el draft. Revisa las elecciones y sigue con las renovaciones.'); }
  if (ph === 'fa') { S.screen = 'fa'; S.ui.faTab = 'market'; }
  if (ph === 'preseason') { toast('🏁 Cerró la agencia libre. Ajusta tu rotación y arranca la temporada.'); }
  if (ph === 'regular' && ph0 === 'preseason') { toast(`🏀 ¡Comienza la temporada ${seasonLabel(w.s.year)}!`); S.screen = 'home'; queueModal(() => marketSummaryModal(w.s.year)); }
}

/** Simula pasos hasta que se cumpla la condición (o haga falta una decisión) */
export async function simUntil(stop: (w: World) => boolean, label: string, maxSteps = 400) {
  if (S.busy) return;
  const w = W(); S.busy = true; S.stopReq = false; S.progress = label; render();
  const c0 = C(); const team0 = c0.team, club0 = c0.clubless;
  let n = 0; const startDay = w.s.day;
  const watch = faSnapshot();
  try {
    while (n < maxSteps && !S.stopReq) {
      const ph0 = w.s.phase;
      const go = stepOnce(); n++;
      if (w.s.phase !== ph0) { afterPhaseChange(ph0); break; }
      if (!go) break;
      if (C().clubless !== club0 || C().team !== team0) break;
      if (stop(w)) break;
      if (!C().sim && !C().clubless && w.s.phase === 'regular' && w.s.day === DEADLINE && startDay < DEADLINE) { toast('⏰ Hoy es la fecha límite de traspasos: último día para negociar.'); break; }
      if (n % 3 === 0) { S.progress = `${label} · ${phaseDate()}`; const el = document.querySelector('.top .pill .spin')?.parentElement; if (el) el.innerHTML = `<span class="spin"></span> ${esc(S.progress)}`; await sleep(0); }
    }
  } finally { S.busy = false; }
  checkAlerts(); render();
  faReport(watch);
}
const phaseDate = () => { const w = W(); return ['regular', 'playin', 'playoffs'].includes(w.s.phase) ? dayLabel(w.s.year, w.s.day) : PHASE_NAME[w.s.phase]; };

function checkAlerts() {
  const c = C();
  while (c.alerts.length) {
    const a = c.alerts.shift()!;
    queueModal(() => modal(`<h2 style="margin-bottom:10px">Comunicado de la directiva</h2><p style="font-size:15px">${esc(a)}</p><p class="muted">Puedes buscar trabajo en otro equipo desde <b>Directiva y carrera</b>, según tu reputación.</p><div class="btns" style="margin-top:16px"><button class="btn pri" data-a="go" data-s="career">Ver ofertas de trabajo</button><button class="btn" data-a="closeModal">Cerrar</button></div>`));
    S.screen = 'career';
  }
}

function seasonEndModal() {
  const w = W(); const c = C(); const y = w.s.year; const A = w.s.awards[y] || {};
  let res: ReturnType<typeof careerSeasonEnd> | null = null;
  if (c.endedYear !== y) res = careerSeasonEnd(w);
  const champ = A.champ ? TEAM[A.champ] : null;
  const fm = A.fmvp ? w.p(A.fmvp) : null;
  const objs = res?.obj ?? [];
  modal(`<div style="text-align:center;padding:8px 0 14px">
      <div class="lab">Temporada ${seasonLabel(y)}</div>
      ${champ ? `<div style="margin:12px 0">${badge(A.champ!, 92)}</div><h1 style="font-size:40px">${esc(champ.city)} ${esc(champ.name)}</h1><div class="muted" style="margin-top:4px">Campeones de la NBA${A.runner ? ` · vencieron a ${esc(TEAM[A.runner].name)}` : ''}</div>` : ''}
      ${fm ? `<div class="pill" style="margin-top:12px">🏅 MVP de las Finales: <b>${esc(fm.fn + ' ' + fm.ln)}</b></div>` : ''}
    </div>
    ${res && !c.sim && (objs.length || res.fired) ? `<div class="card flat" style="margin-top:6px"><h3>Evaluación de la directiva</h3>
      ${objs.map(o => `<div class="row" style="padding:5px 0"><span>${o.met ? '✅' : '❌'}</span><span class="grow">${esc(o.text)}</span><span class="tag ${o.prio === 1 ? 'red' : o.prio === 2 ? 'gold' : ''}">Prioridad ${['', 'alta', 'media', 'baja'][o.prio]}</span></div>`).join('')}
      <div class="row" style="margin-top:10px;gap:20px"><div><div class="lab">Confianza</div><div class="kpi">${Math.round(res.boardBefore)} → ${Math.round(c.board)}</div></div><div><div class="lab">Reputación</div><div class="kpi">${res.rep[0]} → ${res.rep[1]}</div></div></div>
      ${res.fired ? '<p class="bad" style="margin-top:10px"><b>La directiva decidió despedirte.</b></p>' : ''}</div>` : ''}
    <div class="btns" style="justify-content:center;margin-top:16px"><button class="btn pri big" data-a="closeModal">Ir a la lotería del draft</button><button class="btn" data-a="go" data-s="history">Ver premios</button></div>`);
}

// ---------- resultado de las ofertas en la agencia libre ----------
type FAWatch = { pid: number; sal: number; years: number }[];
function faSnapshot(): FAWatch {
  const w = W(); const c = C(); if (c.sim || c.clubless || !w.s.fa) return [];
  return w.s.fa.offers.filter(o => o.team === c.team).map(o => ({ pid: o.pid, sal: o.sal, years: o.years }));
}
function faReport(before: FAWatch) {
  if (!before.length) return;
  const w = W(); const mine = me(); const open = w.s.phase === 'fa';
  const rows: string[] = [];
  for (const o of before) {
    const p = w.s.players.find(x => x.id === o.pid); if (!p) continue;
    const still = open && w.s.fa!.offers.some(x => x.pid === o.pid && x.team === mine);
    if (p.team === mine) rows.push(`<div class="row" style="padding:10px 0;border-bottom:1px solid var(--line)"><span style="font-size:26px">✅</span>${badge(mine, 34)}<div class="grow"><b class="click" data-a="player" data-id="${p.id}">${esc(p.fn)} ${esc(p.ln)}</b> <span class="muted">(${p.ovr})</span><div class="small good">¡Aceptó tu oferta! ${o.years} año${o.years > 1 ? 's' : ''} por ${money(o.sal)} por temporada.</div></div></div>`);
    else if (p.team) { const ct = p.contract; rows.push(`<div class="row" style="padding:10px 0;border-bottom:1px solid var(--line)"><span style="font-size:26px">❌</span>${badge(p.team, 34)}<div class="grow"><b class="click" data-a="player" data-id="${p.id}">${esc(p.fn)} ${esc(p.ln)}</b> <span class="muted">(${p.ovr})</span><div class="small bad">Firmó con ${esc(TEAM[p.team].city)} ${esc(TEAM[p.team].name)}${ct ? `: ${ct.sal.length} año${ct.sal.length > 1 ? 's' : ''} por ${money(ct.sal[0])}` : ''}. Tu oferta era de ${money(o.sal)} × ${o.years}.</div></div></div>`); }
    else if (!still) rows.push(`<div class="row" style="padding:10px 0;border-bottom:1px solid var(--line)"><span style="font-size:26px">🤷</span><div class="grow"><b class="click" data-a="player" data-id="${p.id}">${esc(p.fn)} ${esc(p.ln)}</b> <span class="muted">(${p.ovr})</span><div class="small muted">No aceptó tu oferta (${money(o.sal)} × ${o.years}) y ${open ? 'la retiró de la mesa' : 'sigue sin equipo al cierre de la agencia libre: puedes ficharlo al mínimo durante la temporada'}.</div></div></div>`);
  }
  if (!rows.length) return;
  queueModal(() => modal(`<div class="lab">Agencia libre${open ? ` · día ${w.s.fa!.day}` : ' · cierre'}</div><h2 style="margin-bottom:8px">Respuesta a tus ofertas</h2>${rows.join('')}
    <div class="btns" style="justify-content:flex-end;margin-top:14px">${open ? '<button class="btn" data-a="go" data-s="fa">Ver agencia libre</button>' : ''}<button class="btn pri" data-a="closeModal">Seguir</button></div>`));
}

// ---------- acciones ----------
type Act = (d: DOMStringMap, el: HTMLElement) => void | Promise<void>;
const actions: Record<string, Act> = {
  ...menuActions, ...screenActions, ...liveActions,
  go: d => { S.screen = d.s as Screen; closeAll(); render(); window.scrollTo(0, 0); },
  closeModal: () => closeModal(),
  closeModalBg: (_d, el) => { void el; closeModal(); },
  stop: () => { S.stopReq = true; },
  save: async () => { const e = await saveWorld(W()); toast(e || '💾 Partida guardada.', !!e); },
  toMenu: async () => { await saveWorld(W()); S.w = null; S.menu = 'main'; closeAll(); render(); },
  player: d => openPlayer(+d.id!),
  team: d => openTeam(d.t!),
  box: d => openBox(+d.g!),
  advance: () => { if (S.busy) return; const g = userGameToday(); if (g && !C().clubless) return actions.playToday({}, document.body); if (C().sim) S.ui.jDay = S.screen === 'schedule' ? W().s.day : undefined; return simUntil(() => true, 'Simulando', 1); },
  simDays: d => { S.ui.jDay = undefined; const w = W(); const target = w.s.day + +(d.n || 7); return simUntil(w2 => w2.s.day >= target, 'Simulando'); },
  simTo: d => {
    S.ui.jDay = undefined; const w = W(); const to = d.to;
    if (to === 'month') { const m = new Date(Date.UTC(w.s.year, 9, 20 + w.s.day)).getUTCMonth(); return simUntil(w2 => new Date(Date.UTC(w2.s.year, 9, 20 + w2.s.day)).getUTCMonth() !== m, 'Simulando el mes'); }
    if (to === 'asb') return simUntil(w2 => w2.s.day >= ASB[0], 'Hasta el All-Star');
    if (to === 'deadline') return simUntil(w2 => w2.s.day >= DEADLINE, 'Hasta la fecha límite');
    if (to === 'regEnd') return simUntil(() => false, 'Hasta el final de la temporada regular', 400);
    if (to === 'poEnd') return simUntil(() => false, 'Simulando los playoffs', 200);
    if (to === 'faEnd') return simUntil(() => false, 'Agencia libre', 20);
  },
  playToday: () => {
    const g = userGameToday(); if (!g) return;
    const w = W(); const opp = g.h === me() ? g.a : g.h; const home = g.h === me();
    const sr = g.series ? w.s.series.find(x => x.id === g.series) : null;
    modal(`<div class="row" style="justify-content:center;gap:26px;padding:10px 0 4px">${badge(g.h, 80)}<div style="text-align:center"><div class="lab">${g.kind === 'po' ? `Playoffs · serie ${sr ? `${sr.hi === g.h ? sr.wHi : sr.wLo}-${sr.hi === g.h ? sr.wLo : sr.wHi}` : ''}` : g.kind === 'playin' ? 'Play-in' : 'Temporada regular'}</div><div class="cond" style="font-size:40px">VS</div><div class="muted small">${esc(TEAM[g.h].arena)}</div></div>${badge(g.a, 80)}</div>
      <h2 style="text-align:center;margin:8px 0 2px">${esc(TEAM[g.a].name)} @ ${esc(TEAM[g.h].name)}</h2>
      <p class="muted" style="text-align:center">${home ? 'De local' : 'De visita'} contra ${esc(TEAM[opp].city)} ${esc(TEAM[opp].name)} (${w.s.teams[opp].w}-${w.s.teams[opp].l})</p>
      <div class="grid g2" style="margin-top:14px">
        <div class="card flat click" data-a="liveGo" data-g="${g.id}" style="text-align:center"><div style="font-size:34px">📺</div><b class="cond" style="font-size:20px">Jugar en vivo</b><div class="muted small">Cancha animada, cambios, tiempos muertos y tácticas</div></div>
        <div class="card flat click" data-a="quickSim" data-g="${g.id}" style="text-align:center"><div style="font-size:34px">⚡</div><b class="cond" style="font-size:20px">Simular resultado</b><div class="muted small">Con tu quinteto, minutos y tácticas</div></div>
      </div>
      <div class="btns" style="justify-content:center;margin-top:12px"><button class="btn sm" data-a="go" data-s="rotation">Ajustar rotación antes</button></div>`);
  },
  liveGo: d => { closeAll(); const w = W(); const g = w.s.games.find(x => x.id === +d.g!)!; S.live = startLive(g, C().sim ? -1 : w.follows(g.a) && !w.follows(g.h) ? 1 : 0); render(); },
  simOne: d => { const w = W(); const g = w.s.games.find(x => x.id === +d.g!); if (!g || g.played) return; finishGame(g, w.newMatch(g).simulate()); },
  simOffseason: async () => {
    if (S.busy) return; const w = W(); S.busy = true; S.progress = 'Temporada baja'; render();
    try { let n = 0; while (w.s.phase !== 'regular' && n++ < 80) { advanceAuto(w); if (n % 4 === 0) await sleep(0); } } finally { S.busy = false; }
    toast(`🏀 ¡Comienza la temporada ${seasonLabel(w.s.year)}!`); S.screen = 'home'; render(); queueModal(() => marketSummaryModal(w.s.year));
  },
  simToDay: d => { const target = +d.day!; return simUntil(w2 => w2.s.day >= target || w2.s.phase !== 'regular', 'Simulando'); },
  quickSim: d => { closeAll(); const w = W(); const g = w.s.games.find(x => x.id === +d.g!)!; const r = w.newMatch(g).simulate(); finishGame(g, r); },
  goLottery: () => { S.screen = 'draft'; render(); },
  draftSim: () => { const w = W(); if (!w.s.draft || w.s.draftPos >= w.s.draft.length) { w.finishDraft(); afterPhaseChange('draft'); render(); return; } return simUntil(w2 => { const sl = w2.s.draft?.[w2.s.draftPos]; return !!sl && w2.isUser(sl.team) && !C().sim; }, 'Draft', 80); },
  endResign: () => { const c = C(); c.resignDone = true; return simUntil(() => true, 'Renovaciones', 2); },
  faDay: () => simUntil(() => true, 'Agencia libre', 1),
  newSeason: () => simUntil(() => true, 'Nueva temporada', 1),
};

/** Aplica el resultado de un partido jugado (en vivo o simulado), muestra el box score y sigue con el resto de la jornada (en carrera) */
export function finishGame(g: Game, r: ReturnType<ReturnType<World['newMatch']>['simulate']>) {
  const w = W();
  w.applyResult(g, r, true); w.afterGame(g);
  if (g.kind === 'po') w.afterSeriesGame(g);
  openBox(g.id);
  if (!C().sim) {
    const ph0 = w.s.phase;
    advanceAuto(w, { userDecides: true }); // el resto de la jornada
    afterPhaseChange(ph0);
    checkAlerts();
  }
  render();
}

// ---------- orden por columnas en cualquier tabla con data-sk ----------
function cellVal(td: Element | undefined): number | string | null {
  if (!td) return null;
  const t = (td.textContent ?? '').replace(/\s+/g, ' ').trim();
  if (!t || t === '—' || t === '-') return null;
  let m = t.match(/^([−-])?\$\s?([\d.,]+)\s?M/); if (m) return (m[1] ? -1 : 1) * parseFloat(m[2].replace(',', ''));
  m = t.match(/^(\d+)'(\d+)"/); if (m) return +m[1] * 12 + +m[2];
  m = t.match(/^(\d+)-(\d+)(\s|$)/); if (m) { const a = +m[1], b = +m[2]; return a + b ? a / (a + b) + a * 1e-6 : 0; }
  m = t.match(/^([+−-]?\d+(?:[.,]\d+)?)/); if (m && /^[+−-]?[\d.,]+(\s?%|\s|$|×| PJ| min)/.test(t)) return parseFloat(m[1].replace('−', '-').replace(',', '.'));
  return t.toLowerCase();
}
function sortTable(tbl: HTMLTableElement, col: number, dir: number) {
  const ths = tbl.tHead?.rows[0]?.cells; if (!ths) return;
  [...ths].forEach((th, i) => { th.dataset.sorted = i === col ? (dir > 0 ? 'asc' : 'desc') : ''; });
  for (const tb of [...tbl.tBodies]) {
    const rows = [...tb.rows]; const fixed = rows.filter(r => r.dataset.fixed); const rest = rows.filter(r => !r.dataset.fixed);
    rest.sort((a, b) => {
      const x = cellVal(a.cells[col]), y = cellVal(b.cells[col]);
      if (x === null && y === null) return 0; if (x === null) return 1; if (y === null) return -1;
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
      return String(x).localeCompare(String(y), 'es') * dir;
    });
    rows.forEach(r => r.classList.remove('cut', 'cut2'));
    for (const r of [...rest, ...fixed]) tb.appendChild(r);
  }
}
function applySorts(root: ParentNode) {
  const st: Record<string, [number, number]> = S.ui.tsort ?? {};
  root.querySelectorAll<HTMLTableElement>('table.t[data-sk]').forEach(t => { const v = st[t.dataset.sk!]; if (v) sortTable(t, v[0], v[1]); });
}

export function bind() {
  document.addEventListener('click', e => {
    const th = (e.target as HTMLElement).closest('th') as HTMLTableCellElement | null;
    if (!th || th.dataset.a || th.querySelector('[data-a]')) return;
    const tbl = th.closest('table.t[data-sk]') as HTMLTableElement | null; if (!tbl) return;
    const col = th.cellIndex; const sk = tbl.dataset.sk!;
    S.ui.tsort ??= {};
    const prev = S.ui.tsort[sk] as [number, number] | undefined;
    // primer clic: números de mayor a menor y textos de A a Z
    const sample = [...tbl.tBodies].flatMap(b => [...b.rows]).map(r => cellVal(r.cells[col])).find(v => v !== null);
    const dir = prev && prev[0] === col ? -prev[1] : typeof sample === 'number' ? -1 : 1;
    S.ui.tsort[sk] = [col, dir];
    // todas las tablas con la misma clave (por ejemplo, los dos equipos del box score)
    document.querySelectorAll<HTMLTableElement>(`table.t[data-sk="${sk}"]`).forEach(t => sortTable(t, col, dir));
  });
  document.addEventListener('click', async e => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-stop]') && !t.closest('[data-a]')) return;
    const el = t.closest('[data-a]') as HTMLElement | null; if (!el) return;
    if (el.dataset.a === 'closeModalBg' && t.closest('[data-stop]')) return;
    const fn = actions[el.dataset.a!]; if (!fn) return;
    e.preventDefault();
    try { await fn(el.dataset, el); } catch (err) { console.error(err); toast('Error: ' + (err as Error).message, true); }
  });
  document.addEventListener('change', e => {
    const el = e.target as HTMLElement & { value: string; checked?: boolean };
    const a = el.dataset?.on; if (!a) return;
    const fn = actions[a]; if (fn) fn({ ...el.dataset, value: el.value, checked: el.checked ? '1' : '' }, el);
  });
  document.addEventListener('input', e => {
    const el = e.target as HTMLElement & { value: string };
    const a = el.dataset?.input; if (!a) return;
    const fn = actions[a]; if (fn) fn({ ...el.dataset, value: el.value }, el);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
  window.addEventListener('resize', () => S.live?.court?.resize());
}

export async function boot() {
  bind(); render();
}
export async function continueGame() { const w = await loadWorld(); if (!w) { toast('No hay partida guardada.', true); return; } if (w.s.career?.sim) w.s.career.team = ''; S.w = w; S.screen = 'home'; render(); }
export function startNewGame(team: string, manager: string, sim: boolean, seed: number) {
  const w = createWorld(seed, sim ? 'sim' : 'career');
  newCareer(w, sim ? '' : team, manager || 'Esteban Camus', sim);
  S.w = w; S.screen = 'home'; S.ui = {}; render();
  if (sim) { toast('🔭 Modo simulador: la IA maneja a los 30 equipos.'); return; }
  modal(`<div style="text-align:center">${badge(team, 96)}<h1 style="margin-top:12px">${esc(TEAM[team].city)} ${esc(TEAM[team].name)}</h1>
    <p class="muted">${sim ? 'Modo simulador: la IA maneja a los 30 equipos y tú sigues la liga, juegas en vivo cualquier partido y puedes cambiar de equipo cuando quieras.' : `Eres el GM y entrenador. La directiva espera esto de ti esta temporada:`}</p>
    ${!sim ? `<div style="text-align:left;margin-top:10px">${C().objectives.map(o => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="tag ${o.prio === 1 ? 'red' : o.prio === 2 ? 'gold' : ''}">${['', 'Alta', 'Media', 'Baja'][o.prio]}</span><span>${esc(o.text)}</span></div>`).join('')}</div>` : ''}
    <button class="btn pri big" style="margin-top:16px" data-a="closeModal">¡Vamos!</button></div>`);
}
export { TEAMS };
