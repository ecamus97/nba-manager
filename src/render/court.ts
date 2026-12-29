// Cancha 2D animada (canvas): parquet, pintura con los colores del local, jugadores con su número y la pelota con su parábola

import type { GEvent } from '../sim/engine';

export interface CourtTeam { c1: string; c2: string; abbr: string; nums: Record<number, string>; logo?: string }
interface Pt { x: number; y: number }
type Ball = { kind: 'hold'; pid: number | null } | { kind: 'fly'; from: Pt; to: Pt; arc: number; miss?: boolean };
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
  t0 = 0; dur = 1; ev: GEvent | null = null; flash: { text: string; color: string; t: number } | null = null;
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
  transitionTo(off: number) {
    // contraataque: todos corren hacia el aro del que ataca
    const B = this.basket(off), d = this.dir(off);
    const target = new Map<number, Pt>();
    this.lineups[off].forEach((id, i) => target.set(id, { x: B.x - d * (6 + i * 5), y: W / 2 + (i - 2) * 7 }));
    this.lineups[1 - off].forEach((id, i) => target.set(id, { x: B.x - d * (10 + i * 6), y: W / 2 + (i - 2) * 6 }));
    return target;
  }

  /** Etapas de la animación de un evento: cada una lleva a los jugadores a sus posiciones y mueve la pelota */
  stages: Stage[] = []; startPos = new Map<number, Pt>(); off = -1;
  holderPos(id: number | null | undefined, m: Map<number, Pt>): Pt { const p = id != null ? m.get(id) : undefined; return p ? { x: p.x + 0.9, y: p.y - 0.6 } : { ...this.ball }; }

  /** ¿Este evento abre una posesión nueva para el equipo `team`? */
  isNewPoss(e: GEvent) { return (e.kind === 'shot' || e.kind === 'to') && this.off !== e.team; }

  play(e: GEvent, dur: number) {
    this.ev = e; this.dur = Math.max(0.05, dur); this.t0 = performance.now(); this.q = e.q;
    if (e.lineups) this.setLineups(e.lineups);
    this.startPos = new Map([...this.pos].map(([k, v]) => [k, { ...v }]));
    this.ballFrom = { ...this.ball };
    const off = e.team; const B = this.basket(off); const d = this.dir(off);
    const cur = new Map(this.pos);
    const hold = (pid: number | null | undefined): Ball => ({ kind: 'hold', pid: pid ?? null });
    const fly = (from: Pt, to: Pt, arc: number, miss = false): Ball => ({ kind: 'fly', from, to, arc, miss });
    const st: Stage[] = [];
    const newPoss = this.isNewPoss(e);
    switch (e.kind) {
      case 'shot': {
        const a = (e.ang ?? 0) * Math.PI / 180; const r = e.dist ?? 10;
        const spot = { x: B.x - d * Math.cos(a) * r, y: B.y + Math.sin(a) * r };
        const pg = this.lineups[off][0];
        const passer = e.pid2 ?? pg;
        if (newPoss) {
          // subir la pelota: todos a la media cancha de ataque, el base con el balón
          const setup = this.formation(off);
          st.push({ end: 0.42, to: setup, ball: hold(pg) });
        }
        const before = st.length ? st[st.length - 1].to : cur;
        const set2 = this.formation(off, e.pid != null ? { [e.pid]: spot } : {});
        if (e.pid != null) { const i = this.lineups[off].indexOf(e.pid); const dfd = this.lineups[1 - off][i]; if (dfd != null) set2.set(dfd, { x: lerp(spot.x, B.x, 0.15), y: lerp(spot.y, B.y, 0.15) }); }
        const from = passer !== e.pid ? this.holderPos(passer, before) : this.holderPos(e.pid, set2);
        st.push({ end: newPoss ? 0.66 : 0.4, to: set2, ball: passer !== e.pid && e.shot !== 'dunk' ? fly(from, { ...spot }, 1.2) : hold(e.pid) });
        st.push({ end: 1, to: set2, ball: fly({ ...spot }, { x: B.x, y: B.y }, e.shot === 'dunk' ? 1.2 : r > 20 ? 7 : r > 8 ? 5 : 2.5, !e.made) });
        if (e.made) this.flash = { text: e.shot === 'three' ? '+3' : '+2', color: this.teams[off].c1, t: 0 };
        this.off = off;
        break;
      }
      case 'reb': {
        const offR = e.text.startsWith('Rebote ofensivo');
        const att = offR ? e.team : 1 - e.team;
        const Bb = this.basket(att);
        const p2 = { x: Bb.x - this.dir(att) * (4 + Math.random() * 4), y: Bb.y + (Math.random() - 0.5) * 12 };
        const box = this.formation(att, e.pid != null ? { [e.pid]: p2 } : {});
        if (e.pid != null) box.set(e.pid, p2);
        st.push({ end: 0.55, to: box, ball: fly({ x: Bb.x, y: Bb.y }, { ...p2 }, 3) });
        st.push({ end: 1, to: e.fb ? this.transitionTo(e.team) : box, ball: hold(e.pid) });
        this.off = e.team;
        break;
      }
      case 'to': {
        const steal = e.pid2 != null;
        if (newPoss) st.push({ end: 0.4, to: this.formation(off), ball: hold(this.lineups[off][0]) });
        const t2 = steal ? this.transitionTo(1 - off) : this.formation(1 - off);
        st.push({ end: 1, to: t2, ball: steal ? hold(e.pid2) : fly(this.holderPos(e.pid ?? this.lineups[off][0], st.length ? st[0].to : cur), { x: L / 2 + (Math.random() - 0.5) * 30, y: Math.random() < 0.5 ? -0.5 : W + 0.5 }, 1) });
        this.off = 1 - off;
        break;
      }
      case 'ft': {
        const ftl = { x: B.x - d * 15, y: W / 2 };
        const lane = new Map<number, Pt>(); const side = [-1, 1];
        this.lineups[off].forEach((id, i) => lane.set(id, id === e.pid ? ftl : { x: B.x - d * (i < 2 ? 22 : 7 + (i - 2) * 3), y: W / 2 + side[i % 2] * (i < 2 ? 12 : 8) }));
        this.lineups[1 - off].forEach((id, i) => lane.set(id, { x: B.x - d * (i < 2 ? 20 : 5 + i * 3), y: W / 2 + side[(i + 1) % 2] * (i < 2 ? 14 : 8) }));
        st.push({ end: 0.45, to: lane, ball: hold(e.pid) });
        st.push({ end: 1, to: lane, ball: fly({ ...ftl }, { x: B.x, y: B.y }, 4, !e.made) });
        this.off = off;
        break;
      }
      case 'period': case 'tip': {
        const jump = new Map<number, Pt>();
        this.lineups.forEach((ids, t) => ids.forEach((id, i) => jump.set(id, { x: L / 2 - (t === 0 ? 1 : -1) * (i === 4 ? 1.5 : 6 + i * 2.5), y: W / 2 + (i === 4 ? 0 : (i - 1.5) * 8) })));
        st.push({ end: 1, to: jump, ball: e.kind === 'tip' ? fly({ x: L / 2, y: W / 2 }, { x: L / 2 + (e.team === 0 ? -6 : 6), y: W / 2 }, 6) : fly({ ...this.ball }, { x: L / 2, y: W / 2 }, 0) });
        this.off = -1;
        break;
      }
      default: {
        const keep = new Map(cur);
        // en un cambio, el que entra toma el lugar del que sale
        if (e.kind === 'sub' && e.pid != null && e.pid2 != null) { const spot = cur.get(e.pid2); if (spot) keep.set(e.pid, { ...spot }); }
        for (const ids of this.lineups) for (const id of ids) if (!keep.has(id)) keep.set(id, { x: L / 2, y: W + 1.5 });
        st.push({ end: 1, to: keep, ball: this.holder != null ? hold(this.holder) : fly({ ...this.ball }, { ...this.ball }, 0) });
      }
    }
    this.stages = st;
  }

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
        if (this.ev && (this.ev.pid === id)) { g.lineWidth = s * 0.25; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(x, y, s * 2, 0, Math.PI * 2); g.stroke(); }
        g.fillStyle = textColor(tm.c1); g.font = `800 ${s * 1.3}px Oswald, Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(tm.nums[id] ?? '', x, y + s * 0.05);
      }
    }
    // pelota
    let bx = this.ball.x, by = this.ball.y, h = 0;
    const bl = stg?.ball;
    if (bl && bl.kind === 'hold') {
      const hp = bl.pid != null ? this.pos.get(bl.pid) : undefined;
      if (hp) { bx = hp.x + 0.9; by = hp.y - 0.6; this.holder = bl.pid; }
      // dribleo: rebote suave
      h = Math.abs(Math.sin(now / 160)) * 0.6;
    } else if (bl && bl.kind === 'fly') {
      this.holder = null;
      let tx = bl.to.x, ty = bl.to.y;
      if (bl.miss && lk > 0.85) { tx += Math.sin(now / 40) * 1.2; ty += Math.cos(now / 50) * 1.2; }
      bx = lerp(bl.from.x, tx, lk); by = lerp(bl.from.y, ty, lk); h = Math.sin(Math.PI * lk) * bl.arc;
    }
    this.ball = { x: bx, y: by };
    if (this.flash && !this.flash.t && si === this.stages.length - 1 && lk > 0.9) this.flash.t = now;
    const r = s * (0.55 + h * 0.06);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(this.X(bx) + h * s * 0.15, this.Y(by) + h * s * 0.25, s * 0.55, s * 0.35, 0, 0, Math.PI * 2); g.fill();
    const bg = g.createRadialGradient(this.X(bx) - r * 0.3, this.Y(by - h * 0.15) - r * 0.3, r * 0.1, this.X(bx), this.Y(by - h * 0.15), r);
    bg.addColorStop(0, '#ffb066'); bg.addColorStop(1, '#d4570f');
    g.fillStyle = bg; g.beginPath(); g.arc(this.X(bx), this.Y(by - h * 0.15), r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(40,15,0,0.6)'; g.lineWidth = Math.max(1, s * 0.08); g.beginPath(); g.moveTo(this.X(bx) - r, this.Y(by - h * 0.15)); g.lineTo(this.X(bx) + r, this.Y(by - h * 0.15)); g.stroke();
    // destello de puntos
    if (this.flash && this.flash.t && now - this.flash.t < 1400) {
      const a = 1 - (now - this.flash.t) / 1400; const B = this.basket(this.ev?.team ?? 0);
      g.globalAlpha = Math.max(0, a); g.fillStyle = '#fff'; g.font = `900 ${s * 4}px Oswald, Impact, sans-serif`; g.textAlign = 'center';
      g.strokeStyle = this.flash.color; g.lineWidth = s * 0.6; g.strokeText(this.flash.text, this.X(B.x - this.dir(this.ev?.team ?? 0) * 7), this.Y(B.y - 8 - (1 - a) * 4));
      g.fillText(this.flash.text, this.X(B.x - this.dir(this.ev?.team ?? 0) * 7), this.Y(B.y - 8 - (1 - a) * 4)); g.globalAlpha = 1;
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
