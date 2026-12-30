// El mundo: temporada regular, play-in, playoffs, premios, draft, renovaciones, agencia libre y paso de temporada

import { RNG } from './rng';
import { TEAMS, TEAM, DIVS, type Conf } from '../data/teams';
import { REAL_PLAYERS } from '../data/players';
import { emptyLine, defaultTactics, type Game, type News, type Pick, type Player, type Series, type TeamState, type StatLine, type BoxLine } from './types';
import { fromRaw, progress, age, fullName, shortName, salaryOf, yearsLeft, tradeValue, worth, type Prospect, effOvr, calcOvr } from './players';
import { Match, autoRotation, type TeamIn, type MatchResult } from './engine';
import { makeClass, runLottery, aiPick } from './draft';
import { homeEdgeFor, gameFinances, taxDay, careerAfterGame, careerSeasonEnd, refreshVacancies, makeObjectives } from './career';
import { capNums, payroll, askingPrice, contractFrom, rookieScale, minSalary, luxuryTax, aiTradeScore, salaryRules, maxSalary } from './market';

export type Phase = 'regular' | 'playin' | 'playoffs' | 'lottery' | 'draft' | 'resign' | 'fa' | 'preseason';
export const PHASE_NAME: Record<Phase, string> = { regular: 'Temporada regular', playin: 'Play-in', playoffs: 'Playoffs', lottery: 'Lotería del draft', draft: 'Draft', resign: 'Renovaciones', fa: 'Agencia libre', preseason: 'Pretemporada' };
export const SEASON_DAYS = 174, ASB = [117, 122], DEADLINE = 108;

export interface Awards { mvp?: number; dpoy?: number; roy?: number; smoy?: number; mip?: number; fmvp?: number; allNba?: number[][]; champ?: string; runner?: string }
/** Movimiento de mercado (para los resúmenes): y = temporada a la que afecta; off = en la temporada baja previa */
export interface Move { y: number; off: boolean; k: 'fa' | 'resign'; pid: number; n: string; pos: string; age: number; from: string | null; to: string; sal: number; yrs: number; ovr: number }
export interface TradeRec { y: number; off: boolean; day: number; a: string; b: string; aGets: string[]; bGets: string[]; val: number }
export interface FAOffer { pid: number; team: string; sal: number; years: number; day: number }
export interface DraftSlot { pk: number; team: string; orig: string; pid?: number }

export interface WorldState {
  v: number; seed: number; mode: 'career' | 'sim';
  year: number; day: number; phase: Phase;
  players: Player[]; nextPid: number;
  teams: Record<string, TeamState>;
  games: Game[]; nextGid: number;
  series: Series[];
  prospects: Prospect[];
  draft: DraftSlot[] | null; draftPos: number;
  lottery: { team: string; before: number; after: number }[] | null;
  awards: Record<number, Awards>;
  news: News[];
  fa: { day: number; offers: FAOffer[] } | null;
  ovrStart: Record<number, number>;
  base?: number;
  moves?: Move[]; trades?: TradeRec[]; lastDraft?: DraftSlot[] | null;          // nivel medio de los 150 mejores al inicio (para que la liga no se infle con los años)
  career?: any;
  rng: number;
  scoutPts: number;
}

export const dayDate = (year: number, day: number) => { const d = new Date(Date.UTC(year, 9, 20)); d.setUTCDate(d.getUTCDate() + day); return d; };
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const dayLabel = (year: number, day: number) => { const d = dayDate(year, day); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
export const seasonLabel = (y: number) => `${y}-${String(y + 1).slice(2)}`;

export class World {
  s: WorldState; rng: RNG; pmap = new Map<number, Player>();
  private strengthCache = new Map<string, number>();

  constructor(s: WorldState) {
    this.s = s; this.rng = new RNG(s.rng || s.seed);
    this.reindex();
    // partidas antiguas: jugadores con equipo pero sin número
    for (const p of this.s.players) if (p.team && !p.retired && !p.num) this.giveNumber(p, p.team);
  }
  /** Número de camiseta libre en el equipo (mantiene el suyo si está disponible) */
  giveNumber(p: Player, team: string) {
    const used = new Set(this.s.players.filter(x => x.team === team && x !== p && !x.retired).map(x => x.num));
    if (p.num && !used.has(p.num)) return;
    const fav = ['0', '1', '2', '3', '4', '5', '7', '8', '9', '10', '11', '12', '13', '14', '15', '17', '20', '21', '22', '23', '24', '25', '30', '31', '32', '33', '34', '35', '40', '41', '44', '45', '50', '55', '77'];
    const free = fav.filter(n => !used.has(n));
    p.num = free.length ? free[this.rng.int(Math.min(free.length, 12))] : String(51 + this.rng.int(49));
  }
  reindex() { this.pmap.clear(); for (const p of this.s.players) this.pmap.set(p.id, p); this.strengthCache.clear(); }
  invalidate() { this.strengthCache.clear(); }
  save(): WorldState { this.s.rng = this.rng.s; return this.s; }
  p(id: number) { return this.pmap.get(id)!; }

  news(text: string, kind: News['kind'] = 'info', team?: string, extra: { title?: string; body?: string; pid?: number; big?: boolean } = {}) {
    this.s.news.unshift({ day: this.s.day, year: this.s.year, text, kind, team, ph: this.s.phase, ...extra });
    if (this.s.news.length > 300) this.s.news.length = 300;
  }

  roster(team: string) { return this.s.players.filter(p => p.team === team && !p.retired); }
  available(team: string) { return this.roster(team).filter(p => !p.inj); }
  freeAgents() { return this.s.players.filter(p => !p.team && !p.retired); }
  payroll(team: string, year = this.s.year) { return payroll(this.s.players, team, year); }
  cap(year = this.s.year) { return capNums(year); }

  /** Fuerza del equipo: promedio ponderado de sus mejores 9 (para expectativas, IA y pronósticos) */
  strength(team: string): number {
    const c = this.strengthCache.get(team); if (c != null) return c;
    const ps = this.available(team).map(p => p.ovr).sort((a, b) => b - a).slice(0, 9);
    const w = [1.25, 1.2, 1.15, 1.1, 1.05, 0.8, 0.65, 0.5, 0.35];
    let s = 0, tw = 0; ps.forEach((o, i) => { s += o * w[i]; tw += w[i]; });
    const v = tw ? s / tw : 60;
    this.strengthCache.set(team, v); return v;
  }

  // ---------- calendario ----------
  makeSchedule() {
    const y = this.s.year, rng = this.rng;
    const pairs: [string, string][] = []; // (local, visita)
    const byConf: Record<Conf, string[][]> = { E: DIVS.E.map(d => TEAMS.filter(t => t.conf === 'E' && t.div === d).map(t => t.id)), W: DIVS.W.map(d => TEAMS.filter(t => t.conf === 'W' && t.div === d).map(t => t.id)) };
    for (const conf of ['E', 'W'] as Conf[]) {
      const divs = byConf[conf];
      // división: 4 partidos (2 y 2)
      for (const d of divs) for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) { pairs.push([d[i], d[j]], [d[i], d[j]], [d[j], d[i]], [d[j], d[i]]); }
      // conferencia: 4 partidos con 6 rivales y 3 con 4 rivales
      const k = y % 5;
      for (const [x, z] of [[0, 1], [0, 2], [1, 2]]) {
        const X = divs[x], Z = divs[z];
        for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
          const off = ((i - j) % 5 + 5) % 5;
          if (off === k) pairs.push([X[i], Z[j]], [X[i], Z[j]], [Z[j], X[i]]);
          else if (off === (k + 1) % 5) pairs.push([Z[j], X[i]], [Z[j], X[i]], [X[i], Z[j]]);
          else pairs.push([X[i], Z[j]], [X[i], Z[j]], [Z[j], X[i]], [Z[j], X[i]]);
        }
      }
    }
    // otra conferencia: 2 (ida y vuelta)
    const E = TEAMS.filter(t => t.conf === 'E').map(t => t.id), W = TEAMS.filter(t => t.conf === 'W').map(t => t.id);
    for (const e of E) for (const w of W) pairs.push([e, w], [w, e]);
    rng.shuffle(pairs);
    // días: cada equipo como mucho un partido por día y nunca 3 días seguidos
    const last: Record<string, number[]> = {}; for (const t of TEAMS) last[t.id] = [];
    const count: Record<string, number> = {}; for (const t of TEAMS) count[t.id] = 0;
    let pool = pairs.slice(); const out: Game[] = [];
    for (let d = 0; pool.length && d < 400; d++) {
      if (d >= ASB[0] && d <= ASB[1]) continue;
      const busy = new Set<string>();
      const daysLeft = Math.max(1, SEASON_DAYS - d - (d < ASB[0] ? 6 : 0));
      const target = Math.min(13, Math.max(3, Math.round(pool.length / daysLeft * (0.8 + rng.next() * 0.5))));
      // los equipos más atrasados en su calendario tienen prioridad
      pool.sort((a, b) => (count[a[0]] + count[a[1]]) - (count[b[0]] + count[b[1]]) + (rng.next() - 0.5) * 6);
      const rest: [string, string][] = [];
      let n = 0;
      for (const pr of pool) {
        const ok = n < target && !busy.has(pr[0]) && !busy.has(pr[1]) && pr.every(t => !(last[t].includes(d - 1) && last[t].includes(d - 2)));
        if (!ok) { rest.push(pr); continue; }
        busy.add(pr[0]); busy.add(pr[1]); n++;
        for (const t of pr) { last[t].push(d); count[t]++; }
        out.push({ id: this.s.nextGid++, day: d, h: pr[0], a: pr[1], played: false, hs: 0, as: 0, ot: 0, kind: 'reg' });
      }
      pool = rest;
    }
    this.s.games = out;
  }

  gamesOn(day: number) { return this.s.games.filter(g => g.day === day && g.kind !== 'po' && g.kind !== 'playin'); }
  lastRegDay() { return this.s.games.filter(g => g.kind === 'reg').reduce((m, g) => Math.max(m, g.day), 0); }

  // ---------- jugar ----------
  /** el equipo que maneja (carrera) o sigue (simulador) el usuario */
  follows(team: string) { return !!this.s.career && this.s.career.team === team && !this.s.career.clubless; }
  isUser(team: string) { return this.s.mode === 'career' && (this.s.career?.team === team) && !this.s.career?.clubless; }

  teamIn(team: string): TeamIn {
    const t = TEAM[team]; const st = this.s.teams[team];
    let av = this.available(team);
    // con demasiadas bajas, juegan hasta los tocados (nunca menos de 8)
    if (av.length < 8) av = av.concat(this.roster(team).filter(p => p.inj).sort((a, b) => a.inj!.games - b.inj!.games).slice(0, 8 - av.length));
    let starters: number[], mins: Record<number, number>;
    const auto = autoRotation(av, 9 + Math.round(st.coachRating));
    if (st.starters && st.starters.length === 5 && st.starters.every(id => av.some(p => p.id === id))) {
      starters = st.starters;
      mins = { ...auto.mins };
      if (st.mins) for (const p of av) mins[p.id] = st.mins[p.id] ?? 0;
    } else if (st.mins) { starters = auto.starters; mins = { ...auto.mins, ...Object.fromEntries(av.map(p => [p.id, st.mins![p.id] ?? auto.mins[p.id] ?? 0])) }; }
    else { starters = auto.starters; mins = auto.mins; }
    return { id: team, name: t.name, abbr: t.abbr, c1: t.c1, c2: t.c2, players: av, starters, mins, tactics: st.tactics, coach: 0.3 + st.coachRating * 0.15 };
  }

  newMatch(g: Game, record = false): Match {
    const m = new Match(this.teamIn(g.h), this.teamIn(g.a), this.s.seed * 131 + g.id * 7919, { record, playoff: g.kind === 'po', homeEdge: homeEdgeFor(this, g.h, g.kind === 'po') });
    return m;
  }

  /** Aplica el resultado de un partido al mundo */
  applyResult(g: Game, r: MatchResult, forceBox = false) {
    g.played = true; g.hs = r.score[0]; g.as = r.score[1]; g.ot = r.ot;
    const po = g.kind === 'po'; const reg = g.kind === 'reg';
    const homeWin = g.hs > g.as;
    const keepBox = po || forceBox || this.s.mode === 'sim' || this.follows(g.h) || this.follows(g.a);
    const box: BoxLine[] = [];
    let topH: [number, number] = [0, -1], topA: [number, number] = [0, -1];
    for (const [pid, line] of r.box) {
      const p = this.pmap.get(pid); if (!p || !line.gp) continue;
      const tgt = po ? p.po : (g.kind === 'playin' ? null : p.st);
      if (tgt) addLine(tgt, line);
      p.energy = Math.max(40, p.energy - line.min * 0.9);
      if (keepBox) box.push({ pid, team: p.team!, s: line, starter: r.starters.has(pid) });
      if (p.team === g.h && line.pts > topH[1]) topH = [pid, line.pts];
      if (p.team === g.a && line.pts > topA[1]) topA = [pid, line.pts];
    }
    g.top = [topH[0], topH[1], topA[0], topA[1]];
    // actuaciones históricas
    if (g.kind !== 'playin') for (const [pid, l] of r.box) {
      const p = this.pmap.get(pid); if (!p || !l.gp) continue;
      const reb = l.oreb + l.dreb, td = l.pts >= 10 && reb >= 10 && l.ast >= 10;
      const opp = p.team === g.h ? g.a : g.h; const won = (p.team === g.h) === (g.hs > g.as);
      const big = l.pts >= 45 || (td && l.pts >= 25) || (l.pts >= 30 && reb >= 20) || (this.follows(p.team!) && l.pts >= 38);
      if (!big) continue;
      const line = `${l.pts} puntos, ${reb} rebotes y ${l.ast} asistencias (${l.fgm}/${l.fga} de campo${l.tpa ? `, ${l.tpm}/${l.tpa} en triples` : ''})`;
      this.news(`🌟 ${fullName(p)}: ${l.pts} puntos ante ${TEAM[opp].name}.`, 'game', p.team!, { title: l.pts >= 50 ? `¡${l.pts} puntos de ${fullName(p)}!` : td ? `Triple-doble de ${fullName(p)}` : `Exhibición de ${fullName(p)} ante ${TEAM[opp].name}`, body: `${fullName(p)} firmó ${line} en ${won ? 'la victoria' : 'la derrota'} de los ${TEAM[p.team!].name} ${p.team === g.h ? g.hs : g.as}-${p.team === g.h ? g.as : g.hs} contra ${TEAM[opp].name}${po ? ' en los playoffs' : ''}.`, pid, big: l.pts >= 50 || po });
    }
    if (keepBox) { g.box = box; g.q = r.quarters.map(x => x.slice()); }
    for (const inj of r.injuries) {
      const p = this.pmap.get(inj.pid); if (!p) continue;
      p.inj = { games: inj.games, what: inj.what };
      if (inj.games >= 10 && (p.ovr >= 78 || this.isUser(p.team!))) this.news(`🚑 ${fullName(p)} (${TEAM[p.team!].abbr}) estará fuera unos ${inj.games} partidos: ${inj.what}.`, 'inj', p.team!, { title: `${fullName(p)}, baja por ${inj.games} partidos`, body: `Los ${TEAM[p.team!].name} pierden a ${fullName(p)} (${p.ovr}) por ${inj.what}. ${inj.games >= 40 ? 'Una lesión larga que puede cambiar su temporada.' : inj.games >= 20 ? 'Se perderá varias semanas.' : 'Volvería en un par de semanas.'}${p.st.gp ? ` Promediaba ${(p.st.pts / p.st.gp).toFixed(1)} puntos.` : ''}`, pid: p.id, big: p.ovr >= 85 });
    }
    gameFinances(this, g.h, g.a, po);
    if (this.s.career && !this.s.career.clubless && (g.h === this.s.career.team || g.a === this.s.career.team) && reg) careerAfterGame(this, (g.h === this.s.career.team) === homeWin);
    if (reg) {
      const H = this.s.teams[g.h], A = this.s.teams[g.a];
      const sameConf = TEAM[g.h].conf === TEAM[g.a].conf, sameDiv = TEAM[g.h].div === TEAM[g.a].div;
      const W = homeWin ? H : A, L = homeWin ? A : H;
      W.w++; L.l++;
      if (homeWin) H.hw++; else H.hl++;
      if (sameConf) { W.cw++; L.cl++; } if (sameDiv) { W.dw++; L.dl++; }
      W.streak = W.streak > 0 ? W.streak + 1 : 1; L.streak = L.streak < 0 ? L.streak - 1 : -1;
      W.last = (W.last + 'W').slice(-10); L.last = (L.last + 'L').slice(-10);
      H.pf += g.hs; H.pa += g.as; A.pf += g.as; A.pa += g.hs;
      // hinchas y entusiasmo
      W.hype = Math.min(100, W.hype + 0.4); L.hype = Math.max(5, L.hype - 0.3);
      const wid = homeWin ? g.h : g.a, lid = homeWin ? g.a : g.h;
      if ([8, 11, 14, 17, 20].includes(W.streak)) this.news(`🔥 ${TEAM[wid].name}: ${W.streak} victorias seguidas.`, 'game', wid, { title: `${TEAM[wid].city} ${TEAM[wid].name} no para: ${W.streak} triunfos al hilo`, body: `Con el ${homeWin ? g.hs : g.as}-${homeWin ? g.as : g.hs} ante ${TEAM[lid].name}, los ${TEAM[wid].name} (${W.w}-${W.l}) estiran la mejor racha${W.streak >= 14 ? ' de la temporada' : ''}.`, big: W.streak >= 11 });
      if ([-8, -12, -16].includes(L.streak)) this.news(`🧊 ${TEAM[lid].name}: ${-L.streak} derrotas seguidas.`, 'game', lid, { title: `Crisis en ${TEAM[lid].city}: ${-L.streak} derrotas consecutivas`, body: `Los ${TEAM[lid].name} (${L.w}-${L.l}) cayeron otra vez, ahora ante ${TEAM[wid].name}. La presión crece.` });
    }
    this.invalidate();
  }

  /** Simula todos los partidos de hoy (los del usuario también, salvo que se jueguen en vivo) */
  playDay(skipIds: Set<number> = new Set()) {
    for (const g of this.s.games.filter(x => x.day === this.s.day && !x.played && x.kind !== 'po' && x.kind !== 'playin')) {
      if (skipIds.has(g.id)) continue;
      const m = this.newMatch(g); this.applyResult(g, m.simulate());
      this.afterGame(g);
    }
  }
  afterGame(g: Game) {
    for (const t of [g.h, g.a]) for (const p of this.roster(t)) {
      if (p.inj) { p.inj.games--; if (p.inj.games <= 0) { p.inj = null; if (this.isUser(t)) this.news(`✅ ${fullName(p)} está recuperado.`, 'inj', t); } }
    }
  }

  /** Pasa al día siguiente (recuperación, IA de traspasos y fichajes) */
  endDay() {
    for (const p of this.s.players) p.energy = Math.min(100, p.energy + 32);
    if (this.s.phase === 'regular') {
      if (this.s.day <= DEADLINE && this.s.day > 10 && this.rng.chance(0.12)) this.aiTrade();
      if (this.s.day % 7 === 3) this.aiSignFillers();
      if (this.s.day === DEADLINE - 7) this.news(`⏳ Falta una semana para la fecha límite de traspasos (${dayLabel(this.s.year, DEADLINE)}).`, 'trade');
      if (this.s.day === DEADLINE) this.news('⏰ Hoy cerró el mercado de traspasos (trade deadline). Reabre después de los playoffs.', 'trade');
      if (this.s.day === ASB[0]) this.news('⭐ Fin de semana del All-Star: la liga descansa unos días.', 'info');
      if (this.s.day > 0 && this.s.day % 14 === 0) this.powerRanking();
      if (this.s.day > 20 && this.s.day % 30 === 25) this.mvpRace();
    }
    this.s.day++;
  }

  // ---------- tabla ----------
  standings(conf?: Conf): TeamState[] {
    const ts = Object.values(this.s.teams).filter(t => !conf || TEAM[t.id].conf === conf);
    return ts.sort((a, b) => pct(b) - pct(a) || (b.cw - b.cl) - (a.cw - a.cl) || (b.pf - b.pa) - (a.pf - a.pa) || a.id.localeCompare(b.id));
  }
  gamesBehind(t: TeamState, leader: TeamState) { return ((leader.w - t.w) + (t.l - leader.l)) / 2; }

  // ---------- play-in y playoffs ----------
  startPlayin() {
    this.s.phase = 'playin';
    const d = this.lastRegDay() + 2; this.s.day = d;
    for (const conf of ['E', 'W'] as Conf[]) {
      const st = this.standings(conf);
      this.s.games.push(
        { id: this.s.nextGid++, day: d, h: st[6].id, a: st[7].id, played: false, hs: 0, as: 0, ot: 0, kind: 'playin', series: `PI-${conf}-78` },
        { id: this.s.nextGid++, day: d, h: st[8].id, a: st[9].id, played: false, hs: 0, as: 0, ot: 0, kind: 'playin', series: `PI-${conf}-910` });
    }
    this.news('🎟️ Arranca el play-in: 7.º contra 8.º y 9.º contra 10.º en cada conferencia.', 'game');
  }
  playinGames() { return this.s.games.filter(g => g.kind === 'playin'); }
  /** Después de cada jornada del play-in, arma el partido decisivo o los playoffs */
  advancePlayin() {
    const pig = this.playinGames();
    for (const conf of ['E', 'W'] as Conf[]) {
      const g78 = pig.find(g => g.series === `PI-${conf}-78`)!, g910 = pig.find(g => g.series === `PI-${conf}-910`)!;
      const fin = pig.find(g => g.series === `PI-${conf}-F`);
      if (g78.played && g910.played && !fin) {
        const loser78 = g78.hs > g78.as ? g78.a : g78.h, win910 = g910.hs > g910.as ? g910.h : g910.a;
        this.s.games.push({ id: this.s.nextGid++, day: this.s.day + 1, h: loser78, a: win910, played: false, hs: 0, as: 0, ot: 0, kind: 'playin', series: `PI-${conf}-F` });
      }
    }
    if (pig.length === 6 && pig.every(g => g.played)) this.startPlayoffs();
  }
  seeds(conf: Conf): string[] {
    const st = this.standings(conf).map(t => t.id);
    const pig = this.playinGames();
    const g78 = pig.find(g => g.series === `PI-${conf}-78`), fin = pig.find(g => g.series === `PI-${conf}-F`);
    if (!g78?.played || !fin?.played) return st.slice(0, 8);
    const s7 = g78.hs > g78.as ? g78.h : g78.a, s8 = fin.hs > fin.as ? fin.h : fin.a;
    return [...st.slice(0, 6), s7, s8];
  }
  startPlayoffs() {
    this.s.phase = 'playoffs'; this.s.series = [];
    for (const conf of ['E', 'W'] as Conf[]) {
      const sd = this.seeds(conf);
      for (const [a, b] of [[0, 7], [3, 4], [2, 5], [1, 6]]) this.newSeries(`${conf}1-${a + 1}v${b + 1}`, 1, conf, sd[a], sd[b], a + 1, b + 1);
    }
    this.news('🏆 ¡Comienzan los playoffs!', 'game');
  }
  newSeries(id: string, round: number, conf: 'E' | 'W' | 'F', hi: string, lo: string, hiSeed: number, loSeed: number) {
    const sr: Series = { id, round, conf, hi, lo, hiSeed, loSeed, wHi: 0, wLo: 0, games: [] };
    this.s.series.push(sr); this.scheduleSeriesGame(sr);
  }
  scheduleSeriesGame(sr: Series) {
    const n = sr.wHi + sr.wLo; // 2-2-1-1-1
    const homeHi = [0, 1, 4, 6].includes(n);
    const g: Game = { id: this.s.nextGid++, day: this.s.day + 1 + (n > 0 ? 1 : 0), h: homeHi ? sr.hi : sr.lo, a: homeHi ? sr.lo : sr.hi, played: false, hs: 0, as: 0, ot: 0, kind: 'po', series: sr.id };
    this.s.games.push(g); sr.games.push(g.id);
  }
  playoffGamesToday() { return this.s.series.filter(sr => !sr.winner).map(sr => this.s.games.find(g => g.id === sr.games[sr.games.length - 1])!).filter(g => g && !g.played); }
  /** Registra el resultado de un partido de serie y programa el siguiente o la ronda siguiente */
  afterSeriesGame(g: Game) {
    const sr = this.s.series.find(x => x.id === g.series)!;
    const hiWon = (g.h === sr.hi) === (g.hs > g.as);
    if (hiWon) sr.wHi++; else sr.wLo++;
    if (sr.wHi === 4 || sr.wLo === 4) {
      sr.winner = sr.wHi === 4 ? sr.hi : sr.lo;
      const loser = sr.winner === sr.hi ? sr.lo : sr.hi;
      const rn = ['', 'primera ronda', 'semifinales de conferencia', 'final de conferencia', 'Finales de la NBA'][sr.round];
      const res = `${Math.max(sr.wHi, sr.wLo)}-${Math.min(sr.wHi, sr.wLo)}`;
      this.news(`${sr.round === 4 ? '🏆' : '✅'} ${TEAM[sr.winner].city} ${TEAM[sr.winner].name} ${sr.round === 4 ? 'es campeón de la NBA' : 'gana la serie'} ${res} ante ${TEAM[loser].name}${sr.round < 4 ? ` (${rn})` : ''}.`, 'game', sr.winner, { title: sr.round === 4 ? `¡${TEAM[sr.winner].city} ${TEAM[sr.winner].name}, campeones de la NBA!` : `${TEAM[sr.winner].name} elimina a ${TEAM[loser].name} (${res})`, body: sr.round === 4 ? `Los ${TEAM[sr.winner].name} vencieron ${res} a ${TEAM[loser].name} en las Finales y levantan el trofeo Larry O'Brien.` : `Los ${TEAM[sr.winner].name} avanzan ${sr.round === 3 ? 'a las Finales de la NBA' : 'de ronda'} tras ganar ${res} la ${rn}.${(sr.winner === sr.lo && sr.loSeed - sr.hiSeed >= 3) ? ' ¡Batacazo!' : ''}`, big: sr.round >= 3 });
      this.nextRound();
    } else this.scheduleSeriesGame(sr);
  }
  nextRound() {
    const S = this.s.series;
    const done = (r: number, conf: string) => S.filter(x => x.round === r && x.conf === conf);
    for (const conf of ['E', 'W'] as const) {
      for (const r of [1, 2]) {
        const rs = done(r, conf);
        if (rs.length === (r === 1 ? 4 : 2) && rs.every(x => x.winner) && !done(r + 1, conf).length) {
          const w = rs.map(x => ({ t: x.winner!, seed: x.winner === x.hi ? x.hiSeed : x.loSeed }));
          for (let i = 0; i < w.length; i += 2) {
            const [a, b] = w[i].seed <= w[i + 1].seed ? [w[i], w[i + 1]] : [w[i + 1], w[i]];
            this.newSeries(`${conf}${r + 1}-${i / 2}`, r + 1, conf, a.t, b.t, a.seed, b.seed);
          }
        }
      }
    }
    const cf = S.filter(x => x.round === 3);
    if (cf.length === 2 && cf.every(x => x.winner) && !S.some(x => x.round === 4)) {
      const [e, w] = [cf.find(x => x.conf === 'E')!.winner!, cf.find(x => x.conf === 'W')!.winner!];
      const [hi, lo] = pct(this.s.teams[e]) >= pct(this.s.teams[w]) ? [e, w] : [w, e];
      this.newSeries('F', 4, 'F', hi, lo, 1, 1);
    }
    const fin = S.find(x => x.round === 4);
    if (fin?.winner) this.finishPlayoffs(fin);
  }
  champion(): string | undefined { return this.s.series.find(x => x.round === 4)?.winner; }

  // ---------- premios ----------
  awardScore(p: Player, st: StatLine) {
    if (!st.gp) return 0;
    const g = st.gp; const t = p.team ? this.s.teams[p.team] : null;
    const per = (st.pts + 1.1 * (st.oreb + st.dreb) + 1.5 * st.ast + 2 * st.stl + 2 * st.blk - 1.2 * st.tov - 0.5 * (st.fga - st.fgm)) / g;
    return per + (t ? pct(t) * 12 : 0) + Math.min(1, g / 60) * 4;
  }
  computeAwards() {
    const y = this.s.year; const A: Awards = this.s.awards[y] || (this.s.awards[y] = {});
    const games = Math.max(...Object.values(this.s.teams).map(t => t.w + t.l));
    const elig = this.s.players.filter(p => p.team && p.st.gp >= games * 0.65);
    const by = (f: (p: Player) => number, list = elig) => list.slice().sort((a, b) => f(b) - f(a));
    const mvpL = by(p => this.awardScore(p, p.st));
    A.mvp = mvpL[0]?.id;
    A.allNba = [mvpL.slice(0, 5).map(p => p.id), mvpL.slice(5, 10).map(p => p.id), mvpL.slice(10, 15).map(p => p.id)];
    A.dpoy = by(p => (p.st.stl * 2.5 + p.st.blk * 2.5 + p.st.dreb * 0.5) / p.st.gp + (p.a.inD + p.a.perD) / 12 + pct(this.s.teams[p.team!]) * 6)[0]?.id;
    A.roy = by(p => this.awardScore(p, p.st), elig.filter(p => p.exp === 0))[0]?.id;
    A.smoy = by(p => (p.st.pts + p.st.ast * 0.7 + (p.st.oreb + p.st.dreb) * 0.5) / p.st.gp, elig.filter(p => p.st.gs < p.st.gp * 0.4))[0]?.id;
    // Mayor progreso: el salto respecto de su temporada anterior (producción y nivel), para jugadores jóvenes o en su mejor edad
    const prev = (p: Player) => p.hist.filter(h => h.year === y - 1).sort((a, b) => b.gp - a.gp)[0];
    const mipScore = (p: Player) => {
      const h = prev(p)!; const g = p.st.gp;
      const d = (p.st.pts / g - h.pts) + 0.5 * ((p.st.oreb + p.st.dreb) / g - h.reb) + 0.7 * (p.st.ast / g - h.ast) + 0.6 * (p.ovr - h.ovr) + 0.08 * (p.st.min / g - h.min);
      return d - Math.max(0, age(p, y) - 27) * 1.5;
    };
    A.mip = by(mipScore, elig.filter(p => { const h = prev(p); return p.exp >= 1 && !!h && h.gp >= 20 && age(p, y) <= 30; }))[0]?.id;
    if (!A.mip) A.mip = by(p => (p.st.pts + 0.5 * (p.st.oreb + p.st.dreb) + 0.7 * p.st.ast) / p.st.gp, elig.filter(p => p.exp >= 1 && p.exp <= 4 && age(p, y) <= 25))[0]?.id; // primera temporada: no hay historial previo
    const label: [keyof Awards, string][] = [['mvp', 'MVP'], ['dpoy', 'Defensor del Año'], ['roy', 'Novato del Año'], ['smoy', 'Sexto Hombre'], ['mip', 'Jugador de Mayor Progreso']];
    for (const [k, n] of label) { const id = A[k] as number | undefined; if (id) { const p = this.p(id); p.awards.push(`${seasonLabel(y)} ${n}`); this.news(`🏅 ${n} ${seasonLabel(y)}: ${fullName(p)} (${TEAM[p.team!].abbr}).`, 'award', p.team!, { title: `${fullName(p)}, ${n} ${seasonLabel(y)}`, body: `${fullName(p)} (${TEAM[p.team!].name}) gana el premio con ${(p.st.pts / Math.max(1, p.st.gp)).toFixed(1)} puntos, ${((p.st.oreb + p.st.dreb) / Math.max(1, p.st.gp)).toFixed(1)} rebotes y ${(p.st.ast / Math.max(1, p.st.gp)).toFixed(1)} asistencias por partido.`, pid: p.id, big: k === 'mvp' }); } }
    A.allNba.forEach((team, i) => team.forEach(id => this.p(id).awards.push(`${seasonLabel(y)} All-NBA ${['1.er', '2.º', '3.er'][i]} equipo`)));
  }
  finishPlayoffs(fin: Series) {
    const y = this.s.year; const A = this.s.awards[y] || (this.s.awards[y] = {});
    A.champ = fin.winner; A.runner = fin.winner === fin.hi ? fin.lo : fin.hi;
    const fm = this.roster(fin.winner!).filter(p => p.po.gp).sort((a, b) => this.awardScore(b, b.po) - this.awardScore(a, a.po))[0];
    if (fm) { A.fmvp = fm.id; fm.awards.push(`${seasonLabel(y)} MVP de las Finales`); }
    for (const p of this.roster(fin.winner!)) p.awards.push(`${seasonLabel(y)} Campeón NBA`);
    this.s.phase = 'lottery';
    this.prepareLottery();
  }

  // ---------- draft ----------
  /** Orden previo a la lotería (peor récord primero entre los que no fueron a playoffs) */
  prepareLottery() {
    const poTeams = new Set(this.s.series.filter(x => x.round === 1).flatMap(x => [x.hi, x.lo]));
    const all = this.standings().slice().reverse();
    const lotteryTeams = all.filter(t => !poTeams.has(t.id)).map(t => t.id);
    const before = lotteryTeams.slice(0, 14);
    const after = runLottery(before, this.rng);
    this.s.lottery = before.map((t, i) => ({ team: t, before: i + 1, after: after.indexOf(t) + 1 }));
    const rest = all.map(t => t.id).filter(t => !before.includes(t));
    const order1 = [...after, ...rest];
    const order2 = all.map(t => t.id);
    const dy = this.s.year + 1;
    const owner = (orig: string, rd: 1 | 2) => Object.values(this.s.teams).find(t => t.picks.some(k => k.year === dy && k.rd === rd && k.orig === orig))?.id ?? orig;
    this.s.draft = [...order1.map((t, i) => ({ pk: i + 1, team: owner(t, 1), orig: t })), ...order2.map((t, i) => ({ pk: 31 + i, team: owner(t, 2), orig: t }))];
    this.s.draftPos = 0;
    const top = after[0];
    this.news(`🎱 Lotería del draft ${dy}: ${TEAM[top].city} ${TEAM[top].name} se queda con la primera elección${before.indexOf(top) > 0 ? ` (saltó desde el puesto ${before.indexOf(top) + 1})` : ''}.`, 'draft', top);
  }
  draftAvail() { return this.s.prospects.filter(x => !x.drafted).sort((a, b) => a.rank - b.rank); }
  /** Hace una elección (la IA elige si no se indica el prospecto) */
  makePick(prId?: number) {
    const d = this.s.draft; if (!d || this.s.draftPos >= d.length) return null;
    const slot = d[this.s.draftPos];
    const avail = this.draftAvail();
    if (!avail.length) { this.s.draftPos = d.length; return null; }
    const pr = prId != null ? avail.find(x => x.p.id === prId)! : aiPick(avail, this.roster(slot.team), this.rng, 0.4 + this.s.teams[slot.team].coachRating * 0.1);
    pr.drafted = { team: slot.team, pk: slot.pk }; slot.pid = pr.p.id;
    const p = pr.p; const dy = this.s.year + 1;
    p.draft = { year: dy, rd: slot.pk <= 30 ? 1 : 2, pk: slot.pk, team: slot.team };
    p.team = slot.team; p.bird = 0; this.giveNumber(p, slot.team);
    p.contract = slot.pk <= 30 ? { sal: rookieScale(slot.pk, dy), start: dy, rookie: true } : { sal: [minSalary(0, dy), minSalary(1, dy)], start: dy, rookie: true };
    this.s.players.push(p); this.pmap.set(p.id, p);
    // se quita del pick que tenía el equipo
    const tm = this.s.teams[slot.team]; tm.picks = tm.picks.filter(k => !(k.year === dy && k.rd === (slot.pk <= 30 ? 1 : 2) && k.orig === slot.orig));
    this.s.draftPos++;
    if (slot.pk <= 5 || this.isUser(slot.team)) this.news(`🧢 Pick ${slot.pk}: ${TEAM[slot.team].city} ${TEAM[slot.team].name} elige a ${fullName(p)} (${p.pos}, ${pr.school}).`, 'draft', slot.team);
    this.invalidate();
    return { slot, pr };
  }
  finishDraft() {
    while (this.s.draft && this.s.draftPos < this.s.draft.length) this.makePick();
    // los no elegidos quedan como agentes libres (los mejores firman después)
    for (const pr of this.s.prospects.filter(x => !x.drafted).slice(0, 25)) { pr.p.team = null; this.s.players.push(pr.p); this.pmap.set(pr.p.id, pr.p); }
    this.s.phase = 'resign';
    this.news('📋 Terminó el draft. Ahora cada equipo decide a quién renueva.', 'draft');
  }

  // ---------- renovaciones y agencia libre ----------
  expiring(team?: string) { const ny = this.s.year + 1; return this.s.players.filter(p => p.team && (!team || p.team === team) && yearsLeft(p, ny) === 0 && !p.retired); }
  /** La IA decide sus renovaciones; los del usuario esperan su decisión */
  aiResign() {
    const ny = this.s.year + 1;
    for (const p of this.expiring()) {
      if (this.isUser(p.team!)) continue;
      const ag = age(p, ny);
      const val = tradeValue(p, ny);
      const keep = ag <= 34 && (val > 0.5 || p.ovr >= 72) && this.rng.chance(ag >= 32 ? 0.45 : p.ovr >= 85 ? 0.9 : p.ovr >= 80 ? 0.8 : 0.7);
      if (keep) { const ask = askingPrice(p, ny); p.contract = contractFrom(ask.sal, ask.years, ny); this.logMove('resign', p, p.team, p.team!, ask.sal, ask.years); }
    }
  }
  /** Renovación del usuario: acepta si la oferta llega a lo que pide (con derechos Bird puede pasarse del tope) */
  resign(p: Player, sal: number, years: number): string {
    const ny = this.s.year + 1; const ask = askingPrice(p, ny);
    const mood = p.mood / 100;
    if (sal < ask.sal * (0.92 - mood * 0.08)) return `${fullName(p)} pide al menos ${ask.sal.toFixed(1)} M$ por temporada.`;
    if (sal > maxSalary(p.exp, ny)) return 'Supera el salario máximo permitido.';
    p.contract = contractFrom(sal, years, ny); this.logMove('resign', p, p.team, p.team!, sal, years);
    this.news(`✍️ ${TEAM[p.team!].abbr} renueva a ${fullName(p)}: ${years} años, ${sal.toFixed(1)} M$ por temporada.`, 'fa', p.team!);
    return '';
  }
  startFA() {
    const ny = this.s.year + 1;
    for (const p of this.expiring()) { this.news_fa(p); p.last = p.team!; p.team = null; p.bird = 0; p.contract = null; }
    this.s.phase = 'fa'; this.s.fa = { day: 0, offers: [] };
    void ny;
  }
  private news_fa(p: Player) { if (p.ovr >= 80) this.news(`🔓 ${fullName(p)} (${p.ovr}) es agente libre.`, 'fa'); }
  /** Oferta a un agente libre (la decisión llega en los días siguientes) */
  offer(team: string, p: Player, sal: number, years: number): string {
    const ny = this.s.year + 1; const c = this.cap(ny);
    const pay = this.payroll(team, ny);
    const room = c.cap - pay;
    const min = minSalary(p.exp, ny);
    if (this.roster(team).length >= 15) return 'El plantel ya tiene 15 jugadores.';
    if (sal > maxSalary(p.exp, ny)) return 'Supera el salario máximo.';
    if (sal > room + 0.01 && sal > min + 0.01) {
      // sin espacio: excepción de nivel medio (una por verano) o mínimo
      const st = this.s.teams[team];
      const mle = pay + sal <= c.apron1 ? c.mle : pay + sal <= c.apron2 ? c.tmle : 0;
      if (st.fin.mleUsed) return 'Ya usaste la excepción de nivel medio este verano: solo puedes ofrecer el mínimo.';
      if (sal > mle) return `Sin espacio bajo el tope (${room.toFixed(1)} M$). Puedes ofrecer hasta ${mle.toFixed(1)} M$ con la excepción de nivel medio, o el mínimo.`;
    }
    const fa = this.s.fa!; fa.offers = fa.offers.filter(o => !(o.pid === p.id && o.team === team));
    fa.offers.push({ pid: p.id, team, sal, years, day: fa.day });
    return '';
  }
  /** Un día de agencia libre: la IA ofrece y los jugadores deciden */
  faDay() {
    const fa = this.s.fa!; const ny = this.s.year + 1; const c = this.cap(ny);
    const pool = this.freeAgents().sort((a, b) => b.ovr - a.ovr);
    // ofertas de la IA
    for (const t of TEAMS) {
      if (this.isUser(t.id)) continue;
      const ros = this.roster(t.id); if (ros.length >= 15) continue;
      const pay = this.payroll(t.id, ny); const room = c.cap - pay;
      const st = this.s.teams[t.id];
      for (const p of pool.slice(0, 60)) {
        if (fa.offers.some(o => o.pid === p.id && o.team === t.id)) continue;
        const ask = askingPrice(p, ny);
        const need = ros.filter(x => x.pos === p.pos).length < 3 || p.ovr > (ros.map(x => x.ovr).sort((a, b) => b - a)[7] ?? 0);
        if (!need) continue;
        let sal = Math.min(ask.sal * this.rng.range(0.92, 1.08), maxSalary(p.exp, ny));
        if (sal > room) { const mle = !st.fin.mleUsed && pay + sal <= c.apron1 ? c.mle : 0; if (sal > mle) { if (ask.sal <= minSalary(p.exp, ny) * 1.3 || ros.length < 13) sal = minSalary(p.exp, ny); else continue; } }
        if (this.rng.chance(0.35)) fa.offers.push({ pid: p.id, team: t.id, sal: Math.round(sal * 10) / 10, years: ask.years, day: fa.day });
        break;
      }
    }
    // decisiones: los mejores deciden antes; eligen dinero, equipo ganador y mercado
    for (const p of pool) {
      const offs = fa.offers.filter(o => o.pid === p.id);
      if (!offs.length) continue;
      const waited = fa.day - Math.min(...offs.map(o => o.day));
      if (waited < 1 && fa.day < 6 && this.rng.chance(0.6)) continue;
      const ask = askingPrice(p, ny);
      const score = (o: FAOffer) => o.sal / Math.max(1, ask.sal) * 10 + pct(this.s.teams[o.team]) * 4 + TEAM[o.team].market * 0.4 + this.strength(o.team) * 0.05 + o.years * (age(p, ny) >= 30 ? 0.5 : 0.1);
      const valid = offs.filter(o => o.sal >= ask.sal * (fa.day >= 6 ? 0.7 : 0.88) && this.roster(o.team).length < 15);
      if (!valid.length) continue;
      const best = valid.sort((a, b) => score(b) - score(a))[0];
      this.sign(p, best.team, best.sal, best.years, ny);
      fa.offers = fa.offers.filter(o => o.pid !== p.id);
    }
    fa.day++;
  }
  sign(p: Player, team: string, sal: number, years: number, start: number) {
    const c = this.cap(start); const pay = this.payroll(team, start);
    if (pay + sal > c.cap && sal > minSalary(p.exp, start) + 0.01) this.s.teams[team].fin.mleUsed = 1;
    p.team = team; p.contract = contractFrom(sal, years, start); p.bird = 0; p.mood = 70; this.giveNumber(p, team);
    this.logMove('fa', p, p.last ?? null, team, sal, years);
    if (p.ovr >= 76 || this.isUser(team)) this.news(`✍️ ${TEAM[team].city} ${TEAM[team].name} firma a ${fullName(p)} (${p.ovr}): ${years} año${years > 1 ? 's' : ''}, ${sal.toFixed(1)} M$ por temporada.`, 'fa', team, { title: `${TEAM[team].name} se refuerza con ${fullName(p)}`, body: `${fullName(p)} (${p.ovr}, ${age(p, start)} años) firma por ${years} año${years > 1 ? 's' : ''} y ${sal.toFixed(1)} M$ por temporada${p.last && p.last !== team ? `. Llega desde ${TEAM[p.last].name}` : ''}.`, pid: p.id, big: p.ovr >= 84 });
    this.invalidate();
  }
  /** Los equipos de la IA con más de 15 jugadores cortan a los peores (los liberados quedan libres) */
  cutDown(includeUser = false) {
    for (const t of TEAMS) {
      const user = this.isUser(t.id);
      if (user && !includeUser) continue;
      const ros = this.roster(t.id).sort((a, b) => effOvr(a, this.s.year) - effOvr(b, this.s.year));
      while (ros.length > 15) { const p = ros.shift()!; p.last = t.id; p.team = null; p.contract = null; if (user) this.news(`✂️ Tenías más de 15 jugadores: se cortó a ${fullName(p)}.`, 'fa', t.id); }
    }
  }
  /** Equipos con menos de 13 jugadores firman al mínimo a los mejores libres */
  aiSignFillers(includeUser = false) {
    const y = this.s.phase === 'regular' || this.s.phase === 'playin' || this.s.phase === 'playoffs' ? this.s.year : this.s.year + 1;
    for (const t of TEAMS) {
      const user = this.isUser(t.id);
      if (user && !includeUser) continue;
      let n = this.roster(t.id).length;
      while (n < 13) {
        const fa = this.freeAgents().sort((a, b) => b.ovr - a.ovr)[0]; if (!fa) break;
        this.sign(fa, t.id, minSalary(fa.exp, y), 1, y); n++;
        if (user) this.news(`📋 La liga completó tu plantel con ${fullName(fa)} (contrato mínimo de 1 año): se exigen 13 jugadores.`, 'fa', t.id);
      }
    }
  }

  // ---------- traspasos entre equipos de la IA ----------
  aiTrade() {
    const y = this.s.year;
    const st = this.standings();
    const contenders = st.slice(0, 12).map(t => t.id).filter(t => !this.isUser(t));
    const sellers = st.slice(-10).map(t => t.id).filter(t => !this.isUser(t));
    if (!contenders.length || !sellers.length) return;
    const buyer = this.rng.pick(contenders), seller = this.rng.pick(sellers);
    // el vendedor ofrece un veterano útil; el comprador paga con jóvenes o picks y salario que cuadre
    const vet = this.roster(seller).filter(p => p.ovr >= 74 && age(p, y) >= 27).sort((a, b) => b.ovr - a.ovr)[0];
    if (!vet) return;
    const sal = salaryOf(vet, y);
    const pool = this.roster(buyer).filter(p => p.ovr < vet.ovr - 2).sort((a, b) => salaryOf(b, y) - salaryOf(a, y));
    const send: Player[] = []; let sendSal = 0;
    for (const p of pool) { if (sendSal >= sal / 1.25 - 0.25) break; send.push(p); sendSal += salaryOf(p, y); if (send.length >= 3) break; }
    if (salaryRules(buyer, sendSal, sal, this.payroll(buyer), y) || salaryRules(seller, sal, sendSal, this.payroll(seller), y)) return;
    const picks = this.s.teams[buyer].picks.filter(k => k.rd === 1 && k.year > y + 1).slice(0, 1);
    const sc = aiTradeScore({ players: send, picks }, { players: [vet], picks: [] }, y, t => this.strength(t), true);
    if (sc < 0) return;
    this.executeTrade(buyer, seller, send, [vet], picks, []);
  }
  /** Ventana de mercado actual: temporada a la que afecta y si es la temporada baja */
  marketWindow() { const inSeason = ['regular', 'playin', 'playoffs'].includes(this.s.phase); return { y: inSeason ? this.s.year : this.s.year + 1, off: !inSeason }; }
  logMove(k: Move['k'], p: Player, from: string | null, to: string, sal: number, yrs: number) {
    const mw = this.marketWindow();
    const list = (this.s.moves ??= []);
    list.push({ ...mw, k, pid: p.id, n: fullName(p), pos: p.pos, age: age(p, mw.y), from, to, sal: Math.round(sal * 10) / 10, yrs, ovr: p.ovr });
    if (list.length > 1500) this.s.moves = list.filter(m => m.y >= this.s.year - 1);
  }
  /** Ejecuta un traspaso (sin validar: eso lo hace quien llama) */
  executeTrade(a: string, b: string, aPlayers: Player[], bPlayers: Player[], aPicks: Pick[], bPicks: Pick[]) {
    for (const p of aPlayers) { p.team = b; p.bird = 0; }
    for (const p of bPlayers) { p.team = a; p.bird = 0; }
    for (const p of [...aPlayers, ...bPlayers]) this.giveNumber(p, p.team!);
    const A = this.s.teams[a], B = this.s.teams[b];
    A.picks = A.picks.filter(k => !aPicks.includes(k)); B.picks.push(...aPicks);
    B.picks = B.picks.filter(k => !bPicks.includes(k)); A.picks.push(...bPicks);
    A.starters = null; B.starters = null;
    const desc = (ps: Player[], ks: Pick[]) => [...ps.map(p => `${shortName(p)} (${p.ovr})`), ...ks.map(k => `pick ${k.rd === 1 ? '1.ª' : '2.ª'} ronda ${k.year}${k.orig !== a && k.orig !== b ? ` (de ${TEAM[k.orig].abbr})` : ''}`)].join(', ') || 'nada';
    const star = [...aPlayers, ...bPlayers].sort((x, y) => y.ovr - x.ovr)[0];
    this.news(`🔁 Traspaso: ${TEAM[a].abbr} recibe ${desc(bPlayers, bPicks)} · ${TEAM[b].abbr} recibe ${desc(aPlayers, aPicks)}.`, 'trade', star?.team ?? a, { title: star ? `${fullName(star)} cambia de equipo: se va a ${TEAM[star.team!].name}` : `Cambio de picks entre ${TEAM[a].name} y ${TEAM[b].name}`, body: `${TEAM[a].city} ${TEAM[a].name} recibe: ${desc(bPlayers, bPicks)}. ${TEAM[b].city} ${TEAM[b].name} recibe: ${desc(aPlayers, aPicks)}.`, pid: star?.id, big: (star?.ovr ?? 0) >= 84 });
    const mw = this.marketWindow();
    (this.s.trades ??= []).push({ ...mw, day: this.s.day, a, b, aGets: desc(bPlayers, bPicks).split(', '), bGets: desc(aPlayers, aPicks).split(', '), val: Math.max(0, ...[...aPlayers, ...bPlayers].map(p => p.ovr)) });
    this.invalidate();
  }

  // ---------- paso de temporada ----------
  /** Cierra la temporada regular: historial de estadísticas */
  archiveSeason() {
    const y = this.s.year;
    for (const p of this.s.players) {
      if (!p.team || (!p.st.gp && !p.po.gp)) continue;
      const s = p.st, g = Math.max(1, s.gp);
      p.hist.push({ year: y, team: p.team, gp: s.gp, min: r1(s.min / g), pts: r1(s.pts / g), reb: r1((s.oreb + s.dreb) / g), ast: r1(s.ast / g), stl: r1(s.stl / g), blk: r1(s.blk / g), fg: s.fga ? r3(s.fgm / s.fga) : 0, tp: s.tpa ? r3(s.tpm / s.tpa) : 0, ovr: p.ovr });
    }
  }
  /** Nueva temporada: progresión, retiros, contratos, calendario */
  newSeason() {
    const ny = this.s.year + 1;
    const rng = this.rng;
    // retiros
    for (const p of this.s.players) {
      if (p.retired) continue;
      const ag = age(p, ny);
      const retire = (ag >= 40) || (ag >= 35 && (p.ovr < 72 || !p.team) && rng.chance(0.5)) || (ag >= 33 && !p.team && p.ovr < 68 && rng.chance(0.6)) || (ag >= 30 && !p.team && p.ovr < 60);
      if (retire) { p.retired = true; if (p.ovr >= 80 || p.awards.length >= 3) { const gp = p.hist.reduce((a, h) => a + h.gp, 0); const pts = p.hist.reduce((a, h) => a + h.pts * h.gp, 0); this.news(`👋 ${fullName(p)} anuncia su retiro.`, 'info', p.team ?? undefined, { title: `Se retira ${fullName(p)}`, body: `${fullName(p)} cuelga las zapatillas a los ${ag} años${p.awards.length ? `, con ${p.awards.length} distinciones` : ''}${gp ? ` y ${(pts / gp).toFixed(1)} puntos por partido en las temporadas jugadas en el juego` : ''}.`, pid: p.id, big: p.awards.length >= 5 }); } p.team = null; }
    }
    this.s.players = this.s.players.filter(p => !p.retired || p.awards.length || p.hist.length > 6); // los retirados importantes quedan para la historia
    // progresión
    const deltas: [Player, number][] = [];
    for (const p of this.s.players) if (!p.retired) { if (p.draft?.year === ny && !p.st.gp) continue; const d = progress(p, ny, rng); deltas.push([p, d]); if (p.st.gp || p.po.gp) p.exp++; }
    this.normalize();
    for (const p of this.s.players) { if (p.team) p.bird++; p.st = emptyLine(); p.po = emptyLine(); p.inj = p.inj && p.inj.games > 30 ? { ...p.inj, games: p.inj.games - 30 } : null; p.energy = 100; }
    if (this.s.trades) this.s.trades = this.s.trades.filter(t => t.y >= ny - 1);
    if (this.s.moves) this.s.moves = this.s.moves.filter(m => m.y >= ny - 1);
    this.s.lastDraft = this.s.draft;
    this.s.year = ny; this.s.day = 0; this.s.phase = 'regular'; this.s.series = []; this.s.lottery = null; this.s.draft = null; this.s.fa = null;
    for (const t of Object.values(this.s.teams)) {
      Object.assign(t, { w: 0, l: 0, hw: 0, hl: 0, cw: 0, cl: 0, dw: 0, dl: 0, streak: 0, last: '', pf: 0, pa: 0 });
      t.fin = {}; t.starters = t.starters && t.starters.every(id => this.p(id)?.team === t.id) ? t.starters : null;
      // nuevas picks a 4 años vista
      for (const rd of [1, 2] as const) if (!Object.values(this.s.teams).some(x => x.picks.some(k => k.year === ny + 4 && k.rd === rd && k.orig === t.id))) t.picks.push({ year: ny + 4, rd, orig: t.id });
    }
    this.reindex();
    this.cutDown(true); this.aiSignFillers(true);
    this.s.ovrStart = Object.fromEntries(this.s.players.map(p => [p.id, p.ovr]));
    this.s.prospects = makeClass(ny + 1, this.s.nextPid, rng); this.s.nextPid += this.s.prospects.length + 5;
    this.s.scoutPts = 100;
    this.reindex();
    this.makeSchedule();
    const imp = deltas.filter(([p]) => p.team).sort((a, b) => b[1] - a[1]).slice(0, 2);
    for (const [p, d] of imp) if (d >= 4) this.news(`📈 ${fullName(p)} (${TEAM[p.team!].abbr}) llega muy mejorado: +${d} de nivel en el verano.`, 'info', p.team!);
    this.news(`🏀 Comienza la temporada ${seasonLabel(ny)}.`, 'info');
  }

  /** Mantiene estable el nivel de la liga: si los 150 mejores se inflan o desinflan, corrige a todos por igual */
  topMean() { const o = this.s.players.filter(p => !p.retired && p.team).map(p => p.ovr).sort((a, b) => b - a).slice(0, 150); return o.reduce((a, b) => a + b, 0) / Math.max(1, o.length); }
  normalize() {
    if (this.s.base == null) return;
    const drift = this.topMean() - this.s.base;
    const d = drift > 0 ? Math.floor(drift * 0.8) : Math.ceil(drift * 0.8);
    if (!d) return;
    for (const p of this.s.players) {
      if (p.retired) continue;
      for (const k in p.a) (p.a as any)[k] = Math.max(25, Math.min(99, (p.a as any)[k] - d));
      p.ovr = calcOvr(p); p.pot = Math.max(p.ovr, p.pot - d);
    }
  }
  powerRanking() {
    const pr = (t: TeamState) => pct(t) * 100 + (t.w + t.l ? (t.pf - t.pa) / (t.w + t.l) : 0) * 1.5 + (t.last.split('').filter(x => x === 'W').length - 5);
    const top = Object.values(this.s.teams).filter(t => t.w + t.l > 5).sort((a, b) => pr(b) - pr(a)).slice(0, 5);
    if (!top.length) return;
    this.news(`📊 Power ranking: ${TEAM[top[0].id].name} lidera.`, 'info', top[0].id, { title: `Power ranking: ${TEAM[top[0].id].city} ${TEAM[top[0].id].name} en la cima`, body: top.map((t, i) => `${i + 1}. ${TEAM[t.id].name} (${t.w}-${t.l}${t.streak >= 3 ? `, racha de ${t.streak}` : ''})`).join(' · ') });
  }
  mvpRace() {
    const c = this.s.players.filter(p => p.team && p.st.gp >= 10).sort((a, b) => this.awardScore(b, b.st) - this.awardScore(a, a.st)).slice(0, 3);
    if (!c.length) return; const f = (p: Player) => `${fullName(p)} (${(p.st.pts / p.st.gp).toFixed(1)}/${((p.st.oreb + p.st.dreb) / p.st.gp).toFixed(1)}/${(p.st.ast / p.st.gp).toFixed(1)})`;
    this.news(`🏅 Carrera al MVP: ${fullName(c[0])} adelante.`, 'award', c[0].team!, { title: `Carrera al MVP: ${fullName(c[0])} toma la delantera`, body: `Los favoritos hoy: ${c.map(f).join(' · ')}.`, pid: c[0].id });
  }
  endRegular() { this.computeAwards(); taxDay(this); this.startPlayin(); }
  /** Avanza la fase cuando corresponde (sin partidos del usuario de por medio) */
  regularDone() { return this.s.games.filter(g => g.kind === 'reg').every(g => g.played); }
}

export function addLine(a: StatLine, b: StatLine) { for (const k in b) (a as any)[k] += (b as any)[k]; if (b.min) { a.gp += 0; } }
export const pct = (t: TeamState) => (t.w + t.l ? t.w / (t.w + t.l) : 0.5);
const r1 = (x: number) => Math.round(x * 10) / 10, r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Crea el mundo inicial con los planteles reales de 2026-27 */
export function createWorld(seed: number, mode: 'career' | 'sim' = 'sim'): World {
  const rng = new RNG(seed);
  const players = REAL_PLAYERS.map((r, i) => fromRaw(i + 1, r, 2026, rng));
  let nextPid = players.length + 1;
  const teams: Record<string, TeamState> = {};
  for (const t of TEAMS) {
    const picks: Pick[] = [];
    for (let y = 2027; y <= 2030; y++) for (const rd of [1, 2] as const) picks.push({ year: y, rd, orig: t.id });
    teams[t.id] = { id: t.id, w: 0, l: 0, hw: 0, hl: 0, cw: 0, cl: 0, dw: 0, dl: 0, streak: 0, last: '', pf: 0, pa: 0, tactics: defaultTactics(), starters: null, mins: null, picks,
      cash: 40 + t.market * 15, ticket: 95 + t.market * 15, hype: 50, fin: {}, coachRating: Math.round(rng.range(-1, 2)) };
  }
  const prospects = makeClass(2027, nextPid, rng); nextPid += prospects.length + 5;
  const s: WorldState = { v: 1, seed, mode, year: 2026, day: 0, phase: 'regular', players, nextPid, teams, games: [], nextGid: 1, series: [], prospects, draft: null, draftPos: 0, lottery: null, awards: {}, news: [], fa: null,
    ovrStart: Object.fromEntries(players.map(p => [p.id, p.ovr])), rng: seed, scoutPts: 100 };
  const w = new World(s);
  s.base = w.topMean();
  w.makeSchedule();
  w.news('🏀 Comienza la temporada 2026-27 con los planteles reales de la NBA.', 'info');
  return w;
}

export { worth, effOvr, luxuryTax };

/** Avanza una unidad de juego sin intervención (día, jornada de play-in/playoffs, elección del draft, día de agencia libre).
 *  Devuelve false si se detiene porque el usuario debe decidir algo. */
export function advanceAuto(w: World, opts: { userDecides?: boolean } = {}): boolean {
  const s = w.s;
  switch (s.phase) {
    case 'regular': {
      w.playDay(); w.endDay();
      if (w.regularDone()) w.endRegular();
      return true;
    }
    case 'playin': {
      for (const g of w.playinGames().filter(g => !g.played)) { if (g.day > s.day) continue; w.applyResult(g, w.newMatch(g).simulate()); w.afterGame(g); }
      w.advancePlayin(); s.day++;
      return true;
    }
    case 'playoffs': {
      for (const g of w.playoffGamesToday()) { if (g.day > s.day) continue; w.applyResult(g, w.newMatch(g).simulate()); w.afterGame(g); w.afterSeriesGame(g); }
      s.day++;
      return true;
    }
    case 'lottery': {
      if (s.career && s.career.endedYear !== s.year) careerSeasonEnd(w);
      w.archiveSeason(); s.phase = 'draft'; return true;
    }
    case 'draft': {
      const slot = s.draft?.[s.draftPos];
      if (slot && opts.userDecides && w.isUser(slot.team)) return false;
      if (!slot) { w.finishDraft(); return true; }
      w.makePick(); return true;
    }
    case 'resign': {
      if (opts.userDecides && w.expiring(s.career?.team).length && !s.career?.resignDone) return false;
      w.aiResign(); w.startFA(); return true;
    }
    case 'fa': {
      w.faDay();
      if (s.fa!.day >= 12) { w.aiSignFillers(); s.phase = 'preseason'; }
      return true;
    }
    case 'preseason': w.newSeason(); if (s.career) { s.career.resignDone = false; refreshVacancies(w, false); s.career.objectives = makeObjectives(w); } return true;
  }
}
