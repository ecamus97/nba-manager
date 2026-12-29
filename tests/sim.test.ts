import { describe, it, expect } from 'vitest';
import { createWorld, advanceAuto } from '../src/sim/league';
import { newCareer, career } from '../src/sim/career';
import { Match } from '../src/sim/engine';
import { evalTrade, aiAsk } from '../src/sim/trade';
import { salaryRules, capNums } from '../src/sim/market';
import { runLottery } from '../src/sim/draft';
import { RNG } from '../src/sim/rng';
import { TEAMS } from '../src/data/teams';

describe('motor de partido', () => {
  it('produce marcadores y estadísticas creíbles', () => {
    const w = createWorld(3);
    let pts = 0, n = 0, homeW = 0;
    for (const g of w.s.games.slice(0, 120)) {
      const r = w.newMatch(g).simulate();
      pts += r.score[0] + r.score[1]; n += 2; if (r.score[0] > r.score[1]) homeW++;
      expect(r.score[0]).not.toBe(r.score[1]);
    }
    expect(pts / n).toBeGreaterThan(104); expect(pts / n).toBeLessThan(124);
    expect(homeW / 120).toBeGreaterThan(0.4);
  });
  it('registra eventos con ubicación para la animación', () => {
    const w = createWorld(4); const g = w.s.games[0];
    const m = w.newMatch(g, true) as Match; m.simulate();
    const shots = m.events.filter(e => e.kind === 'shot');
    expect(shots.length).toBeGreaterThan(100);
    expect(shots.every(e => typeof e.dist === 'number' && typeof e.ang === 'number')).toBe(true);
    expect(m.events[m.events.length - 1].kind).toBe('end');
  });
});

describe('temporada completa', () => {
  it('juega 82 partidos, play-in, playoffs, draft, agencia libre y nueva temporada', () => {
    const w = createWorld(11, 'career'); newCareer(w, 'SAC', 'Test', false);
    while (w.s.year === 2026) advanceAuto(w);
    for (const t of TEAMS) expect(w.s.teams[t.id].w + w.s.teams[t.id].l).toBe(0); // ya reiniciado
    const A = w.s.awards[2026];
    expect(A.champ).toBeTruthy(); expect(A.mvp).toBeTruthy(); expect(A.roy).toBeTruthy();
    expect(career(w).seasons.length).toBe(1);
    for (const t of TEAMS) { const n = w.roster(t.id).length; expect(n).toBeGreaterThanOrEqual(13); expect(n).toBeLessThanOrEqual(15); }
    // los novatos del draft 2027 están en planteles
    expect(w.s.players.filter(p => p.draft?.year === 2027 && p.team).length).toBeGreaterThan(50);
  });
  it('la liga no se infla con los años', () => {
    const w = createWorld(21);
    const base = w.topMean();
    for (let i = 0; i < 4; i++) { const y = w.s.year; while (w.s.year === y) advanceAuto(w); }
    expect(Math.abs(w.topMean() - base)).toBeLessThan(2.5);
  });
});

describe('reglas económicas', () => {
  it('aplica las reglas de salario de traspasos', () => {
    const c = capNums(2026);
    expect(salaryRules('X', 10, 12, c.cap + 5, 2026)).toBeNull();
    expect(salaryRules('X', 10, 14, c.cap + 5, 2026)).toBeTruthy();
    expect(salaryRules('X', 10, 10.5, c.apron2 + 1, 2026)).toBeTruthy();
  });
  it('la IA rechaza un robo y propone algo razonable', () => {
    const w = createWorld(5, 'career'); newCareer(w, 'WAS', 'T', false); w.s.day = 20;
    const star = w.roster('SAS').sort((a, b) => b.ovr - a.ovr)[0];
    const junk = w.roster('WAS').sort((a, b) => a.ovr - b.ovr).slice(0, 2);
    const e = evalTrade(w, { me: 'WAS', them: 'SAS', give: junk, get: [star], giveK: [], getK: [] });
    expect(e.accept).toBe(false);
    const role = w.roster('SAS').sort((a, b) => a.ovr - b.ovr)[3];
    const ask = aiAsk(w, { me: 'WAS', them: 'SAS', give: [], get: [role], giveK: [], getK: [] });
    if (ask) expect(evalTrade(w, ask).accept).toBe(true);
  });
  it('lotería: 4 sorteadas, el resto en orden', () => {
    const ids = Array.from({ length: 14 }, (_, i) => 'T' + i);
    const o = runLottery(ids, new RNG(9));
    expect(new Set(o).size).toBe(14);
    expect(o.slice(4)).toEqual(ids.filter(t => !o.slice(0, 4).includes(t)));
  });
});
