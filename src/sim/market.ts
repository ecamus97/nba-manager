// Reglas económicas (realistas simplificadas): tope salarial, impuesto de lujo, aprons, contratos, traspasos y agencia libre

import type { Player, Pick } from './types';
import { age, effOvr, salaryOf, tradeValue, worth, yearsLeft } from './players';

/** Cifras de 2026-27 (estimadas) que crecen un 5 % por temporada */
const BASE = { cap: 166.0, tax: 201.5, apron1: 209.5, apron2: 222.0, minPay: 149.4, mle: 14.8, tmle: 6.0, rookieMin: 1.27 };
export function capNums(year: number) {
  const g = Math.pow(1.05, Math.max(0, year - 2026));
  const r = (x: number) => Math.round(x * g * 10) / 10;
  return { cap: r(BASE.cap), tax: r(BASE.tax), apron1: r(BASE.apron1), apron2: r(BASE.apron2), minPay: r(BASE.minPay), mle: r(BASE.mle), tmle: r(BASE.tmle) };
}
/** Salario mínimo según años de experiencia */
export function minSalary(exp: number, year: number) {
  const t = [1.27, 2.05, 2.29, 2.37, 2.46, 2.66, 2.85, 3.05, 3.24, 3.32, 3.63];
  return Math.round(t[Math.min(10, Math.max(0, exp))] * Math.pow(1.05, Math.max(0, year - 2026)) * 100) / 100;
}
/** Máximo: 25 % del tope (0-6 años), 30 % (7-9), 35 % (10+) */
export function maxSalary(exp: number, year: number) {
  const pct = exp >= 10 ? 0.35 : exp >= 7 ? 0.3 : 0.25;
  return Math.round(capNums(year).cap * pct * 10) / 10;
}
/** Impuesto de lujo por tramos */
export function luxuryTax(payroll: number, year: number): number {
  const over = payroll - capNums(year).tax; if (over <= 0) return 0;
  let tax = 0, left = over, rate = 1.5, step = 0;
  while (left > 0) { const chunk = Math.min(5, left); tax += chunk * rate; left -= chunk; step++; rate = step === 1 ? 1.75 : step === 2 ? 2.5 : step === 3 ? 3.25 : rate + 0.5; }
  return Math.round(tax * 10) / 10;
}
/** Escala de novatos de primera ronda (4 años, +5 % anual) */
export function rookieScale(pk: number, year: number): number[] {
  const g = Math.pow(1.05, Math.max(0, year - 2027));
  const s1 = (2.9 + (13.8 - 2.9) * Math.pow((30 - Math.min(30, pk)) / 29, 2.2)) * g;
  return [0, 1, 2, 3].map(i => Math.round(s1 * Math.pow(1.05, i) * 100) / 100);
}

export function payroll(players: Player[], team: string, year: number): number {
  return Math.round(players.filter(p => p.team === team).reduce((s, p) => s + salaryOf(p, year), 0) * 10) / 10;
}

/** Lo que pide un jugador (por temporada) y cuántos años */
export function askingPrice(p: Player, year: number): { sal: number; years: number } {
  const ag = age(p, year);
  let sal = worth(effOvr(p, year) * 0.4 + p.ovr * 0.6);
  if (ag >= 33) sal *= 0.75; else if (ag >= 31) sal *= 0.9;
  if (p.inj && p.inj.games > 20) sal *= 0.8;
  sal = Math.min(maxSalary(p.exp, year), Math.max(minSalary(p.exp, year), sal));
  const years = ag >= 33 ? 1 : ag >= 30 ? 2 : sal > 25 ? 4 + (ag < 27 ? 1 : 0) : sal > 8 ? 3 : 2;
  return { sal: Math.round(sal * 10) / 10, years };
}
export const contractFrom = (sal: number, years: number, start: number) => ({ sal: Array.from({ length: years }, (_, i) => Math.round(sal * Math.pow(1.05, i) * 100) / 100), start });

// ---------- traspasos ----------
export interface TradeSide { team: string; players: Player[]; picks: Pick[] }

/** Valor de una selección del draft para la IA (según qué tan malo es el equipo dueño original y cuán lejos está) */
export function pickValue(pk: Pick, origStrength: number, year: number): number {
  const ahead = Math.max(0, pk.year - year - 1);
  // equipos débiles → pick alta
  const proj = Math.max(1, Math.min(30, Math.round(15 + (origStrength - 74) * 1.6)));
  const v1 = proj <= 3 ? 12 : proj <= 6 ? 8 : proj <= 10 ? 5.5 : proj <= 14 ? 3.8 : proj <= 20 ? 2.4 : 1.5;
  const v = pk.rd === 1 ? v1 : 0.35;
  return v * Math.pow(0.88, ahead) * (ahead >= 1 ? 1.1 : 1); // las futuras tienen la incertidumbre como atractivo
}

export interface TradeCheck { ok: boolean; why: string[] }
/** Reglas de salario: bajo el tope cualquier cosa que entre en el espacio; sobre el tope, hasta 125 % + 0,25 M; sobre el 2.º apron, no puede recibir más de lo que manda */
export function salaryRules(team: string, sendSal: number, recvSal: number, payrollNow: number, year: number): string | null {
  const c = capNums(year);
  const after = payrollNow - sendSal + recvSal;
  if (after <= c.cap) return null;
  if (recvSal <= sendSal) return null;
  if (payrollNow >= c.apron2 || after > c.apron2) return recvSal > sendSal ? 'Sobre el segundo apron: no puede recibir más salario del que envía' : null;
  if (after > c.apron1 && recvSal > sendSal * 1.1 + 0.25) return 'Sobre el primer apron: puede recibir hasta 110 % del salario que envía';
  if (recvSal > sendSal * 1.25 + 0.25) return 'Sobre el tope: puede recibir hasta 125 % + 0,25 M del salario que envía';
  return null;
}

/** Cuánto le gusta a la IA un traspaso (positivo = lo acepta). need: puestos que le faltan */
export function aiTradeScore(recv: { players: Player[]; picks: Pick[] }, send: { players: Player[]; picks: Pick[] }, year: number, strengthOf: (t: string) => number, rebuilding: boolean): number {
  const pv = (p: Player) => {
    let v = tradeValue(p, year);
    const ag = age(p, year);
    if (rebuilding) v *= ag <= 24 ? 1.25 : ag >= 30 ? 0.7 : 1; else v *= ag >= 31 && p.ovr >= 78 ? 1.1 : 1;
    return v;
  };
  const kv = (k: Pick) => pickValue(k, strengthOf(k.orig), year) * (rebuilding ? 1.3 : 0.85);
  const got = recv.players.reduce((s, p) => s + pv(p), 0) + recv.picks.reduce((s, k) => s + kv(k), 0);
  const gave = send.players.reduce((s, p) => s + pv(p), 0) + send.picks.reduce((s, k) => s + kv(k), 0);
  // la IA quiere ganar el traspaso por un margen y no se deja "inflar" con muchos jugadores menores
  const depthPenalty = Math.max(0, recv.players.length - send.players.length) * 0.4;
  return got - gave * 1.08 - depthPenalty;
}

export { yearsLeft };
