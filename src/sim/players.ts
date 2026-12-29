// Jugadores: nivel general, creación (reales, prospectos), progresión y valor

import { RNG } from './rng';
import { ATTRS, emptyLine, type Attrs, type AttrKey, type Player, type Pos, type Tend } from './types';
import type { RawPlayer } from '../data/players';
import type { RawProspect } from '../data/prospects';
import { NAME_POOLS } from '../data/names';

/** Peso de cada atributo en el nivel general según el puesto (el mismo que se usó para calcular los reales) */
export const POSW: Record<Pos, Partial<Record<AttrKey, number>>> = {
  PG: { three: .14, mid: .07, ins: .10, pas: .18, hand: .16, perD: .10, stl: .04, iq: .11, ath: .10 },
  SG: { three: .20, mid: .10, ins: .12, pas: .07, hand: .10, perD: .13, stl: .05, iq: .09, ath: .14 },
  SF: { three: .15, mid: .08, ins: .13, pas: .06, hand: .07, perD: .14, inD: .06, reb: .07, iq: .09, ath: .15 },
  PF: { three: .09, ins: .17, mid: .05, reb: .14, inD: .14, perD: .08, blk: .06, pas: .05, iq: .08, ath: .14 },
  C: { ins: .20, reb: .18, inD: .20, blk: .10, pas: .05, three: .03, mid: .03, iq: .09, ath: .12 },
};
export const ovrAt = (a: Attrs, pos: Pos) => { let s = 0; for (const k in POSW[pos]) s += (POSW[pos] as any)[k] * a[k as AttrKey]; return Math.round(s); };
export const calcOvr = (p: Player) => ovrAt(p.a, p.pos);
const clamp = (v: number, a = 25, b = 99) => Math.max(a, Math.min(b, v));
export const fullName = (p: Player) => `${p.fn} ${p.ln}`.trim();
export const shortName = (p: Player) => `${p.fn ? p.fn[0] + '. ' : ''}${p.ln}`;
export const age = (p: Player, year: number) => year - p.born;

function splitName(n: string): [string, string] {
  const parts = n.split(' ');
  if (parts.length === 1) return ['', n];
  // apellidos con sufijo: "Jaren Jackson Jr." → apellido "Jackson Jr."
  const suf = /^(Jr\.?|Sr\.?|II|III|IV|V)$/;
  let i = parts.length - 1;
  if (suf.test(parts[i]) && i > 1) i--;
  return [parts.slice(0, i).join(' '), parts.slice(i).join(' ')];
}

const ATTR_ORDER: AttrKey[] = ['ins', 'mid', 'three', 'ft', 'pas', 'hand', 'reb', 'inD', 'perD', 'stl', 'blk', 'ath', 'iq', 'sta'];

/** Jugador real a partir de la base */
export function fromRaw(id: number, r: RawPlayer, season: number, rng: RNG): Player {
  const [bref, name, team, pos, born, ht, wt, country, exp, college, ovr, pot, attrs, tend, sal, num] = r;
  const a = {} as Attrs; ATTR_ORDER.forEach((k, i) => (a[k] = attrs[i]));
  const [fn, ln] = splitName(name);
  const t: Tend = { usg: tend[0], r3: tend[1], rft: tend[2], astp: tend[3], tov: tend[4] };
  const p: Player = {
    id, bref, fn, ln, pos: pos as Pos, born: +born.slice(0, 4), ht, wt, country, college, a, t, ovr, pot, team,
    contract: { sal: sal.slice(), start: season, rookie: exp <= 3 && sal[0] < 15 }, bird: Math.min(exp, 1 + rng.int(4)), num,
    inj: null, st: emptyLine(), po: emptyLine(), hist: [], draft: null, exp, mood: 60, dev: Math.round(rng.gauss() * 1.2), awards: [], energy: 100,
  };
  p.ovr = calcOvr(p);
  return p;
}

const POS_PROFILE: Record<Pos, Attrs> = {
  PG: { ins: 58, mid: 60, three: 62, ft: 76, pas: 68, hand: 70, reb: 35, inD: 36, perD: 58, stl: 58, blk: 30, ath: 70, iq: 58, sta: 70 },
  SG: { ins: 60, mid: 62, three: 66, ft: 77, pas: 52, hand: 60, reb: 38, inD: 40, perD: 60, stl: 56, blk: 33, ath: 70, iq: 56, sta: 70 },
  SF: { ins: 62, mid: 58, three: 60, ft: 73, pas: 48, hand: 52, reb: 48, inD: 50, perD: 62, stl: 54, blk: 42, ath: 70, iq: 55, sta: 70 },
  PF: { ins: 66, mid: 54, three: 52, ft: 69, pas: 45, hand: 45, reb: 62, inD: 60, perD: 52, stl: 48, blk: 55, ath: 68, iq: 55, sta: 68 },
  C: { ins: 70, mid: 46, three: 36, ft: 63, pas: 42, hand: 38, reb: 72, inD: 70, perD: 44, stl: 44, blk: 66, ath: 66, iq: 54, sta: 66 },
};
const POS_TEND: Record<Pos, Tend> = {
  PG: { usg: 21, r3: .42, rft: .24, astp: 26, tov: 13 }, SG: { usg: 20, r3: .46, rft: .22, astp: 15, tov: 11 },
  SF: { usg: 18, r3: .42, rft: .23, astp: 12, tov: 11 }, PF: { usg: 18, r3: .32, rft: .27, astp: 11, tov: 12 }, C: { usg: 17, r3: .12, rft: .32, astp: 11, tov: 13 },
};

/** Lleva los atributos para que el nivel del puesto calce con el objetivo */
export function fitAttrs(a: Attrs, pos: Pos, target: number) {
  for (let i = 0; i < 80; i++) {
    const c = ovrAt(a, pos);
    if (c === target) break;
    const st = target > c ? 1 : -1;
    for (const k of ATTRS) if (k !== 'ft' && k !== 'sta' && (k in POSW[pos] || Math.abs(target - c) > 5)) a[k] = clamp(a[k] + st);
  }
}

export function mainPos(s: string): Pos {
  const p = s.split('/')[0] as Pos;
  return (['PG', 'SG', 'SF', 'PF', 'C'] as Pos[]).includes(p) ? p : 'SF';
}

/** Prospecto del draft: nivel actual bajo, potencial según su ranking (el usuario solo ve un rango, según el scouting) */
export interface Prospect {
  p: Player;          // el jugador tal cual será (nivel y potencial reales)
  rank: number;       // ranking de los medios
  cls: string;        // Fr / So / Jr / Sr / Intl
  school: string;
  stats: number[];    // pts, reb, ast, blk, stl por 36 min
  scout: number;      // 0-100: cuánto lo ha observado el equipo del usuario
  wing: number;       // envergadura (pulgadas)
  vert: number;       // salto vertical (pulgadas)
  noise: [number, number]; // error de la evaluación (nivel, potencial)
  drafted?: { team: string; pk: number };
}

export function prospectFromRaw(id: number, r: RawProspect, year: number, rng: RNG): Prospect {
  const [rank, name, posS, school, ht, wt, cls, ageY, pts, reb, ast, blk, stl] = r;
  const pos = mainPos(posS);
  const [fn, ln] = splitName(name);
  // el ranking manda, con algo de azar: no todos los número 1 son buenos ni todos los segundas rondas son malos
  const potT = Math.round(clamp(90.5 - 3.2 * Math.sqrt(rank) + rng.gauss() * 3.5 - Math.max(0, ageY - 21) * 1.5, 55, 99));
  const ovrT = Math.round(clamp(potT - 13 - (22 - Math.min(22, ageY)) * 2.4 + rng.gauss() * 2.5, 45, potT));
  return makeProspect(id, fn, ln, pos, Math.floor(ageY), ht, wt, school.includes(' ') && cls === 'Intl' ? countryOf(school) : (cls === 'Intl' ? countryOf(school) : 'US'), school, cls, rank, [pts, reb, ast, blk, stl], ovrT, potT, year, rng);
}
function countryOf(school: string): string {
  const m: Record<string, string> = { Baskonia: 'RS', 'Nanterre 92': 'FR', 'SE Melbourne': 'AU', 'Élan Chalon': 'FR', 'Cedevita Olimpija': 'FR', 'Mega Basket': 'RS', 'Paris Basketball': 'SN' };
  return m[school] ?? 'FR';
}

function makeProspect(id: number, fn: string, ln: string, pos: Pos, ageY: number, ht: number, wt: number, country: string, school: string, cls: string, rank: number,
  stats: number[], ovr: number, pot: number, year: number, rng: RNG): Prospect {
  const a = { ...POS_PROFILE[pos] };
  for (const k of ATTRS) a[k] = clamp(a[k] + Math.round(rng.gauss() * 6));
  // estadísticas universitarias → perfil
  if (stats.length) {
    a.pas = clamp(a.pas + (stats[2] - 3) * 3); a.reb = clamp(a.reb + (stats[1] - 7) * 2.5); a.blk = clamp(a.blk + (stats[3] - 1) * 7);
    a.stl = clamp(a.stl + (stats[4] - 1.3) * 7); a.ins = clamp(a.ins + (stats[0] - 17) * 0.8);
  }
  a.ath = clamp(a.ath + Math.round((pot - 75) * 0.25));
  fitAttrs(a, pos, ovr);
  const t = { ...POS_TEND[pos] };
  const p: Player = {
    id, fn, ln, pos, born: year - ageY, ht, wt, country, college: school, a, t, ovr: ovrAt(a, pos), pot, team: null, contract: null, bird: 0, num: '',
    inj: null, st: emptyLine(), po: emptyLine(), hist: [], draft: null, exp: 0, mood: 70, dev: Math.round(rng.gauss() * 1.3), awards: [], energy: 100,
  };
  return { p, rank, cls, school, stats, scout: 0, wing: ht + Math.round(rng.range(-1, 6)), vert: Math.round(rng.range(27, 40) + (a.ath - 70) * 0.2),
    noise: [Math.round(rng.gauss() * 4), Math.round(rng.gauss() * 6)] };
}

/** Clase de draft generada (para los años en que no hay big board real) */
export function genProspects(firstId: number, year: number, n: number, rng: RNG): Prospect[] {
  const out: Prospect[] = [];
  for (let i = 0; i < n; i++) {
    const pool = rng.weighted(NAME_POOLS, x => x.w);
    const pos = rng.pick(['PG', 'SG', 'SF', 'PF', 'C'] as Pos[]);
    const ageY = pool.country === 'US' ? rng.pick([19, 19, 19, 20, 20, 21, 22]) : rng.pick([18, 19, 19, 20, 21]);
    const ht = { PG: 75, SG: 77, SF: 79, PF: 81, C: 83 }[pos] + Math.round(rng.gauss() * 1.6);
    const wt = 175 + (ht - 72) * 7 + rng.int(25);
    const school = rng.pick(pool.school);
    const cls = pool.country === 'US' ? ['Fr', 'So', 'Jr', 'Sr'][Math.min(3, ageY - 19)] : 'Intl';
    const rank = i + 1;
    const potT = Math.round(clamp(90 - 3.2 * Math.sqrt(rank) + rng.gauss() * 4 - Math.max(0, ageY - 21) * 1.5, 52, 99));
    const ovrT = Math.round(clamp(potT - 13 - (22 - Math.min(22, ageY)) * 2.4 + rng.gauss() * 2.5, 44, potT));
    const stats = [Math.round(rng.range(9, 24) * 10) / 10, Math.round(rng.range(3, 12) * 10) / 10, Math.round(rng.range(1, 7) * 10) / 10, Math.round(rng.range(0, 3) * 10) / 10, Math.round(rng.range(0.5, 2.5) * 10) / 10];
    out.push(makeProspect(firstId + i, rng.pick(pool.first), rng.pick(pool.last), pos, ageY, ht, wt, pool.country, school, cls, rank, stats, ovrT, potT, year, rng));
  }
  return out;
}

/** Progresión de fin de temporada (edad, potencial, ética de trabajo, minutos jugados) */
export function progress(p: Player, year: number, rng: RNG): number {
  const ag = age(p, year);
  const base = ag <= 19 ? 3.1 : ag <= 20 ? 2.9 : ag <= 21 ? 2.6 : ag <= 22 ? 2.2 : ag <= 23 ? 1.7 : ag <= 24 ? 1.2 : ag <= 25 ? 0.8 : ag <= 26 ? 0.4 : ag <= 27 ? 0 : ag <= 28 ? -0.3 : ag <= 29 ? -0.9 : ag <= 30 ? -1.5 : ag <= 31 ? -2.1 : ag <= 32 ? -2.8 : ag <= 33 ? -3.6 : ag <= 34 ? -4.4 : -5.5;
  const gap = p.pot - p.ovr;
  let d = base > 0 ? Math.max(0, Math.min(base + gap * 0.06, gap * 0.85)) : base;
  d += p.dev * 0.4 + rng.gauss() * 1.3;
  // nadie pasa mucho su techo: el potencial es un límite (con alguna sorpresa)
  if (ag < 27 && p.ovr + d > p.pot) d = Math.max(Math.min(d, 1), p.pot - p.ovr + (rng.chance(0.12) ? 2 : 0));
  if (p.st.min > 1500 && ag < 26) d += 0.6; // jugar ayuda a crecer
  const before = p.ovr;
  for (const k of ATTRS) {
    let dk = d;
    if (ag >= 30 && (k === 'ath' || k === 'sta')) dk -= 1.2; // lo físico se va primero
    if (ag >= 28 && (k === 'iq' || k === 'three' || k === 'ft')) dk += 0.4; // la experiencia y el tiro duran más
    p.a[k] = clamp(Math.round(p.a[k] + dk + rng.gauss() * 1.1));
  }
  p.ovr = calcOvr(p);
  // el potencial se recalcula: los jóvenes pueden sorprender (o estancarse)
  if (ag < 27) p.pot = Math.max(p.ovr, Math.min(99, Math.round(p.pot + rng.gauss() * 1.6 - 0.3)));
  else p.pot = p.ovr;
  return p.ovr - before;
}

// ---------- dinero y valor ----------
/** Lo que vale un jugador en el mercado (M$ por temporada) según su nivel */
export function worth(ovr: number): number {
  if (ovr <= 62) return 1.3;
  return Math.min(62, 1.3 + 60 * Math.pow((ovr - 62) / 34, 1.5));
}
/** Nivel "efectivo" para la IA: los jóvenes valen por lo que pueden llegar a ser; los veteranos, por lo que les queda */
export function effOvr(p: Player, year: number): number {
  const ag = age(p, year);
  const w = ag <= 21 ? 0.55 : ag <= 23 ? 0.4 : ag <= 25 ? 0.22 : ag <= 26 ? 0.1 : 0;
  let e = p.ovr + (p.pot - p.ovr) * w;
  if (ag >= 32) e -= (ag - 31) * 1.6;
  return e;
}
/** Valor de intercambio (puntos): crece fuerte con el nivel; un contrato caro resta */
export function tradeValue(p: Player, year: number): number {
  const e = effOvr(p, year);
  let v = Math.pow(1.2, e - 70);
  if (p.contract) {
    const left = p.contract.sal.length - Math.max(0, year - p.contract.start);
    const sal = salaryOf(p, year);
    const diff = worth(p.ovr) - sal;
    v += diff * (diff > 0 ? 0.05 : 0.1) * Math.min(4, Math.max(1, left));
  }
  if (p.inj && p.inj.games > 30) v *= 0.7;
  return Math.max(0.02, v);
}
export function salaryOf(p: Player, year: number): number {
  if (!p.contract) return 0;
  const i = year - p.contract.start;
  return p.contract.sal[i] ?? 0;
}
export function yearsLeft(p: Player, year: number): number {
  if (!p.contract) return 0;
  return Math.max(0, p.contract.sal.length - (year - p.contract.start));
}
