// Cancha 2D animada (canvas): parquet, pintura con los colores del local, jugadores con su número y la pelota con su parábola

import type { GEvent } from '../sim/engine';

export interface CourtTeam { c1: string; c2: string; abbr: string; nums: Record<number, string>; logo?: string }
interface Pt { x: number; y: number }
type Ball = { kind: 'hold'; pid: number | null } | { kind: 'fly'; from: Pt; to: Pt; arc: number; miss?: boolean; fromPid?: number | null; toPid?: number | null };
interface Stage { end: number; to: Map<number, Pt>; ball: Ball }

const L = 94, W = 50;          // pies
const RIM = 5.25;              // distancia del aro a la línea de fondo
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function textColor(hex: string) {
  const c = hex.replace('#', ''); const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#111' : '#fff';
}

export class Court {
  cv: HTMLCanvasElement; ctx: CanvasRenderingContext2D;
  teams: [CourtTeam, CourtTeam];
  lineups: number[][] = [[], []];
  pos = new Map<number, Pt>(); from = new Map<number, Pt>(); to = new Map<number, Pt>();
  ball: Pt = { x: L / 2, y: W / 2 }; ballFrom: Pt = { x: L / 2, y: W / 2 }; ballTo: Pt = { x: L / 2, y: W / 2 };
  arc = 0; holder: number | null = null;
  t0 = 0; dur = 1; ev: GEvent | null = null; flash: { text: string; color: string; t: number; x: number; y: number } | null = null;
  scale = 10; ox = 0; oy = 0; raf = 0; floor: HTMLCanvasElement | null = null;
  q = 1; logo: HTMLImageElement | null = null;

  constructor(cv: HTMLCanvasElement, home: CourtTeam, away: CourtTeam) {
    this.cv = cv; this.ctx = cv.getContext('2d')!; this.teams = [home, away];
    if (home.logo) { const im = new Image(); im.onload = () => { this.logo = im; this.floor = null; }; im.src = home.logo; }
    this.resize();
    const loop = () => { this.draw(); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }
  destroy() { cancelAnimationFrame(this.raf); }

  resize() {
    const r = this.cv.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.width = Math.max(300, r.width) * dpr; this.cv.height = Math.max(160, r.height) * dpr;
    this.scale = Math.min(this.cv.width / (L + 4), this.cv.height / (W + 4));
    this.ox = (this.cv.width - L * this.scale) / 2; this.oy = (this.cv.height - W * this.scale) / 2;
    this.floor = null;
  }
  X(x: number) { return this.ox + x * this.scale; }
  Y(y: number) { return this.oy + y * this.scale; }

  /** aro al que ataca un equipo en este período (el local ataca a la derecha en la primera mitad) */
  basket(team: number): Pt { const right = (team === 0) === (this.q <= 2 || this.q >= 5); return { x: right ? L - RIM : RIM, y: W / 2 }; }
  dir(team: number) { return this.basket(team).x > L / 2 ? 1 : -1; }

  setLineups(l: number[][]) {
    this.lineups = l.map(x => x.slice());
    const first = this.pos.size === 0;
    for (let t = 0; t < 2; t++) this.lineups[t].forEach((id, i) => { if (!this.pos.has(id)) this.pos.set(id, first ? { x: L / 2 - (t === 0 ? 1 : -1) * (i === 4 ? 1.5 : 6 + i * 2.5), y: W / 2 + (i === 4 ? 0 : (i - 1.5) * 8) } : { x: L / 2 + (t ? 3 : -3), y: W + 1.5 }); });
  }

  /** posiciones de ataque (por puesto) y la defensa pegada a su hombre */
  formation(off: number, overrides: Record<number, Pt> = {}) {
    const B = this.basket(off), d = this.dir(off);
    const spots: Pt[] = [
      { x: B.x - d * 25, y: W / 2 + 2 },        // base: arriba
      { x: B.x - d * 19, y: W / 2 + 17 },       // escolta: ala derecha
      { x: B.x - d * 3, y: W / 2 - 21 },        // alero: esquina
      { x: B.x - d * 15, y: W / 2 - 8 },        // ala-pívot: codo
      { x: B.x - d * 6, y: W / 2 + 7 },         // pívot: poste bajo
    ];
    const target = new Map<number, Pt>();
    this.lineups[off].forEach((id, i) => target.set(id, overrides[id] ?? spots[i] ?? spots[0]));
    const def = 1 - off;
    this.lineups[def].forEach((id, i) => {
      const man = target.get(this.lineups[off][i]) ?? spots[i];
      const o = overrides[id];
      target.set(id, o ?? { x: lerp(man.x, B.x, 0.28), y: lerp(man.y, B.y, 0.28) });
    });
    return target;
  }
  transitionTo(off: number, handler?: number | null) {
    // contraataque: el que lleva la pelota va por el centro, dos corren por las bandas y el resto llega atrás;
    // la defensa repliega: dos llegan a cubrir el aro y los demás corren detrás de la jugada
    const B = this.basket(off), d = this.dir(off);
    const target = new Map<number, Pt>();
    const offIds = this.lineups[off].slice(); const h = handler != null && offIds.includes(handler) ? handler : offIds[0];
    const order = [h, ...offIds.filter(id => id !== h)];
    const oSpots: Pt[] = [{ x: B.x - d * 16, y: W / 2 }, { x: B.x - d * 8, y: W / 2 - 17 }, { x: B.x - d * 8, y: W / 2 + 17 }, { x: B.x - d * 30, y: W / 2 - 8 }, { x: B.x - d * 40, y: W / 2 + 6 }];
    order.forEach((id, i) => target.set(id, oSpots[i]));
    const defIds = this.lineups[1 - off];
    const dSpots: Pt[] = [{ x: B.x - d * 5, y: W / 2 + 2 }, { x: B.x - d * 11, y: W / 2 - 6 }, { x: B.x - d * 22, y: W / 2 + 9 }, { x: B.x - d * 33, y: W / 2 - 4 }, { x: B.x - d * 44, y: W / 2 + 12 }];
    // los defensores más cercanos al aro propio son los que alcanzan a llegar
    const sorted = defIds.slice().sort((a, b) => Math.abs((this.pos.get(a)?.x ?? L / 2) - B.x) - Math.abs((this.pos.get(b)?.x ?? L / 2) - B.x));
    sorted.forEach((id, i) => target.set(id, dSpots[i]));
    return target;
  }

  /** Etapas de la animación de un evento: cada una lleva a los jugadores a sus posiciones y mueve la pelota */
  stages: Stage[] = []; startPos = new Map<number, Pt>(); off = -1; fastBreak = false; total = 1;
  holderPos(id: number | null | undefined, m: Map<number, Pt>): Pt { const p = id != null ? m.get(id) : undefined; return p ? { x: p.x + 0.9, y: p.y - 0.6 } : { ...this.ball }; }

  /** ¿Este evento abre una posesión nueva para el equipo `team`? */
  setUp = false; // el equipo en ataque ya está armado en media cancha
  isNewPoss(e: GEvent) { return (e.kind === 'shot' || e.kind === 'to') && (this.off !== e.team || !this.setUp); }

  /** Movimiento sin balón: cortes y bloqueos alrededor de la formación */
  private jitter(base: Map<number, Pt>, off: number, keep: (number | null | undefined)[]) {
    const m = new Map(base); const B = this.basket(off);
    this.lineups[off].forEach((id, i) => {
      if (keep.includes(id)) return; const p = base.get(id); if (!p) return;
      const nx = Math.max(2, Math.min(L - 2, p.x + (Math.random() - 0.5) * 8)), ny = Math.max(2, Math.min(W - 2, p.y + (Math.random() - 0.5) * 9));
      m.set(id, { x: nx, y: ny });
      const dfd = this.lineups[1 - off][i]; if (dfd != null) m.set(dfd, { x: lerp(nx, B.x, 0.25), y: lerp(ny, B.y, 0.25) });
    });
    return m;
  }

  /** Planifica la animación de un evento y devuelve su duración en segundos (a velocidad 1×) */
  play(e: GEvent, speed: number): number {
    this.ev = e; this.t0 = performance.now(); this.q = e.q;
    if (e.lineups) this.setLineups(e.lineups);
    this.startPos = new Map([...this.pos].map(([k, v]) => [k, { ...v }]));
    const off = e.team; const B = this.basket(off); const d = this.dir(off);
    let cur = new Map(this.pos);
    for (const ids of this.lineups) for (const id of ids) if (!cur.has(id)) cur.set(id, { x: L / 2, y: W + 1.5 });
    const st: { t: number; to: Map<number, Pt>; ball: Ball }[] = [];
    let holder: number | null = this.holder != null && this.lineups.flat().includes(this.holder) ? this.holder : null;
    let ballAt: Pt = { ...this.ball };
    const SPEED = 23; // pies por segundo: velocidad máxima de carrera de un jugador
    const add = (t: number, to: Map<number, Pt>, ball: Ball) => {
      let far = 0; for (const [id, p] of to) { const q = cur.get(id); if (q) far = Math.max(far, Math.hypot(p.x - q.x, p.y - q.y)); }
      t = Math.max(t, far / SPEED);
      st.push({ t, to, ball }); cur = to; if (ball.kind === 'hold') { holder = ball.pid; ballAt = this.holderPos(ball.pid, to); } else { holder = null; ballAt = { ...ball.to }; } };
    const hold = (pid: number | null | undefined): Ball => ({ kind: 'hold', pid: pid ?? null });
    const fly = (from: Pt, to: Pt, arc: number, miss = false, fromPid: number | null = null, toPid: number | null = null): Ball => ({ kind: 'fly', from, to, arc, miss, fromPid, toPid });
    /** pase de quien tiene la pelota a `to` (que llega a `dest`) */
    const pass = (to: number, dest: Map<number, Pt>, t = 0.55) => add(t, dest, fly(holder != null ? this.holderPos(holder, cur) : { ...ballAt }, this.holderPos(to, dest), 1.1, false, holder, to));
    const newPoss = this.isNewPoss(e);
    const mine = (id: number | null) => id != null && this.lineups[off].includes(id);
    const pg = this.lineups[off][0];
    /** subir la pelota: saque si hace falta y transición hasta la media cancha de ataque */
    const bringUp = () => {
      if (this.fastBreak) {
        const h = mine(holder) ? holder! : pg;
        const run = this.transitionTo(off, mine(holder) ? holder : pg);
        if (!mine(holder)) { const mid = new Map(cur); for (const [id, p] of run) { const c = cur.get(id) ?? p; mid.set(id, { x: lerp(c.x, p.x, 0.3), y: lerp(c.y, p.y, 0.3) }); } pass(h, mid, 0.5); }
        add(1.2, run, hold(h));
        return;
      }
      if (!mine(holder)) {
        // saque de fondo tras canasta o pelota suelta: el base la recibe y arranca
        const start = new Map(cur); const P = start.get(pg); const back = this.basket(1 - off);
        start.set(pg, { x: lerp(P?.x ?? L / 2, back.x - this.dir(1 - off) * -10, 0.5), y: W / 2 + 6 });
        pass(pg, start, 0.6);
      }
      add(1.7, this.formation(off), hold(holder ?? pg));
    };
    const wasNew = newPoss;
    switch (e.kind) {
      case 'shot': {
        const a = (e.ang ?? 0) * Math.PI / 180; const r = e.dist ?? 10;
        const at = (rr: number) => ({ x: B.x - d * Math.cos(a) * rr, y: Math.max(2, Math.min(W - 2, B.y + Math.sin(a) * rr)) });
        const spot = at(r); const shooter = e.pid ?? pg; const assist = e.pid2 ?? null;
        const dfdOf = (id: number) => this.lineups[1 - off][this.lineups[off].indexOf(id)];
        const guard = (m: Map<number, Pt>, id: number, p: Pt, k = 0.22) => { const dd = dfdOf(id); if (dd != null) m.set(dd, { x: lerp(p.x, B.x, k), y: lerp(p.y, B.y, k) }); return m; };
        if (newPoss) bringUp();
        const fast = this.fastBreak && newPoss;
        if (!mine(holder)) holder = pg;
        // circulación: pases entre compañeros antes de la jugada final
        if (!fast) {
          const n = e.shot === 'three' ? 1 + Math.floor(Math.random() * 3) : e.shot === 'mid' ? 1 + Math.floor(Math.random() * 2) : Math.floor(Math.random() * 3);
          for (let i = 0; i < n; i++) {
            const opts = this.lineups[off].filter(id => id !== holder && id !== shooter);
            const to = opts[Math.floor(Math.random() * opts.length)]; if (to == null) break;
            pass(to, this.jitter(cur, off, [to]));
          }
        }
        const finalPasser = assist != null && mine(assist) ? assist : null;
        if (finalPasser != null && holder !== finalPasser && holder !== shooter) pass(finalPasser, this.jitter(cur, off, [finalPasser]));
        if (e.shot === 'rim' || e.shot === 'dunk') {
          const near = at(Math.min(r, 3));
          if (finalPasser != null && holder !== shooter) {
            // corte al aro: recibe el pase ya cerca del canasto
            const cut = guard(new Map(cur), shooter, near, 0.1); cut.set(shooter, near);
            pass(shooter, cut, 0.8);
          } else {
            // penetración: recibe en el perímetro y entra botando
            const catchP = at(fast ? 12 : 19);
            if (holder !== shooter) { const m = guard(new Map(cur), shooter, catchP); m.set(shooter, catchP); pass(shooter, m, 0.55); }
            const drive = guard(new Map(cur), shooter, near, 0.05); drive.set(shooter, near);
            add(fast ? 0.6 : 0.9, drive, hold(shooter));
          }
        } else if (e.shot === 'mid') {
          // recibe un poco más afuera y lanza tras uno o dos botes
          const catchP = at(r + 5);
          if (holder !== shooter) { const m = guard(new Map(cur), shooter, catchP); m.set(shooter, catchP); pass(shooter, m, 0.55); }
          const pull = guard(new Map(cur), shooter, spot, 0.15); pull.set(shooter, spot);
          add(0.5, pull, hold(shooter));
        } else {
          const m = guard(new Map(cur), shooter, spot, 0.18); m.set(shooter, spot);
          if (holder !== shooter) pass(shooter, m, 0.6); else add(0.5, m, hold(shooter));
        }
        const from = this.holderPos(shooter, cur);
        add(e.shot === 'dunk' ? 0.45 : r > 20 ? 0.95 : r > 8 ? 0.8 : 0.55, cur, fly(from, { x: B.x, y: B.y }, e.shot === 'dunk' ? 1.2 : r > 20 ? 7 : r > 8 ? 5 : 2.5, !e.made, shooter));
        if (e.made) this.flash = { text: e.shot === 'three' ? '+3' : '+2', color: this.teams[off].c1, t: 0, x: B.x - d * 7, y: B.y - 8 };
        this.off = off; this.fastBreak = false; this.setUp = true; void wasNew;
        break;
      }
      case 'reb': {
        const offR = e.text.startsWith('Rebote ofensivo');
        const att = offR ? e.team : 1 - e.team;
        const Bb = this.basket(att);
        const p2 = { x: Bb.x - this.dir(att) * (4 + Math.random() * 5), y: Bb.y + (Math.random() - 0.5) * 12 };
        // todos se acercan al aro a pelear el rebote (sin teletransportarse)
        const box = new Map(cur);
        for (const ids of this.lineups) for (const id of ids) { const p = cur.get(id); if (p) box.set(id, { x: lerp(p.x, Bb.x, 0.3), y: lerp(p.y, Bb.y, 0.3) }); }
        if (e.pid != null) box.set(e.pid, { x: p2.x - 0.9, y: p2.y + 0.6 });
        add(0.9, box, fly({ x: Bb.x, y: Bb.y }, { ...p2 }, 3, false, null, e.pid ?? null));
        add(0.3, box, hold(e.pid));
        this.setUp = offR && this.setUp; this.off = e.team; this.fastBreak = !!e.fb;
        break;
      }
      case 'to': {
        const steal = e.pid2 != null;
        if (newPoss) bringUp();
        if (!mine(holder)) holder = e.pid ?? pg;
        if (Math.random() < 0.6) { const opts = this.lineups[off].filter(id => id !== holder); const to = opts[Math.floor(Math.random() * opts.length)]; if (to != null) pass(to, this.jitter(cur, off, [to])); }
        if (steal) {
          const hp = this.holderPos(holder, cur); const m = new Map(cur); m.set(e.pid2!, { x: hp.x - 0.9, y: hp.y + 0.6 });
          add(0.5, m, hold(e.pid2));
        } else {
          const hp = this.holderPos(holder, cur);
          add(0.7, cur, fly(hp, { x: Math.max(3, Math.min(L - 3, hp.x - d * (4 + Math.random() * 6))), y: hp.y < W / 2 ? -0.6 : W + 0.6 }, 1));
        }
        this.off = 1 - off; this.fastBreak = steal; this.setUp = false;
        break;
      }
      case 'ft': {
        const ftl = { x: B.x - d * 15, y: W / 2 };
        const lane = new Map<number, Pt>(); const side = [-1, 1];
        this.lineups[off].forEach((id, i) => lane.set(id, id === e.pid ? ftl : { x: B.x - d * (i < 2 ? 22 : 7 + (i - 2) * 3), y: W / 2 + side[i % 2] * (i < 2 ? 12 : 8) }));
        this.lineups[1 - off].forEach((id, i) => lane.set(id, { x: B.x - d * (i < 2 ? 20 : 5 + i * 3), y: W / 2 + side[(i + 1) % 2] * (i < 2 ? 14 : 8) }));
        const first = !(this.ev0 && this.ev0.kind === 'ft' && this.ev0.pid === e.pid);
        if (first) { const near = this.holderPos(e.pid, lane); add(1.1, lane, holder != null && holder !== e.pid ? fly(this.holderPos(holder, cur), near, 1) : hold(e.pid)); }
        add(0.35, lane, hold(e.pid));
        add(0.75, lane, fly({ x: ftl.x + 0.9, y: ftl.y - 0.6 }, { x: B.x, y: B.y }, 4, !e.made, e.pid ?? null));
        if (e.made) this.flash = { text: '+1', color: this.teams[off].c1, t: 0, x: B.x - d * 7, y: B.y - 8 };
        this.off = off; this.fastBreak = false; this.setUp = true;
        break;
      }
      case 'period': case 'tip': {
        const jump = new Map<number, Pt>();
        this.lineups.forEach((ids, t) => ids.forEach((id, i) => jump.set(id, { x: L / 2 - (t === 0 ? 1 : -1) * (i === 4 ? 1.5 : 6 + i * 2.5), y: W / 2 + (i === 4 ? 0 : (i - 1.5) * 8) })));
        this.ball = { x: L / 2, y: W / 2 }; ballAt = { ...this.ball }; holder = null;
        add(e.kind === 'tip' ? 0.6 : 1.4, jump, fly({ x: L / 2, y: W / 2 }, { x: L / 2, y: W / 2 }, 0));
        if (e.kind === 'tip') add(0.7, jump, fly({ x: L / 2, y: W / 2 }, { x: L / 2 + this.dir(e.team) * 6, y: W / 2 }, 6));
        this.off = -1; this.fastBreak = false; this.setUp = false;
        break;
      }
      default: {
        const keep = new Map(cur);
        // en un cambio, el que entra toma el lugar del que sale
        if (e.kind === 'sub' && e.pid != null && e.pid2 != null) { const spot = cur.get(e.pid2); if (spot) keep.set(e.pid, { ...spot }); }
        add(e.kind === 'timeout' ? 1.2 : e.kind === 'sub' ? 0.5 : 0.7, keep, holder != null ? hold(holder) : fly({ ...ballAt }, { ...ballAt }, 0));
      }
    }
    this.ev0 = e;
    const total = st.reduce((a, x) => a + x.t, 0) || 0.5;
    let acc = 0;
    this.stages = st.map(x => { acc += x.t; return { end: acc / total, to: x.to, ball: x.ball }; });
    this.holder = holder;
    this.total = total;
    this.dur = Math.max(0.05, total / speed);
    return total;
  }
  ev0: GEvent | null = null;

  private bg() {
    const c = document.createElement('canvas'); c.width = this.cv.width; c.height = this.cv.height;
    const g = c.getContext('2d')!; const s = this.scale;
    const X = (x: number) => this.ox + x * s, Y = (y: number) => this.oy + y * s;
    g.fillStyle = '#0b0f17'; g.fillRect(0, 0, c.width, c.height);
    // parquet
    const grd = g.createLinearGradient(0, Y(0), 0, Y(W));
    grd.addColorStop(0, '#d9a066'); grd.addColorStop(0.5, '#e3ad74'); grd.addColorStop(1, '#cf955c');
    g.fillStyle = grd; g.fillRect(X(0), Y(0), L * s, W * s);
    for (let i = 0; i < W / 0.9; i++) { g.fillStyle = i % 2 ? 'rgba(120,70,30,0.06)' : 'rgba(255,255,255,0.04)'; g.fillRect(X(0), Y(i * 0.9), L * s, 0.9 * s); }
    for (let i = 0; i < 160; i++) { g.fillStyle = 'rgba(90,50,20,0.05)'; g.fillRect(X(Math.random() * L), Y(Math.floor(Math.random() * 55) * 0.9), (3 + Math.random() * 6) * s, 0.9 * s); }
    const home = this.teams[0];
    // pintura
    g.globalAlpha = 0.9; g.fillStyle = home.c1;
    g.fillRect(X(0), Y(W / 2 - 8), 19 * s, 16 * s); g.fillRect(X(L - 19), Y(W / 2 - 8), 19 * s, 16 * s);
    g.globalAlpha = 0.16; g.fillRect(X(0), Y(0), L * s, W * s); g.globalAlpha = 1;
    // líneas
    g.strokeStyle = 'rgba(255,255,255,0.92)'; g.lineWidth = Math.max(1.5, s * 0.17);
    g.strokeRect(X(0), Y(0), L * s, W * s);
    g.beginPath(); g.moveTo(X(L / 2), Y(0)); g.lineTo(X(L / 2), Y(W)); g.stroke();
    g.beginPath(); g.arc(X(L / 2), Y(W / 2), 6 * s, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(X(L / 2), Y(W / 2), 2 * s, 0, Math.PI * 2); g.stroke();
    for (const side of [0, 1]) {
      const bx = side ? L - RIM : RIM, d = side ? -1 : 1;
      const base = side ? L : 0;
      g.strokeRect(X(side ? L - 19 : 0), Y(W / 2 - 8), 19 * s, 16 * s);
      g.beginPath(); g.arc(X(base + d * 19), Y(W / 2), 6 * s, 0, Math.PI * 2); g.stroke();
      // triple: rectas de esquina a 22 pies y arco de 23,75
      const cy = 22, ang = Math.asin(cy / 23.75), dx = 23.75 * Math.cos(ang);
      g.beginPath(); g.moveTo(X(base), Y(W / 2 - cy)); g.lineTo(X(bx + d * dx), Y(W / 2 - cy));
      g.arc(X(bx), Y(W / 2), 23.75 * s, side ? Math.PI + ang : -ang, side ? Math.PI - ang : ang, side ? true : false);
      g.lineTo(X(base), Y(W / 2 + cy)); g.stroke();
      // semicírculo de no carga, tablero y aro
      g.beginPath(); g.arc(X(bx), Y(W / 2), 4 * s, side ? Math.PI / 2 : -Math.PI / 2, side ? -Math.PI / 2 : Math.PI / 2, false); g.stroke();
      g.strokeStyle = '#fff'; g.lineWidth = s * 0.35; g.beginPath(); g.moveTo(X(base + d * 4), Y(W / 2 - 3)); g.lineTo(X(base + d * 4), Y(W / 2 + 3)); g.stroke();
      g.strokeStyle = '#ff6a13'; g.lineWidth = s * 0.25; g.beginPath(); g.arc(X(bx), Y(W / 2), 0.75 * s, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.92)'; g.lineWidth = Math.max(1.5, s * 0.17);
    }
    // logo del local en el centro
    g.fillStyle = home.c1; g.beginPath(); g.arc(X(L / 2), Y(W / 2), 5.2 * s, 0, Math.PI * 2); g.fill();
    g.strokeStyle = home.c2; g.lineWidth = s * 0.5; g.stroke();
    if (this.logo) { const r = 4.3 * s; g.drawImage(this.logo, X(L / 2) - r, Y(W / 2) - r, r * 2, r * 2); }
    else { g.fillStyle = textColor(home.c1); g.font = `900 ${3.2 * s}px Oswald, Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(home.abbr, X(L / 2), Y(W / 2) + s * 0.2); }
    // nombres en las líneas de fondo
    g.save(); g.globalAlpha = 0.35; g.font = `800 ${2.4 * s}px Oswald, Impact, sans-serif`; g.fillStyle = '#fff';
    g.translate(X(1.6), Y(W / 2)); g.rotate(-Math.PI / 2); g.fillText(home.abbr, 0, 0); g.restore();
    g.save(); g.globalAlpha = 0.35; g.font = `800 ${2.4 * s}px Oswald, Impact, sans-serif`; g.fillStyle = '#fff';
    g.translate(X(L - 1.6), Y(W / 2)); g.rotate(Math.PI / 2); g.fillText(home.abbr, 0, 0); g.restore();
    this.floor = c;
  }

  draw() {
    const g = this.ctx; if (!this.floor) this.bg();
    g.drawImage(this.floor!, 0, 0);
    const s = this.scale; const now = performance.now();
    const k = Math.min(1, (now - this.t0) / (this.dur * 1000));
    // etapa actual
    let si = this.stages.findIndex(x => k <= x.end); if (si < 0) si = this.stages.length - 1;
    const stg = this.stages[si];
    const prevEnd = si > 0 ? this.stages[si - 1].end : 0;
    const lk = stg ? Math.min(1, Math.max(0, (k - prevEnd) / Math.max(0.001, stg.end - prevEnd))) : 1;
    const e = ease(lk);
    const fromMap = si > 0 ? this.stages[si - 1].to : this.startPos;
    if (stg) for (const [id, t] of stg.to) { const f = fromMap.get(id) ?? this.startPos.get(id) ?? t; this.pos.set(id, { x: lerp(f.x, t.x, e), y: lerp(f.y, t.y, e) }); }
    // jugador destacado: quien tiene la pelota (o la lanza / la recibe en un pase)
    const bb = stg?.ball;
    const hl = !bb ? null : bb.kind === 'hold' ? bb.pid : lk < 0.5 ? (bb.fromPid ?? bb.toPid ?? null) : (bb.toPid ?? (lk < 0.75 ? bb.fromPid ?? null : null));
    const wob = now / 600;
    for (let t = 0; t < 2; t++) {
      const tm = this.teams[t];
      for (const id of this.lineups[t]) {
        const p = this.pos.get(id); if (!p) continue;
        const jx = Math.sin(wob + id) * 0.22, jy = Math.cos(wob * 1.3 + id) * 0.22;
        const x = this.X(p.x + jx), y = this.Y(p.y + jy);
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(x + s * 0.3, y + s * 0.5, s * 1.35, s * 0.8, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = tm.c1; g.beginPath(); g.arc(x, y, s * 1.35, 0, Math.PI * 2); g.fill();
        g.lineWidth = s * 0.32; g.strokeStyle = tm.c2; g.stroke();
        if (hl === id) { g.lineWidth = s * 0.25; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(x, y, s * 2, 0, Math.PI * 2); g.stroke(); }
        g.fillStyle = textColor(tm.c1); g.font = `800 ${s * 1.3}px Oswald, Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(tm.nums[id] ?? '', x, y + s * 0.05);
      }
    }
    // pelota
    let bx = this.ball.x, by = this.ball.y, h = 0;
    const bl = stg?.ball;
    if (bl && bl.kind === 'hold') {
      const hp = bl.pid != null ? this.pos.get(bl.pid) : undefined;
      if (hp) { bx = hp.x + 0.9; by = hp.y - 0.6; }
      // dribleo: rebote suave
      h = Math.abs(Math.sin(now / 160)) * 0.6;
    } else if (bl && bl.kind === 'fly') {
      let tx = bl.to.x, ty = bl.to.y;
      if (bl.miss && lk > 0.85) { tx += Math.sin(now / 40) * 1.2; ty += Math.cos(now / 50) * 1.2; }
      bx = lerp(bl.from.x, tx, lk); by = lerp(bl.from.y, ty, lk); h = Math.sin(Math.PI * lk) * bl.arc;
    }
    this.ball = { x: bx, y: by };
    if (this.flash && !this.flash.t && si === this.stages.length - 1 && lk > 0.92) this.flash.t = now;
    const r = s * (0.55 + h * 0.06);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(this.X(bx) + h * s * 0.15, this.Y(by) + h * s * 0.25, s * 0.55, s * 0.35, 0, 0, Math.PI * 2); g.fill();
    const bg = g.createRadialGradient(this.X(bx) - r * 0.3, this.Y(by - h * 0.15) - r * 0.3, r * 0.1, this.X(bx), this.Y(by - h * 0.15), r);
    bg.addColorStop(0, '#ffb066'); bg.addColorStop(1, '#d4570f');
    g.fillStyle = bg; g.beginPath(); g.arc(this.X(bx), this.Y(by - h * 0.15), r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(40,15,0,0.6)'; g.lineWidth = Math.max(1, s * 0.08); g.beginPath(); g.moveTo(this.X(bx) - r, this.Y(by - h * 0.15)); g.lineTo(this.X(bx) + r, this.Y(by - h * 0.15)); g.stroke();
    // destello de puntos
    if (this.flash && this.flash.t && now - this.flash.t < 1400) {
      const f = this.flash; const a = 1 - (now - f.t) / 1400;
      g.globalAlpha = Math.max(0, a); g.fillStyle = '#fff'; g.font = `900 ${s * 4}px Oswald, Impact, sans-serif`; g.textAlign = 'center';
      g.strokeStyle = f.color; g.lineWidth = s * 0.6; g.strokeText(f.text, this.X(f.x), this.Y(f.y - (1 - a) * 4));
      g.fillText(f.text, this.X(f.x), this.Y(f.y - (1 - a) * 4)); g.globalAlpha = 1;
    }
  }
}

/** Carta de tiros (zona de los intentos) para el box score */
export function shotChart(cv: HTMLCanvasElement, shots: { dist: number; ang: number; made: boolean }[], color: string) {
  const g = cv.getContext('2d')!; const w = cv.width, h = cv.height; const s = w / 50;
  g.fillStyle = '#e3ad74'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2;
  const bx = w / 2, by = s * RIM;
  g.strokeRect(w / 2 - 8 * s, 0, 16 * s, 19 * s);
  const a0 = Math.acos(22 / 23.75);
  g.beginPath(); g.arc(bx, by, 23.75 * s, a0, Math.PI - a0); g.stroke();
  g.beginPath(); g.moveTo(w / 2 - 22 * s, 0); g.lineTo(w / 2 - 22 * s, by + Math.sqrt(23.75 ** 2 - 22 ** 2) * s); g.moveTo(w / 2 + 22 * s, 0); g.lineTo(w / 2 + 22 * s, by + Math.sqrt(23.75 ** 2 - 22 ** 2) * s); g.stroke();
  g.strokeStyle = '#ff6a13'; g.beginPath(); g.arc(bx, by, 0.75 * s, 0, Math.PI * 2); g.stroke();
  for (const sh of shots) {
    const a = sh.ang * Math.PI / 180; const x = bx + Math.sin(a) * sh.dist * s, y = by + Math.cos(a) * sh.dist * s;
    if (sh.made) { g.fillStyle = color; g.beginPath(); g.arc(x, y, s * 0.8, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
    else { g.strokeStyle = 'rgba(40,20,10,0.75)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - s * 0.6, y - s * 0.6); g.lineTo(x + s * 0.6, y + s * 0.6); g.moveTo(x + s * 0.6, y - s * 0.6); g.lineTo(x - s * 0.6, y + s * 0.6); g.stroke(); }
  }
}
