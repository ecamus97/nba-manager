// Acciones del usuario como GM: traspasos con la IA, scouting, cortes y fichajes durante la temporada

import type { World } from './league';
import { DEADLINE, dayLabel } from './league';
import type { Pick, Player } from './types';
import { aiTradeScore, salaryRules, minSalary, capNums, pickValue } from './market';
import { salaryOf, tradeValue, fullName } from './players';
import { strengthRank } from './career';
import { TEAM } from '../data/teams';

export interface TradeOffer { me: string; them: string; give: Player[]; get: Player[]; giveK: Pick[]; getK: Pick[] }
export interface TradeEval { ok: boolean; accept: boolean; score: number; why: string[]; mood: string }

/** Año contable del traspaso: en verano ya cuentan los contratos de la temporada siguiente */
export function tradeYear(w: World) { return ['regular', 'playin', 'playoffs'].includes(w.s.phase) ? w.s.year : w.s.year + 1; }
export function tradeWindowOpen(w: World): string | null {
  const ph = w.s.phase;
  if (ph === 'regular' && w.s.day > DEADLINE) return 'El mercado de traspasos está cerrado hasta después de los playoffs (pasó la fecha límite).';
  if (ph === 'playin' || ph === 'playoffs') return 'No se pueden hacer traspasos durante el play-in ni los playoffs.';
  return null;
}

/** Estado del mercado de traspasos para mostrar en la interfaz */
export function tradeStatus(w: World): { open: boolean; short: string; long: string } {
  const ph = w.s.phase;
  if (ph === 'regular') {
    const left = DEADLINE - w.s.day;
    if (left >= 0) return { open: true, short: left === 0 ? 'Mercado: cierra HOY' : `Mercado abierto · ${left} día${left === 1 ? '' : 's'}`, long: left === 0 ? `Hoy es la fecha límite de traspasos (${dayLabel(w.s.year, DEADLINE)}): es el último día para negociar hasta después de los playoffs.` : `El mercado de traspasos está abierto hasta la fecha límite: ${dayLabel(w.s.year, DEADLINE)} (faltan ${left} días). Después se cierra hasta la noche del draft.` };
    return { open: false, short: 'Mercado cerrado', long: `Pasó la fecha límite (${dayLabel(w.s.year, DEADLINE)}). El mercado reabre después de los playoffs, con la lotería y el draft.` };
  }
  if (ph === 'playin' || ph === 'playoffs') return { open: false, short: 'Mercado cerrado', long: 'No hay traspasos durante el play-in ni los playoffs. El mercado reabre con la lotería y el draft.' };
  return { open: true, short: 'Mercado abierto (temporada baja)', long: `Temporada baja: el mercado está abierto (draft, renovaciones, agencia libre y pretemporada) hasta la fecha límite de la próxima temporada (${dayLabel(w.s.year + 1, DEADLINE)}).` };
}

export function evalTrade(w: World, o: TradeOffer): TradeEval {
  const y = tradeYear(w); const why: string[] = [];
  const closed = tradeWindowOpen(w); if (closed) why.push(closed);
  if (!o.give.length && !o.get.length && !o.giveK.length && !o.getK.length) return { ok: false, accept: false, score: 0, why: ['Agrega jugadores o picks.'], mood: '' };
  const sal = (ps: Player[]) => ps.reduce((s, p) => s + salaryOf(p, y), 0);
  const gS = sal(o.give), rS = sal(o.get);
  const r1 = salaryRules(o.me, gS, rS, w.payroll(o.me, y), y); if (r1) why.push(`${TEAM[o.me].abbr}: ${r1}.`);
  const r2 = salaryRules(o.them, rS, gS, w.payroll(o.them, y), y); if (r2) why.push(`${TEAM[o.them].abbr}: ${r2}.`);
  const nMe = w.roster(o.me).length - o.give.length + o.get.length, nThem = w.roster(o.them).length - o.get.length + o.give.length;
  if (nMe > 15) why.push(`Quedarías con ${nMe} jugadores (máximo 15).`);
  if (nThem > 15) why.push(`${TEAM[o.them].name} quedaría con ${nThem} jugadores (máximo 15).`);
  const rebuilding = strengthRank(w, o.them) >= 19;
  const score = aiTradeScore({ players: o.give, picks: o.giveK }, { players: o.get, picks: o.getK }, y, t => w.strength(t), rebuilding);
  const ok = why.length === 0;
  const accept = ok && score >= 0;
  const mood = score >= 2 ? '¡Trato hecho! Les encanta.' : score >= 0 ? 'Lo aceptan.' : score > -1.5 ? 'Están cerca: falta un poco más.' : score > -5 ? 'Lejos de lo que buscan.' : 'Ni lo consideran.';
  return { ok, accept, score, why, mood };
}

/** La IA completa el traspaso con lo que pediría a cambio (picks y jugadores del usuario) */
export function aiAsk(w: World, o: TradeOffer): TradeOffer | null {
  const y = tradeYear(w);
  const cur: TradeOffer = { ...o, give: o.give.slice(), giveK: o.giveK.slice() };
  const mine = w.roster(o.me).filter(p => !cur.give.includes(p)).sort((a, b) => tradeValue(a, y) - tradeValue(b, y));
  const myPicks = w.s.teams[o.me].picks.filter(k => !cur.giveK.includes(k)).sort((a, b) => pickValue(a, w.strength(a.orig), y) - pickValue(b, w.strength(b.orig), y));
  for (let it = 0; it < 8; it++) {
    const e = evalTrade(w, cur);
    if (e.accept) return cur;
    const salaryProblem = e.why.some(x => x.includes('salario') || x.includes('apron') || x.includes('tope'));
    if (salaryProblem) {
      // falta salario de salida: agrega el contrato que más se acerque
      const need = cur.get.reduce((s, p) => s + salaryOf(p, y), 0) / 1.25 - cur.give.reduce((s, p) => s + salaryOf(p, y), 0);
      const c = mine.filter(p => !cur.give.includes(p)).sort((a, b) => Math.abs(salaryOf(a, y) - need) - Math.abs(salaryOf(b, y) - need))[0];
      if (!c) return null; cur.give.push(c); continue;
    }
    if (e.why.length) return null;
    // pide la pick o el jugador que mejor complete la diferencia
    const gap = -e.score;
    const kp = myPicks.filter(k => !cur.giveK.includes(k)).find(k => pickValue(k, w.strength(k.orig), y) * 1.1 >= gap * 0.6);
    const pp = mine.filter(p => !cur.give.includes(p)).find(p => tradeValue(p, y) >= gap * 0.8);
    if (kp && (!pp || pickValue(kp, w.strength(kp.orig), y) <= tradeValue(pp, y))) cur.giveK.push(kp);
    else if (pp) cur.give.push(pp);
    else { const any = myPicks.filter(k => !cur.giveK.includes(k)).pop(); if (!any) return null; cur.giveK.push(any); }
  }
  return evalTrade(w, cur).accept ? cur : null;
}

export function doTrade(w: World, o: TradeOffer): string {
  const e = evalTrade(w, o); if (!e.accept) return e.why[0] ?? e.mood;
  w.executeTrade(o.me, o.them, o.give, o.get, o.giveK, o.getK);
  return '';
}

/** Scouting de un prospecto (10 puntos por informe) */
export function scout(w: World, prId: number): string {
  const pr = w.s.prospects.find(x => x.p.id === prId); if (!pr) return 'No encontrado.';
  if (pr.scout >= 100) return 'Ya lo conoces a fondo.';
  if (w.s.scoutPts < 10) return 'No te quedan puntos de scouting esta temporada.';
  w.s.scoutPts -= 10; pr.scout = Math.min(100, pr.scout + 30);
  return '';
}

/** Cortar a un jugador: el salario de esta temporada se paga igual (dinero muerto) */
export function release(w: World, p: Player): string {
  if (!p.team) return '';
  const team = p.team; const y = tradeYear(w);
  if (w.roster(team).length <= 8) return 'Necesitas al menos 8 jugadores.';
  const owed = p.contract ? p.contract.sal.slice(Math.max(0, y - p.contract.start)).reduce((s, x) => s + x, 0) : 0;
  const T = w.s.teams[team];
  T.cash -= owed; T.fin['Contratos cortados'] = Math.round(((T.fin['Contratos cortados'] || 0) - owed) * 10) / 10;
  p.last = team; p.team = null; p.contract = null; p.bird = 0; T.starters = T.starters?.filter(id => id !== p.id) ?? null;
  if (T.starters && T.starters.length !== 5) T.starters = null;
  if (T.mins) delete T.mins[p.id];
  w.news(`✂️ ${TEAM[team].abbr} corta a ${fullName(p)}${owed > 0.5 ? ` (paga ${owed.toFixed(1)} M$ de lo que le queda)` : ''}.`, 'fa', team);
  w.invalidate();
  return '';
}

/** Fichaje inmediato durante la temporada: mínimo o lo que quepa bajo el tope */
export function signNow(w: World, team: string, p: Player): string {
  const y = w.s.year; const c = capNums(y);
  if (w.roster(team).length >= 15) return 'El plantel ya tiene 15 jugadores.';
  const min = minSalary(p.exp, y);
  const room = c.cap - w.payroll(team, y);
  const want = p.ovr >= 74 ? Math.max(min, Math.min(room, 4 + (p.ovr - 74) * 2)) : min;
  if (p.ovr >= 76 && want <= min + 0.01) return `${fullName(p)} no acepta el mínimo a mitad de temporada.`;
  w.sign(p, team, Math.round(want * 10) / 10, 1, y);
  return '';
}
