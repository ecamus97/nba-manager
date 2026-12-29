// Motor de partido: simulación posesión por posesión con ratings, tendencias, cansancio, faltas, rotaciones y tácticas.
// Genera eventos con ubicación en la cancha para la animación 2D y el jugada a jugada.

import { RNG } from './rng';
import { emptyLine, type Player, type Pos, type StatLine, type Tactics } from './types';
import { shortName } from './players';

export interface TeamIn {
  id: string; name: string; abbr: string; c1: string; c2: string;
  players: Player[];               // jugadores disponibles (sin lesionados)
  starters: number[];              // 5 ids, ordenados PG→C
  mins: Record<number, number>;    // minutos objetivo
  tactics: Tactics;
  coach: number;                   // 0..1 calidad del entrenador (rotaciones y tiempos muertos)
}

export type EvKind = 'period' | 'tip' | 'shot' | 'ft' | 'reb' | 'to' | 'foul' | 'sub' | 'timeout' | 'end' | 'inj';
export interface GEvent {
  t: number; q: number; clock: number; kind: EvKind; team: number; text: string; score: [number, number];
  pid?: number; pid2?: number;      // protagonista y secundario (asistente, defensor, rebotero)
  shot?: 'rim' | 'dunk' | 'mid' | 'three'; made?: boolean; pts?: number; blk?: number;
  dist?: number; ang?: number;      // ubicación del tiro respecto del aro (pies, grados)
  fb?: boolean;                     // contraataque
  lineups?: number[][];             // quién está en cancha (para la animación)
  big?: boolean;
}

export interface MatchResult {
  score: [number, number]; quarters: number[][]; ot: number;
  box: Map<number, StatLine>; starters: Set<number>; teamStats: TeamStats[];
  injuries: { pid: number; games: number; what: string }[];
}
export interface TeamStats { fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number; oreb: number; dreb: number; ast: number; stl: number; blk: number; tov: number; pf: number; fbPts: number; paintPts: number; benchPts: number; maxLead: number }
const emptyTS = (): TeamStats => ({ fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, fbPts: 0, paintPts: 0, benchPts: 0, maxLead: 0 });

const QLEN = 720, OTLEN = 300;
const GROUP: Record<Pos, number> = { PG: 0, SG: 0.8, SF: 2, PF: 3.2, C: 4 };

class Side {
  inp: TeamIn; on: Player[] = []; bench: Player[] = [];
  energy = new Map<number, number>(); secs = new Map<number, number>(); fouls = new Map<number, number>();
  out = new Set<number>(); // expulsados por faltas o lesionados
  tf = 0;        // faltas de equipo en el cuarto
  tos = 7;       // tiempos muertos
  run = 0;       // puntos seguidos del rival (para pedir tiempo)
  userCtl = false;
  constructor(inp: TeamIn) {
    this.inp = inp;
    for (const p of inp.players) { this.energy.set(p.id, Math.max(0.55, Math.min(1, p.energy / 100))); this.secs.set(p.id, 0); this.fouls.set(p.id, 0); }
  }
  byId(id: number) { return this.inp.players.find(p => p.id === id)!; }
}

export class Match {
  rng: RNG; s: [Side, Side];
  t = 0; q = 1; clock = QLEN; poss = 0; score: [number, number] = [0, 0];
  quarters: number[][] = [[0, 0]];
  events: GEvent[] = []; record: boolean;
  box = new Map<number, StatLine>(); starters = new Set<number>(); ts: [TeamStats, TeamStats] = [emptyTS(), emptyTS()];
  done = false; ot = 0; playoff: boolean; homeEdge: number;
  transition = false; injuries: { pid: number; games: number; what: string }[] = [];
  private firstPoss = 0; private started = false;

  constructor(home: TeamIn, away: TeamIn, seed: number, opts: { record?: boolean; playoff?: boolean; homeEdge?: number } = {}) {
    this.rng = new RNG(seed);
    this.s = [new Side(home), new Side(away)];
    this.record = !!opts.record; this.playoff = !!opts.playoff; this.homeEdge = opts.homeEdge ?? 1;
    for (const sd of this.s) for (const p of sd.inp.players) this.box.set(p.id, emptyLine());
    for (const sd of this.s) {
      const st = sd.inp.starters.map(id => sd.byId(id)).filter(Boolean);
      sd.on = this.orderLineup(st);
      sd.bench = sd.inp.players.filter(p => !st.includes(p));
      for (const p of sd.on) { this.starters.add(p.id); this.st(p).gs = 1; }
    }
  }

  st(p: Player) { return this.box.get(p.id)!; }
  name(p?: Player) { return p ? shortName(p) : '—'; }
  lineups() { return this.s.map(sd => sd.on.map(p => p.id)); }
  /** ordena el quinteto por puesto (para los emparejamientos defensivos y la animación) */
  orderLineup(ps: Player[]) { return ps.slice().sort((a, b) => GROUP[a.pos] - GROUP[b.pos]); }

  emit(kind: EvKind, team: number, text: string, extra: Partial<GEvent> = {}) {
    if (!this.record) return;
    this.events.push({ t: this.t, q: this.q, clock: Math.max(0, Math.round(this.clock)), kind, team, text, score: [this.score[0], this.score[1]], ...extra });
  }

  // ---------- control del usuario ----------
  userSub(team: number, outId: number, inId: number): boolean {
    const sd = this.s[team];
    const o = sd.on.find(p => p.id === outId), i = sd.bench.find(p => p.id === inId);
    if (!o || !i || sd.out.has(inId)) return false;
    this.swap(team, o, i); return true;
  }
  userTimeout(team: number): boolean {
    const sd = this.s[team]; if (sd.tos <= 0) return false;
    this.timeout(team, 'Tiempo muerto'); return true;
  }

  private swap(team: number, o: Player, i: Player) {
    const sd = this.s[team];
    sd.on = this.orderLineup(sd.on.map(p => (p === o ? i : p)));
    sd.bench = sd.bench.filter(p => p !== i).concat(o);
    this.emit('sub', team, `${sd.inp.abbr}: entra ${this.name(i)} por ${this.name(o)}`, { pid: i.id, pid2: o.id, lineups: this.lineups() });
  }
  private timeout(team: number, why: string) {
    const sd = this.s[team]; sd.tos--; sd.run = 0;
    for (const s of this.s) for (const p of s.on) s.energy.set(p.id, Math.min(1, (s.energy.get(p.id) ?? 1) + 0.04));
    this.emit('timeout', team, `${why}: ${sd.inp.name}`);
    this.rotate(0); this.rotate(1);
  }

  // ---------- simulación ----------
  simulate(): MatchResult { while (!this.done) this.step(); return this.result(); }

  result(): MatchResult {
    for (const sd of this.s) for (const p of sd.inp.players) { const b = this.st(p); b.min = Math.round((sd.secs.get(p.id) ?? 0) / 60 * 10) / 10; if (b.min > 0) b.gp = 1; }
    return { score: this.score, quarters: this.quarters, ot: this.ot, box: this.box, starters: this.starters, teamStats: this.ts, injuries: this.injuries };
  }

  /** Avanza una posesión (o un cambio de período). Devuelve los eventos nuevos. */
  step(): GEvent[] {
    const n0 = this.events.length;
    if (this.done) return [];
    if (!this.started) {
      this.started = true;
      this.emit('period', 0, 'Comienza el partido', { lineups: this.lineups() });
      // salto inicial: lo gana el más alto/atlético
      const c0 = this.s[0].on[4], c1 = this.s[1].on[4];
      const p0 = 0.5 + ((c0?.ht ?? 82) - (c1?.ht ?? 82)) * 0.04 + ((c0?.a.ath ?? 70) - (c1?.a.ath ?? 70)) * 0.005;
      this.poss = this.rng.chance(p0) ? 0 : 1; this.firstPoss = this.poss;
      this.emit('tip', this.poss, `Salto inicial: ${this.name(this.poss ? c1 : c0)} gana para ${this.s[this.poss].inp.abbr}`, { pid: (this.poss ? c1 : c0)?.id });
      return this.events.slice(n0);
    }
    if (this.clock <= 0.5) { this.endPeriod(); return this.events.slice(n0); }
    this.possession();
    return this.events.slice(n0);
  }

  private endPeriod() {
    const { s } = this;
    if (this.q >= 4 && this.score[0] !== this.score[1]) {
      this.done = true;
      this.emit('end', this.score[0] > this.score[1] ? 0 : 1, `Final: ${s[0].inp.abbr} ${this.score[0]} – ${this.score[1]} ${s[1].inp.abbr}`, { big: true });
      return;
    }
    this.q++;
    if (this.q > 4) this.ot++;
    this.clock = this.q > 4 ? OTLEN : QLEN;
    this.quarters.push([0, 0]);
    for (const sd of s) { sd.tf = 0; if (this.q === 3 || this.q === 5) sd.tos = Math.max(sd.tos, this.q === 5 ? 2 : 4); }
    // descanso entre cuartos
    for (const sd of s) for (const p of sd.inp.players) sd.energy.set(p.id, Math.min(1, (sd.energy.get(p.id) ?? 1) + (this.q === 3 ? 0.18 : 0.07)));
    // posesión alternada: 2.º y 3.er cuarto para el que perdió el salto, etc.
    this.poss = this.q === 2 || this.q === 3 ? 1 - this.firstPoss : this.firstPoss;
    if (this.q === 3 || this.q >= 5) for (let i = 0; i < 2; i++) this.startingFive(i);
    this.rotate(0); this.rotate(1);
    this.emit('period', this.poss, this.q > 4 ? `Comienza el alargue ${this.q - 4}` : `Comienza el ${this.q}.º cuarto`, { lineups: this.lineups() });
  }

  private startingFive(team: number) {
    const sd = this.s[team]; if (sd.userCtl) return;
    const want = sd.inp.starters.map(id => sd.byId(id)).filter(p => p && !sd.out.has(p.id));
    if (want.length < 5) return;
    sd.bench = sd.inp.players.filter(p => !want.includes(p));
    sd.on = this.orderLineup(want);
  }

  private remaining() { return this.q >= 4 ? this.clock : 9999; }

  /** Rotaciones del entrenador (en pelota muerta) */
  rotate(team: number) {
    const sd = this.s[team]; if (sd.userCtl && sd.on.length === 5 && sd.on.every(p => !sd.out.has(p.id))) return;
    const total = this.q > 4 ? 2880 + (this.q - 4) * OTLEN : 2880;
    const prog = Math.min(1, this.t / 2880);
    const diff = (this.score[team] - this.score[1 - team]);
    const late = this.q >= 4 && this.clock < 300;
    const close = Math.abs(diff) <= 10;
    const garbage = this.q === 4 && this.clock < 420 && Math.abs(diff) >= 22;
    const avail = (p: Player) => !sd.out.has(p.id) && (sd.fouls.get(p.id) ?? 0) < 6;
    const foulTrouble = (p: Player) => !late && (sd.fouls.get(p.id) ?? 0) >= Math.min(5, this.q + 1) && this.q <= 4;
    const target = (p: Player) => (sd.inp.mins[p.id] ?? 0) * 60;
    for (let k = 0; k < 2; k++) {
      // quién necesita salir
      let worst: Player | null = null, worstScore = 0;
      for (const p of sd.on) {
        const e = sd.energy.get(p.id) ?? 1, sec = sd.secs.get(p.id) ?? 0;
        let need = 0;
        if (!avail(p)) need = 99;
        else if (foulTrouble(p)) need = 5;
        else if (garbage && target(p) > 25 * 60) need = 4;
        else if (late && close && sd.inp.starters.includes(p.id)) need = -9; // los titulares cierran
        else {
          need = (0.78 - e) * 10 + (sec - target(p) * prog) / 180;
          if (target(p) === 0) need += 3;
        }
        if (need > worstScore) { worstScore = need; worst = p; }
      }
      if (!worst || worstScore < (0.4 - sd.inp.coach * 0.2)) break;
      // reemplazo: el más descansado y con minutos pendientes, mejor si es del mismo puesto
      let best: Player | null = null, bestScore = -99;
      for (const p of sd.bench) {
        if (!avail(p) || foulTrouble(p)) continue;
        const e = sd.energy.get(p.id) ?? 1, sec = sd.secs.get(p.id) ?? 0;
        const tgt = target(p);
        if (tgt === 0 && !garbage && worstScore < 50) continue;
        let sc = (e - 0.8) * 8 + (tgt * prog - sec) / 180 + p.ovr / 30 - Math.abs(GROUP[p.pos] - GROUP[worst.pos]) * 0.9;
        if (late && close && sd.inp.starters.includes(p.id)) sc += 6;
        if (garbage) sc += (tgt < 15 * 60 ? 4 : -4);
        if (sc > bestScore) { bestScore = sc; best = p; }
      }
      if (!best) break;
      if (bestScore < -3 && worstScore < 20) break;
      this.swap(team, worst, best);
      void total;
    }
  }

  /** si por lesiones o faltas quedan menos de 5, entra quien sea */
  private ensureFive(team: number) {
    const sd = this.s[team];
    while (sd.on.length < 5 && sd.bench.length) {
      const c = sd.bench.filter(p => !sd.out.has(p.id)).sort((a, b) => b.ovr - a.ovr)[0] ?? sd.bench[0];
      sd.bench = sd.bench.filter(p => p !== c); sd.on = this.orderLineup([...sd.on, c]);
    }
  }
  private drain(dt: number) {
    for (let i = 0; i < 2; i++) {
      const sd = this.s[i]; const press = sd.inp.tactics.press ? 1.25 : 1; const pace = sd.inp.tactics.pace === 'fast' ? 1.1 : sd.inp.tactics.pace === 'slow' ? 0.92 : 1;
      for (const p of sd.on) {
        sd.secs.set(p.id, (sd.secs.get(p.id) ?? 0) + dt);
        sd.energy.set(p.id, Math.max(0.3, (sd.energy.get(p.id) ?? 1) - dt * 0.00052 * (1.45 - p.a.sta / 100) * press * pace));
      }
      for (const p of sd.bench) sd.energy.set(p.id, Math.min(1, (sd.energy.get(p.id) ?? 1) + dt * 0.0011));
    }
  }

  private addPts(team: number, pts: number, p: Player) {
    this.score[team] += pts; this.quarters[this.quarters.length - 1][team] += pts;
    this.st(p).pts += pts;
    for (const x of this.s[team].on) this.st(x).pm += pts;
    for (const x of this.s[1 - team].on) this.st(x).pm -= pts;
    if (!this.starters.has(p.id)) this.ts[team].benchPts += pts;
    const lead = this.score[team] - this.score[1 - team]; if (lead > this.ts[team].maxLead) this.ts[team].maxLead = lead;
    this.s[1 - team].run += pts; this.s[team].run = 0;
  }

  private eff(sd: Side, p: Player) { const e = sd.energy.get(p.id) ?? 1; return 1 - (1 - e) * 0.45; }

  private possession() {
    const A = this.poss, D = 1 - A; const sa = this.s[A], sdf = this.s[D];
    this.ensureFive(A); this.ensureFive(D);
    const ta = sa.inp.tactics, td = sdf.inp.tactics;
    const fb = this.transition; this.transition = false;
    // duración de la posesión
    const paceA = ta.pace === 'fast' ? 14.2 : ta.pace === 'slow' ? 18.2 : 16.1;
    const paceD = td.pace === 'fast' ? 15.1 : td.pace === 'slow' ? 17.1 : 16.1;
    let dur = fb ? this.rng.range(4, 8) : Math.max(5, Math.min(23.5, (paceA * 0.65 + paceD * 0.35) + this.rng.gauss() * 4));
    // final de cuarto: se juega para el último tiro
    let last = false;
    if (this.clock <= 24 && this.clock <= dur + 3) { dur = Math.max(1, this.clock - this.rng.range(0, 2)); last = true; }
    // final apretado: el que va perdiendo hace falta a propósito
    const diff = this.score[D] - this.score[A];
    const intentional = this.q >= 4 && this.clock < 40 && diff < 0 && diff >= -6 && !last;
    if (intentional) dur = this.rng.range(2, 5);
    this.clock -= dur; this.t += dur; this.drain(dur);

    // si el que ataca va adelante por poco en el final, quema reloj
    if (this.q >= 4 && this.clock < 30 && this.score[A] > this.score[D] && !intentional) { /* posesión larga ya considerada */ }

    if (intentional) {
      const fouler = this.rng.pick(sdf.on);
      // fouls to the worst free-throw shooter on court when possible (simplificado: al que tiene la pelota)
      const target = this.rng.weighted(sa.on, p => (p.pos === 'PG' || p.pos === 'SG' ? 2 : 1));
      this.foul(D, fouler, target, 'falta intencional');
      this.freeThrows(A, target, 2);
      return;
    }

    // pérdida
    const handler = this.rng.weighted(sa.on, p => (p.t.usg + p.t.astp * 0.4) * (p.a.hand / 70));
    const defPress = td.press ? 0.02 : 0;
    const pTO = 0.128 + (handler.t.tov - 12) * 0.002 - (handler.a.hand - 70) * 0.0012 - (handler.a.iq - 70) * 0.0006
      + (avg(sdf.on, p => p.a.stl) - 55) * 0.0012 + defPress + (td.defense === 'zone' ? -0.008 : 0) - (fb ? 0.03 : 0);
    if (this.rng.chance(pTO)) {
      this.ts[A].tov++; this.st(handler).tov++;
      const steal = this.rng.chance(0.56 + defPress * 2);
      if (steal) {
        const stealer = this.rng.weighted(sdf.on, p => Math.pow(p.a.stl, 2.2) * this.eff(sdf, p));
        this.st(stealer).stl++; this.ts[D].stl++;
        this.transition = this.rng.chance(0.62);
        this.emit('to', A, `Robo de ${this.name(stealer)} a ${this.name(handler)}`, { pid: handler.id, pid2: stealer.id, fb: this.transition });
      } else {
        const off = this.rng.chance(0.18);
        if (off) { const sc = this.rng.pick(sa.on); this.st(sc).pf++; this.ts[A].pf++; sa.fouls.set(sc.id, (sa.fouls.get(sc.id) ?? 0) + 1); this.checkFoulOut(A, sc); }
        this.emit('to', A, off ? `Falta en ataque de ${this.name(handler)}` : this.rng.pick([`Pérdida de ${this.name(handler)}: pase malo`, `${this.name(handler)} la pierde por la línea`, `Violación de 24 segundos de ${sa.inp.abbr}`, `Pase interceptado a ${this.name(handler)}`]), { pid: handler.id });
        this.deadBall();
      }
      this.poss = D; return;
    }

    // falta personal antes del tiro (en bonus: tiros libres)
    if (this.rng.chance(0.09 + (td.press ? 0.02 : 0))) {
      const fouler = this.rng.weighted(sdf.on, p => 1.4 - p.a.iq / 100);
      const fouled = handler;
      this.foul(D, fouler, fouled, 'falta');
      if (sdf.tf >= 5) { this.freeThrows(A, fouled, 2); return; }
      this.deadBall();
      dur = 0; // sigue la misma posesión con nuevo reloj
    }

    this.shoot(A, fb, last, handler);
  }

  private shoot(A: number, fb: boolean, last: boolean, handler: Player, putback = false) {
    const D = 1 - A; const sa = this.s[A], sdf = this.s[D];
    const ta = sa.inp.tactics, td = sdf.inp.tactics;
    // quién tira: según su uso y su nivel
    const shooter = putback ? handler : this.rng.weighted(sa.on, p => p.t.usg * Math.pow(p.ovr / 70, 0.45) * this.eff(sa, p));
    // tipo de tiro
    let p3 = shooter.t.r3 * 1.1 * (ta.focus === 'outside' ? 1.18 : ta.focus === 'inside' ? 0.8 : 1) * (td.defense === 'zone' ? 1.1 : 1);
    if (fb) p3 *= 0.55; if (last) p3 *= 1.25; if (putback) p3 = 0.04;
    const isBig = shooter.pos === 'C' || shooter.pos === 'PF';
    let kind: 'rim' | 'mid' | 'three';
    if (this.rng.chance(Math.min(0.75, p3))) kind = 'three';
    else {
      const rimShare = Math.max(0.25, Math.min(0.88, 0.5 + (shooter.a.ins - shooter.a.mid) / 90 + (isBig ? 0.18 : 0) + (fb || putback ? 0.3 : 0) + (ta.focus === 'inside' ? 0.08 : 0)));
      kind = this.rng.chance(rimShare) ? 'rim' : 'mid';
    }
    // defensor (el de su puesto) y ayuda
    const slot = Math.max(0, sa.on.indexOf(shooter));
    const def = sdf.on[slot] ?? sdf.on[0];
    const help = sdf.on.filter(p => p !== def).reduce((m, p) => Math.max(m, p.a.inD), 40);
    const e = this.eff(sa, shooter), ed = this.eff(sdf, def);
    let pct: number;
    if (kind === 'rim') pct = 0.625 + (shooter.a.ins - 70) * 0.0042 + (shooter.a.ath - 70) * 0.0012 - (def.a.inD * ed - 70) * 0.0022 - (help - 70) * 0.0014 + (td.defense === 'zone' ? -0.025 : 0) + (fb ? 0.08 : 0);
    else if (kind === 'mid') pct = 0.415 + (shooter.a.mid - 70) * 0.0036 - (def.a.perD * ed - 70) * 0.0016;
    else pct = 0.347 + (shooter.a.three - 70) * 0.0037 - (def.a.perD * ed - 70) * 0.0012 + (td.defense === 'zone' ? 0.01 : 0) + (td.defense === 'switch' ? -0.006 : 0) - (last ? 0.06 : 0);
    pct = pct * (0.82 + 0.18 * e) + (A === 0 ? 0.024 * this.homeEdge : 0);
    // faltas en el tiro
    const pFoul = kind === 'rim' ? 0.2 * (0.6 + shooter.t.rft * 1.6) : kind === 'mid' ? 0.06 : 0.016;
    const fouled = this.rng.chance(pFoul);
    const made = this.rng.chance(fouled ? pct * 0.55 : pct);
    const pts = kind === 'three' ? 3 : 2;
    const dist = kind === 'rim' ? this.rng.range(0.5, 4.5) : kind === 'mid' ? this.rng.range(8, 21) : this.rng.range(23.5, 27.5);
    const ang = kind === 'three' && this.rng.chance(0.25) ? this.rng.pick([-88, 88]) + this.rng.range(-3, 3) : this.rng.range(-75, 75);
    const b = this.st(shooter); const T = this.ts[A];
    b.fga++; T.fga++; if (kind === 'three') { b.tpa++; T.tpa++; }
    const dunk = kind === 'rim' && (shooter.a.ath > 72 || isBig) && this.rng.chance(0.38);
    const shotLabel = kind === 'three' ? 'triple' : kind === 'mid' ? 'tiro de media distancia' : dunk ? 'volcada' : this.rng.pick(['bandeja', 'tiro en la pintura', 'bandeja a tablero', 'flotadora']);
    if (made) {
      b.fgm++; T.fgm++; if (kind === 'three') { b.tpm++; T.tpm++; }
      this.addPts(A, pts, shooter);
      if (kind === 'rim') T.paintPts += 2; if (fb) T.fbPts += pts;
      // asistencia
      let ast: Player | undefined;
      const pA = (kind === 'three' ? 0.82 : kind === 'mid' ? 0.47 : 0.56) * (putback ? 0.15 : 1) * (0.85 + avg(sa.on, p => p.a.pas) / 400);
      if (this.rng.chance(pA)) {
        const mates = sa.on.filter(p => p !== shooter);
        ast = this.rng.weighted(mates, p => Math.pow(p.t.astp + 4, 1.4) * (p.a.pas / 70));
        this.st(ast).ast++; T.ast++;
      }
      const and1 = fouled;
      this.emit('shot', A, `${this.name(shooter)} anota ${kind === 'three' ? 'un triple' : dunk ? 'una volcada' : 'una ' + shotLabel}${ast ? ` (asist. de ${this.name(ast)})` : ''}${and1 ? ' ¡y falta!' : ''}`,
        { pid: shooter.id, pid2: ast?.id, shot: dunk ? 'dunk' : kind, made: true, pts, dist, ang, fb, big: kind === 'three' && this.clock < 60 && this.q >= 4 && Math.abs(this.score[0] - this.score[1]) <= 3 });
      if (and1) { this.foul(D, def, shooter, 'falta en el tiro', true); this.freeThrows(A, shooter, 1); return; }
      this.deadBall();
      this.poss = D; return;
    }
    // fallado
    let blocker: Player | undefined;
    if (!fouled && kind !== 'three' && this.rng.chance(Math.max(0, (kind === 'rim' ? 0.36 : 0.1) + (def.a.blk - 55) * 0.005))) blocker = def;
    else if (!fouled && kind === 'rim' && this.rng.chance(0.03)) blocker = this.rng.weighted(sdf.on, p => Math.pow(p.a.blk, 2));
    if (blocker) { this.st(blocker).blk++; this.ts[D].blk++; }
    this.emit('shot', A, blocker ? `Tapón de ${this.name(blocker)} a ${this.name(shooter)}` : `${this.name(shooter)} falla ${kind === 'three' ? 'un triple' : 'un ' + (kind === 'mid' ? 'tiro de media distancia' : 'tiro cerca del aro')}`,
      { pid: shooter.id, pid2: blocker?.id, shot: kind, made: false, pts, dist, ang, blk: blocker?.id, fb });
    if (fouled) { this.foul(D, def, shooter, 'falta en el tiro', true); this.freeThrows(A, shooter, pts); return; }
    this.rebound(A, kind, last);
  }

  private rebound(A: number, kind: string, last: boolean) {
    const D = 1 - A; const sa = this.s[A], sdf = this.s[D];
    if (last && this.clock <= 0.5) { this.poss = D; return; }
    const ra = avg(sa.on, p => p.a.reb), rd = avg(sdf.on, p => p.a.reb);
    const pO = 0.255 + (ra - rd) * 0.006 + (sa.inp.tactics.crash ? 0.045 : 0) - (kind === 'three' ? 0.02 : 0) + (sdf.inp.tactics.defense === 'zone' ? 0.03 : 0);
    if (this.rng.chance(pO)) {
      const r = this.rng.weighted(sa.on, p => Math.pow(p.a.reb, 2.4) * this.eff(sa, p));
      this.st(r).oreb++; this.ts[A].oreb++;
      this.emit('reb', A, `Rebote ofensivo de ${this.name(r)}`, { pid: r.id });
      const dt = this.rng.range(2, 6); this.clock -= dt; this.t += dt; this.drain(dt);
      if (this.clock <= 0) { this.poss = D; return; }
      // segunda oportunidad: muchas veces tiro inmediato
      if (this.rng.chance(0.45) && (r.pos === 'C' || r.pos === 'PF' || this.rng.chance(0.3))) return this.shoot(A, false, false, r, true);
      return this.shoot(A, false, this.clock < 5, r);
    }
    const r = this.rng.weighted(sdf.on, p => Math.pow(p.a.reb, 2.2) * this.eff(sdf, p));
    this.st(r).dreb++; this.ts[D].dreb++;
    this.transition = this.rng.chance(0.16 + (sdf.inp.tactics.pace === 'fast' ? 0.08 : 0) + (sa.inp.tactics.crash ? 0.06 : 0));
    this.emit('reb', D, `Rebote de ${this.name(r)}`, { pid: r.id, fb: this.transition });
    this.poss = D;
  }

  private foul(team: number, fouler: Player, fouled: Player, what: string, shooting = false) {
    const sd = this.s[team];
    this.st(fouler).pf++; this.ts[team].pf++; sd.tf++;
    sd.fouls.set(fouler.id, (sd.fouls.get(fouler.id) ?? 0) + 1);
    this.emit('foul', team, `${what[0].toUpperCase() + what.slice(1)} de ${this.name(fouler)} sobre ${this.name(fouled)}${!shooting && sd.tf >= 5 ? ' (bonus)' : ''}`, { pid: fouler.id, pid2: fouled.id });
    this.checkFoulOut(team, fouler);
  }
  private checkFoulOut(team: number, p: Player) {
    const sd = this.s[team];
    if ((sd.fouls.get(p.id) ?? 0) >= 6) {
      sd.out.add(p.id);
      this.emit('foul', team, `${this.name(p)} queda eliminado por 6 faltas`, { pid: p.id });
      if (sd.on.includes(p)) { const sub = sd.bench.filter(x => !sd.out.has(x.id)).sort((a, b) => b.ovr - a.ovr)[0]; if (sub) this.swap(team, p, sub); }
    }
  }

  private freeThrows(A: number, p: Player, n: number) {
    const sa = this.s[A]; const b = this.st(p); const T = this.ts[A];
    const pct = Math.min(0.95, Math.max(0.35, p.a.ft / 100 * 0.97 + 0.02)) * (this.q >= 4 && this.clock < 120 ? 0.98 : 1);
    let madeN = 0;
    for (let i = 0; i < n; i++) {
      const m = this.rng.chance(pct); b.fta++; T.fta++;
      if (m) { b.ftm++; T.ftm++; madeN++; this.addPts(A, 1, p); }
      this.emit('ft', A, `${this.name(p)} ${m ? 'convierte' : 'falla'} el tiro libre ${i + 1} de ${n}`, { pid: p.id, made: m, pts: 1 });
    }
    // rotaciones durante los tiros libres
    this.rotate(0); this.rotate(1);
    if (this.rng.chance(1 - pct) && false) { /* rebote del último libre fallado: se resuelve abajo */ }
    const lastMissed = madeN < n && this.events.length && !this.events[this.events.length - 1].made;
    if (lastMissed && this.rng.chance(0.86)) { this.rebound(A, 'ft', false); return; }
    void sa;
    this.poss = 1 - A;
  }

  private deadBall() {
    // tiempos muertos del entrenador ante una racha del rival
    for (let i = 0; i < 2; i++) {
      const sd = this.s[i];
      if (!sd.userCtl && sd.run >= 9 && sd.tos > 1 && this.rng.chance(0.5 + sd.inp.coach * 0.4)) this.timeout(i, 'Tiempo muerto ante la racha rival');
    }
    this.rotate(0); this.rotate(1);
    // lesiones (raras)
    if (this.rng.chance(0.0028)) {
      const team = this.rng.int(2); const sd = this.s[team]; const p = this.rng.pick(sd.on);
      const r = this.rng.next();
      const games = r < 0.55 ? 1 + this.rng.int(4) : r < 0.85 ? 5 + this.rng.int(12) : r < 0.97 ? 18 + this.rng.int(25) : 45 + this.rng.int(40);
      const what = games <= 4 ? this.rng.pick(['esguince de tobillo', 'golpe en la rodilla', 'molestia en la espalda', 'dedo lesionado']) : games <= 16 ? this.rng.pick(['distensión en el isquiotibial', 'esguince de tobillo grado 2', 'molestia en la cadera', 'contusión ósea']) : games <= 43 ? this.rng.pick(['fractura en la mano', 'lesión en el aductor', 'esguince de rodilla']) : this.rng.pick(['rotura de menisco', 'fractura de pie', 'lesión de tendón']);
      this.injuries.push({ pid: p.id, games, what });
      sd.out.add(p.id);
      this.emit('inj', team, `🚑 ${this.name(p)} se retira lesionado (${what})`, { pid: p.id, big: games > 15 });
      const sub = sd.bench.filter(x => !sd.out.has(x.id)).sort((a, b) => b.ovr - a.ovr)[0];
      if (sub) this.swap(team, p, sub);
    }
  }
}

function avg<T>(a: T[], f: (x: T) => number) { return a.length ? a.reduce((s, x) => s + f(x), 0) / a.length : 0; }

/** Quinteto y minutos automáticos (para la IA o si el usuario no eligió) */
export function autoRotation(players: Player[], depth = 9): { starters: number[]; mins: Record<number, number> } {
  const av = players.slice().sort((a, b) => b.ovr - a.ovr);
  const starters: Player[] = [];
  const need = (pos: Pos[]) => av.find(p => !starters.includes(p) && pos.includes(p.pos));
  // al menos un base/escolta que maneje, un alero y un hombre grande
  for (const group of [['PG', 'SG'], ['C', 'PF'], ['SF', 'SG', 'PF']] as Pos[][]) { const p = need(group); if (p) starters.push(p); }
  for (const p of av) { if (starters.length >= 5) break; if (!starters.includes(p)) starters.push(p); }
  const ord = starters.slice().sort((a, b) => GROUP[a.pos] - GROUP[b.pos]);
  const mins: Record<number, number> = {};
  const bench = av.filter(p => !starters.includes(p));
  ord.forEach(p => (mins[p.id] = Math.round(30 + (p.ovr - 70) * 0.35)));
  bench.forEach((p, i) => (mins[p.id] = i < depth - 5 ? Math.round([24, 20, 17, 13, 9][i] ?? 8) : 0));
  // normaliza a 240 minutos
  let tot = Object.values(mins).reduce((a, b) => a + b, 0);
  const keys = Object.keys(mins).map(Number);
  for (let guard = 0; guard < 50 && tot !== 240; guard++) {
    const k = keys[guard % keys.length]; if (!mins[k]) continue;
    const d = tot > 240 ? -1 : 1; if (mins[k] + d >= 4 && mins[k] + d <= 40) { mins[k] += d; tot += d; }
  }
  for (const k of keys) mins[k] = Math.max(0, Math.min(40, mins[k]));
  return { starters: ord.map(p => p.id), mins };
}
