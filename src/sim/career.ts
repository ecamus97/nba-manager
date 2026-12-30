// Modo carrera (GM + entrenador) y modo simulador: objetivos con prioridad, directiva, reputación, finanzas, puestos vacantes

import type { World } from './league';
import { pct, seasonLabel } from './league';
import { TEAM, TEAMS } from '../data/teams';
import type { Player } from './types';
import { age, fullName, salaryOf } from './players';
import { luxuryTax, capNums } from './market';

export type Prio = 1 | 2 | 3;
export const PRIO_NAME: Record<Prio, string> = { 1: 'Alta', 2: 'Media', 3: 'Baja' };
const PRIO_BOARD: Record<Prio, [number, number]> = { 1: [18, -26], 2: [9, -12], 3: [5, -5] };
export interface Objective { text: string; kind: 'wins' | 'playoffs' | 'round' | 'playin' | 'tax' | 'youth' | 'profit'; target: number; prio: Prio; met?: boolean }
export interface CareerState {
  team: string; manager: string; sim: boolean;
  board: number; rep: number; clubless?: boolean;
  objectives: Objective[];
  seasons: { year: number; team: string; w: number; l: number; result: string; champ: boolean }[];
  vacancies: { id: string; until: number }[];
  alerts: string[]; exTeams: string[];
  resignDone?: boolean;
  endedYear?: number;
}

export const career = (w: World) => w.s.career as CareerState;
export const repNeeded = (w: World, team: string) => Math.round(40 + (w.strength(team) - 68) * 1.6 + TEAM[team].market * 2);
export const canCoach = (w: World, team: string) => career(w).rep >= repNeeded(w, team);

export function newCareer(w: World, team: string, manager: string, sim: boolean) {
  const c: CareerState = { team, manager, sim, board: 60, rep: sim ? 99 : 50 + Math.round((w.strength(team) - 72) * 0.8), objectives: [], seasons: [], vacancies: [], alerts: [], exTeams: [] };
  w.s.mode = sim ? 'sim' : 'career'; w.s.career = c;
  c.objectives = makeObjectives(w);
  w.news(sim ? 'Modo simulador: la IA maneja a los 30 equipos.' : `${manager} asume como GM y entrenador de los ${TEAM[team].city} ${TEAM[team].name}.`, 'board', team);
}

/** Ranking de fuerza del equipo en la liga (1 = mejor) */
export function strengthRank(w: World, team: string) {
  return TEAMS.map(t => t.id).sort((a, b) => w.strength(b) - w.strength(a)).indexOf(team) + 1;
}

export function makeObjectives(w: World): Objective[] {
  const c = career(w); if (c.sim || c.clubless) return [];
  const r = strengthRank(w, c.team); const out: Objective[] = [];
  const t = TEAM[c.team];
  // posición real dentro de su conferencia y distancia con los mejores (los objetivos se ajustan cuando hay varios parejos)
  const str = (id: string) => w.strength(id);
  const conf = TEAMS.filter(x => x.conf === t.conf).map(x => x.id).sort((a, b) => str(b) - str(a));
  const cr = conf.indexOf(c.team) + 1;
  const all = TEAMS.map(x => x.id).sort((a, b) => str(b) - str(a));
  const mine = str(c.team), lead = mine - str(all[r === 1 ? 1 : 0]); // >0 si es el mejor por esa diferencia
  const avg = TEAMS.reduce((a2, x) => a2 + str(x.id), 0) / TEAMS.length;
  const expW = Math.round(82 / (1 + Math.exp(-(mine - avg) * 0.2)));
  const winsGoal = (prio: Prio) => out.push({ text: `Ganar ${Math.max(20, expW - 3)} partidos`, kind: 'wins', target: Math.max(20, expW - 3), prio });
  if (r === 1 && lead >= 2) { out.push({ text: 'Llegar a las Finales de la NBA', kind: 'round', target: 4, prio: 1 }); winsGoal(2); }
  else if (cr === 1 || (r <= 3 && mine - str(all[0]) > -1.5)) { out.push({ text: 'Llegar a la final de conferencia', kind: 'round', target: 3, prio: 1 }); winsGoal(2); }
  else if (cr <= 4) { out.push({ text: 'Ganar al menos una serie de playoffs', kind: 'round', target: 2, prio: 1 }); winsGoal(2); }
  else if (cr <= 8) { out.push({ text: 'Clasificar a los playoffs (directo o por el play-in)', kind: 'playoffs', target: 1, prio: 1 }); winsGoal(2); }
  else if (cr <= 11) { out.push({ text: 'Llegar al play-in', kind: 'playin', target: 10, prio: 1 }); winsGoal(3); }
  else winsGoal(2);
  out.push({ text: r >= 18 ? 'Desarrollar a los jóvenes: 3 jugadores de 23 años o menos con 1.200 minutos o más' : 'Darle minutos a los jóvenes: 2 jugadores de 23 años o menos con 800 minutos o más', kind: 'youth', target: r >= 18 ? 3 : 2, prio: r >= 18 ? 1 : 3 });
  out.push(t.market >= 4 || r <= 6 ? { text: 'No superar el segundo apron', kind: 'tax', target: 2, prio: 2 } : { text: 'No pagar impuesto de lujo', kind: 'tax', target: 1, prio: 2 });
  return out;
}

/** Ronda alcanzada en playoffs: 0 no clasificó, 1 primera ronda, …, 4 finales, 5 campeón */
export function roundReached(w: World, team: string) {
  const S = w.s.series.filter(x => x.hi === team || x.lo === team);
  if (!S.length) return 0;
  const max = Math.max(...S.map(x => x.round));
  const fin = S.find(x => x.round === 4);
  return fin?.winner === team ? 5 : max;
}

/** Evaluación de fin de temporada (después de los playoffs) */
export function careerSeasonEnd(w: World): { obj: Objective[]; boardBefore: number; rep: [number, number]; fired: boolean } {
  const c = career(w); const y = w.s.year;
  const boardBefore = c.board; const rep0 = Math.round(c.rep);
  c.endedYear = y;
  if (c.clubless || c.sim) return { obj: [], boardBefore, rep: [rep0, rep0], fired: false };
  const T = w.s.teams[c.team]; const rr = roundReached(w, c.team);
  const inPlayin = w.playinGames().some(g => g.h === c.team || g.a === c.team);
  for (const o of c.objectives) {
    if (o.kind === 'wins') o.met = T.w >= o.target;
    else if (o.kind === 'playoffs') o.met = rr >= 1;
    else if (o.kind === 'round') o.met = rr >= o.target;
    else if (o.kind === 'playin') o.met = rr >= 1 || inPlayin;
    else if (o.kind === 'youth') o.met = w.roster(c.team).filter(p => age(p, y) <= 23 && p.st.min >= (o.target === 3 ? 1200 : 800)).length >= o.target;
    else if (o.kind === 'tax') { const pay = w.payroll(c.team); const cn = capNums(y); o.met = o.target === 1 ? pay <= cn.tax : pay <= cn.apron2; }
    const [up, dn] = PRIO_BOARD[o.prio];
    c.board = clamp(c.board + (o.met ? up : dn), 0, 100);
    c.rep = clamp(c.rep + (o.met ? [0, 2, 1, 0.5][o.prio] : [0, -2.2, -1, -0.3][o.prio]), 20, 99);
  }
  if (rr === 5) { c.rep = clamp(c.rep + 6, 20, 99); c.board = clamp(c.board + 15, 0, 100); }
  const result = rr === 5 ? '🏆 Campeón' : rr === 4 ? 'Finales' : rr === 3 ? 'Final de conferencia' : rr === 2 ? 'Semifinal de conferencia' : rr === 1 ? 'Primera ronda' : inPlayin ? 'Play-in' : 'Sin playoffs';
  c.seasons.push({ year: y, team: c.team, w: T.w, l: T.l, result, champ: rr === 5 });
  const fired = !c.sim && c.board < 22;
  if (fired) fire(w, 'La directiva decidió no renovarte después de una temporada por debajo de lo esperado.');
  refreshVacancies(w, true);
  return { obj: c.objectives, boardBefore, rep: [rep0, Math.round(c.rep)], fired };
}

function fire(w: World, why: string) {
  const c = career(w); const old = c.team;
  c.clubless = true; c.exTeams.push(old); c.rep = clamp(c.rep - 6, 20, 99);
  w.s.teams[old].starters = null; w.s.teams[old].mins = null;
  c.alerts.push(`🚨 ${why} Se terminó tu ciclo en ${TEAM[old].city} ${TEAM[old].name}.`);
  w.news(`🚨 ${TEAM[old].name}: ${c.manager} deja de ser GM y entrenador.`, 'board', old);
  addVacancy(w, old, 2);
}
export function resign(w: World) { const c = career(w); if (c.clubless) return; const old = c.team; c.clubless = true; c.exTeams.push(old); c.rep = clamp(c.rep - (c.board < 35 ? 1 : 3), 20, 99); w.s.teams[old].starters = null; w.s.teams[old].mins = null; w.news(`${c.manager} renunció a los ${TEAM[old].name}.`, 'board', old); addVacancy(w, old, 2); }

/** Después de cada partido del usuario: la directiva reacciona y puede despedir a mitad de temporada */
export function careerAfterGame(w: World, won: boolean) {
  const c = career(w); if (c.sim || c.clubless) return;
  const avg = TEAMS.reduce((a, t) => a + w.strength(t.id), 0) / TEAMS.length;
  const exp = 1 / (1 + Math.exp(-(w.strength(c.team) - avg) * 0.3)); // probabilidad de ganar esperada
  c.board = clamp(c.board + (won ? 1 - exp : -exp) * 0.9, 0, 100);
  const T = w.s.teams[c.team];
  if (T.w + T.l >= 35 && c.board < 12 && w.s.phase === 'regular') fire(w, 'Con la confianza de la directiva por el suelo, decidieron despedirte a mitad de temporada.');
}

// ---------- vacantes ----------
const absDay = (w: World) => w.s.year * 400 + w.s.day + (w.s.phase === 'regular' ? 0 : 200);
function addVacancy(w: World, id: string, len = 30) { const c = career(w); if (!c.vacancies.some(v => v.id === id)) c.vacancies.push({ id, until: absDay(w) + len + w.rng.int(40) }); }
export function refreshVacancies(w: World, seasonal: boolean) {
  const c = career(w); const now = absDay(w);
  c.vacancies = c.vacancies.filter(v => v.until > now);
  if (!seasonal) return;
  for (const t of TEAMS) {
    if (t.id === c.team && !c.clubless) continue;
    const T = w.s.teams[t.id]; const bad = pct(T) < 0.4;
    if (w.rng.chance(bad ? 0.3 : 0.08)) addVacancy(w, t.id, 60);
  }
}
export function vacancyList(w: World) {
  const c = career(w); const now = absDay(w);
  return c.vacancies.filter(v => v.until > now && v.id !== c.team && !c.exTeams.includes(v.id)).map(v => ({ id: v.id, need: repNeeded(w, v.id), ok: canCoach(w, v.id) }))
    .sort((a, b) => Number(b.ok) - Number(a.ok) || w.strength(b.id) - w.strength(a.id));
}
export function takeJob(w: World, team: string): string {
  const c = career(w);
  if (!c.sim && !canCoach(w, team)) return `${TEAM[team].name} busca a alguien con más reputación.`;
  c.team = team; c.clubless = false; c.board = 60; c.vacancies = c.vacancies.filter(v => v.id !== team);
  c.objectives = makeObjectives(w);
  w.news(`${c.manager} es el nuevo GM y entrenador de los ${TEAM[team].city} ${TEAM[team].name}.`, 'board', team);
  return '';
}

// ---------- finanzas ----------
/** Ingresos y gastos de un partido de local (millones) */
export function homeGameMoney(w: World, team: string, playoff: boolean) {
  const t = TEAM[team]; const T = w.s.teams[team];
  const fill = Math.min(1, 0.62 + T.hype / 260 + pct(T) * 0.2 - (T.ticket - 110) / 600 + (playoff ? 0.25 : 0));
  const att = Math.round(t.cap * Math.max(0.45, fill));
  const gate = att * T.ticket * (playoff ? 1.8 : 1) / 1e6;
  return { att, gate, merch: 0.25 + t.market * 0.12 + T.hype / 250 };
}
/** Ventaja de local según cuánto se llena el estadio: lleno (95 %+) = 100 %, medio vacío ≈ 25 % */
export const edgeFromFill = (fill: number) => Math.round((0.25 + 0.75 * clamp((fill - 0.5) / 0.45, 0, 1)) * 100) / 100;
export function homeEdgeFor(w: World, team: string, playoff: boolean) {
  const m = homeGameMoney(w, team, playoff);
  return edgeFromFill(m.att / TEAM[team].cap);
}
export function ticketEstimate(w: World, team: string, price: number) {
  const T = w.s.teams[team]; const old = T.ticket; T.ticket = price;
  const r = homeGameMoney(w, team, false); T.ticket = old;
  const left = w.s.games.filter(g => g.h === team && !g.played && g.kind === 'reg').length;
  return { att: r.att, cap: TEAM[team].cap, per: r.gate, season: r.gate * left, left, edge: edgeFromFill(r.att / TEAM[team].cap) };
}
/** Movimientos de caja de un partido (para todos los equipos) */
export function gameFinances(w: World, h: string, a: string, playoff: boolean) {
  const y = w.s.year;
  for (const team of [h, a]) {
    const T = w.s.teams[team]; const t = TEAM[team];
    const add = (k: string, v: number) => { T.fin[k] = Math.round(((T.fin[k] || 0) + v) * 100) / 100; T.cash = Math.round((T.cash + v) * 100) / 100; };
    if (team === h) { const m = homeGameMoney(w, h, playoff); add('Entradas', m.gate); add('Tienda y patrocinios', m.merch); T.fin.asistencia = (T.fin.asistencia || 0) + m.att; T.fin.partidosLocal = (T.fin.partidosLocal || 0) + 1; }
    if (!playoff) {
      add('TV nacional', 2.15); add('TV local', 0.25 + t.market * 0.22);
      add('Salarios', -w.payroll(team, y) / 82);
      add('Operación', -(1.6 + t.market * 0.15));
    }
  }
}
/** Fin de temporada: impuesto de lujo (se reparte entre los que no lo pagan) */
export function taxDay(w: World) {
  const y = w.s.year; let pot = 0; const payers: string[] = [];
  for (const t of TEAMS) { const tax = luxuryTax(w.payroll(t.id, y), y); if (tax > 0) { const T = w.s.teams[t.id]; T.cash -= tax; T.fin['Impuesto de lujo'] = -tax; pot += tax; payers.push(t.id); } }
  // piso salarial: quien queda por debajo paga la diferencia
  const floor = capNums(y).minPay;
  for (const t of TEAMS) { const pay = w.payroll(t.id, y); if (pay < floor) { const T = w.s.teams[t.id]; const d = Math.round((floor - pay) * 10) / 10; T.cash -= d; T.fin['Piso salarial (diferencia)'] = -d; if (w.isUser(t.id)) w.news(`💸 Terminaste bajo el piso salarial: pagas ${d.toFixed(1)} M$ de diferencia.`, 'board', t.id); } }
  const non = TEAMS.filter(t => !payers.includes(t.id));
  for (const t of non) { const T = w.s.teams[t.id]; const share = Math.round(pot / Math.max(1, non.length) * 10) / 10; T.cash += share; T.fin['Reparto del impuesto'] = share; }
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export function teamLeaders(w: World, team: string) {
  const ros = w.roster(team).filter(p => p.st.gp);
  const top = (f: (p: Player) => number) => ros.slice().sort((a, b) => f(b) - f(a))[0];
  return { pts: top(p => p.st.pts / p.st.gp), reb: top(p => (p.st.oreb + p.st.dreb) / p.st.gp), ast: top(p => p.st.ast / p.st.gp) };
}
export { seasonLabel, fullName, salaryOf };
