// Draft: clase de prospectos, scouting, lotería, orden y elecciones de la IA

import { RNG } from './rng';
import type { Player } from './types';
import { prospectFromRaw, genProspects, type Prospect } from './players';
import { PROSPECTS_2027 } from '../data/prospects';

/** Probabilidades de la lotería (desde 2019) para las 4 primeras elecciones, por peor récord */
export const LOTTERY_ODDS = [140, 140, 140, 125, 105, 90, 75, 60, 45, 30, 20, 15, 10, 5];

export function makeClass(year: number, firstId: number, rng: RNG): Prospect[] {
  if (year === 2027) return PROSPECTS_2027.map((r, i) => prospectFromRaw(firstId + i, r, year, rng));
  return genProspects(firstId, year, 90, rng);
}

/** Lo que ve el usuario de un prospecto: rango según cuánto lo scouteó */
export function scoutView(pr: Prospect) {
  const k = 1 - pr.scout / 100;
  const ovr = Math.round(pr.p.ovr + pr.noise[0] * k);
  const pot = Math.round(pr.p.pot + pr.noise[1] * k);
  const w = Math.round(2 + 10 * k);
  return { ovr, pot, ovrLo: ovr - Math.ceil(w / 2), ovrHi: ovr + Math.floor(w / 2), potLo: pot - w, potHi: Math.min(99, pot + Math.floor(w / 2)), sure: pr.scout >= 80 };
}

/** Lotería: devuelve el orden de las 14 primeras elecciones (ids de equipo según el dueño original) */
export function runLottery(worstFirst: string[], rng: RNG): string[] {
  const pool = worstFirst.slice(0, 14);
  const drawn: string[] = [];
  for (let k = 0; k < 4; k++) {
    const rest = pool.filter(t => !drawn.includes(t));
    const t = rng.weighted(rest, x => LOTTERY_ODDS[pool.indexOf(x)]);
    drawn.push(t);
  }
  return [...drawn, ...pool.filter(t => !drawn.includes(t))];
}

/** Probabilidad exacta de cada equipo de quedar en cada puesto (Monte Carlo, para la pantalla de la lotería) */
export function lotteryTable(rng: RNG, n = 4000): number[][] {
  const table = Array.from({ length: 14 }, () => new Array(14).fill(0));
  const ids = Array.from({ length: 14 }, (_, i) => String(i));
  for (let s = 0; s < n; s++) { const ord = runLottery(ids, rng); ord.forEach((t, pos) => table[+t][pos]++); }
  return table.map(r => r.map(x => Math.round(x / n * 1000) / 10));
}

/** Elección de la IA: mejor disponible según su propio scouting (con error), con algo de peso por necesidad */
export function aiPick(avail: Prospect[], teamPlayers: Player[], rng: RNG, scoutSkill = 0.5): Prospect {
  const count: Record<string, number> = {};
  for (const p of teamPlayers) count[p.pos] = (count[p.pos] || 0) + 1;
  let best = avail[0], bestV = -1e9;
  for (const pr of avail.slice(0, 25)) {
    const noise = (1 - scoutSkill) * (pr.noise[1] * 0.6 + rng.gauss() * 3);
    let v = pr.p.pot * 0.7 + pr.p.ovr * 0.3 + noise - pr.rank * 0.35;
    if ((count[pr.p.pos] || 0) <= 1) v += 1.2;
    if (v > bestV) { bestV = v; best = pr; }
  }
  return best;
}
