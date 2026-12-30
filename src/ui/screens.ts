// Pantallas de gestión (todas devuelven HTML) y sus acciones

import { S, W, C, me, render, modal, closeModal, closeAll, toast, todayGames, nextUserGame, userGameToday, simUntil, finishGame, type Screen } from './app';
import { startLive } from './live';
import { TEAM, TEAMS, DIVS, type Conf } from '../data/teams';
import { POS_NAME, ATTR_GROUPS, ATTR_NAME, POSITIONS, type Player, type Pick, type StatLine, type Game, type Tactics } from '../sim/types';
import { fullName, shortName, age, salaryOf, yearsLeft, tradeValue } from '../sim/players';
import { capNums, luxuryTax, askingPrice, minSalary, maxSalary } from '../sim/market';
import { pct, seasonLabel, dayLabel, dayDate, PHASE_NAME, DEADLINE, advanceAuto } from '../sim/league';
import { autoRotation } from '../sim/engine';
import { career, PRIO_NAME, vacancyList, takeJob, resign as resignJob, ticketEstimate, teamLeaders, strengthRank, repNeeded } from '../sim/career';
import { scoutView, LOTTERY_ODDS } from '../sim/draft';
import { evalTrade, aiAsk, doTrade, tradeWindowOpen, tradeStatus, tradeYear, scout, release, signNow, type TradeOffer } from '../sim/trade';
import { esc, badge, money, ovr, pname, posTag, ctry, ht, htCm, bar, statRow, avg, pctf, tier, textOn, potTxt } from './h';

const w = () => W();
const T = (id: string) => TEAM[id];
const capYear = () => (['regular', 'playin', 'playoffs'].includes(w().s.phase) ? w().s.year : w().s.year + 1);
const head = (kicker: string, title: string, right = '') => `<div class="ph"><div><div class="lab">${kicker}</div><h1>${title}</h1></div><div class="grow"></div>${right}</div>`;
const tabs = (key: string, opts: [string, string][], def: string) => { const v = S.ui[key] ?? def; return `<div class="seg">${opts.map(([k, l]) => `<button class="${v === k ? 'on' : ''}" data-a="tab" data-k="${key}" data-v="${k}">${l}</button>`).join('')}</div>`; };
const tabv = (key: string, def: string) => (S.ui[key] ?? def) as string;
const recStr = (id: string) => { const t = w().s.teams[id]; return `${t.w}-${t.l}`; };
const pickLabel = (k: Pick) => `${k.year} ${k.rd === 1 ? '1.ª' : '2.ª'} ronda${k.orig ? ` · ${T(k.orig).abbr}` : ''}`;
const pickKey = (k: Pick) => `${k.year}-${k.rd}-${k.orig}`;
const winProb = (a: string, b: string, homeA: boolean) => 1 / (1 + Math.exp(-((w().strength(a) - w().strength(b)) * 0.28 + (homeA ? 0.25 : -0.25))));

export function renderScreen(sc: Screen): string {
  const c = C();
  if (c.clubless && ['roster', 'rotation', 'trade', 'fa', 'finances'].includes(sc)) sc = 'career';
  if (c.sim && ['roster', 'rotation', 'trade', 'finances', 'career'].includes(sc)) sc = 'home';
  if (c.sim && sc === 'home') return simHome();
  if (c.sim && sc === 'schedule') return jornada();
  switch (sc) {
    case 'home': return home(); case 'roster': return roster(); case 'rotation': return rotation(); case 'schedule': return schedule();
    case 'standings': return standings(); case 'stats': return stats(); case 'playoffs': return playoffs(); case 'trade': return trade();
    case 'fa': return fa(); case 'draft': return draft(); case 'finances': return finances(); case 'career': return careerScreen();
    case 'league': return league(); case 'news': return newsScreen(); case 'history': return history(); case 'moves': return movesScreen();
  }
}

// ======================= INICIO =======================
function home() {
  const W0 = w(); const c = C(); const s = W0.s;
  if (c.clubless) return head('Sin equipo', 'Buscando trabajo') + `<div class="grid g2">${jobsCard()}${newsCard(10)}</div>`;
  const t = T(c.team); const TS = s.teams[c.team];
  const conf = W0.standings(t.conf); const rank = conf.findIndex(x => x.id === c.team) + 1;
  const g = nextUserGame();
  const L = teamLeaders(W0, c.team);
  const recent = s.games.filter(x => x.played && (x.h === c.team || x.a === c.team)).sort((a, b) => b.day - a.day || b.id - a.id).slice(0, 5);
  const inj = W0.roster(c.team).filter(p => p.inj);
  const gp = TS.w + TS.l;
  const hero = g ? heroCard(g) : `<div class="card hero"><div class="body" style="grid-template-columns:1fr"><div style="text-align:center"><div class="lab">${PHASE_NAME[s.phase]}</div><h2 style="font-size:30px;margin-top:6px">${phaseBlurb()}</h2></div></div></div>`;
  return `${head(`${seasonLabel(s.year)} · ${PHASE_NAME[s.phase]}`, `${esc(t.city)} ${esc(t.name)}`, `<button class="btn" data-a="team" data-t="${c.team}">Ver ficha del equipo</button>`)}
  <div class="grid g-hero">
    ${hero}
    <div class="grid g2">
      ${kpi('Récord', `${TS.w}-${TS.l}`, gp ? `${pctf(pct(TS), 1)} %` : '')}
      ${kpi(`${t.conf === 'E' ? 'Este' : 'Oeste'}`, `${rank}.º`, rank <= 6 ? 'Playoffs directos' : rank <= 10 ? 'Zona de play-in' : 'Fuera de playoffs')}
      ${kpi('Racha', TS.streak ? `${TS.streak > 0 ? 'G' : 'P'}${Math.abs(TS.streak)}` : '—', TS.last ? `Últimos 10: ${TS.last.split('').filter(x => x === 'W').length}-${TS.last.split('').filter(x => x === 'L').length}` : '')}
      ${kpi('Diferencia', gp ? `${TS.pf - TS.pa >= 0 ? '+' : ''}${((TS.pf - TS.pa) / gp).toFixed(1)}` : '—', gp ? `${(TS.pf / gp).toFixed(1)} a favor · ${(TS.pa / gp).toFixed(1)} en contra` : 'puntos por partido')}
    </div>
  </div>
  <div class="grid g3" style="margin-top:14px">
    <div class="card"><div class="ttl"><h3>Líderes del equipo</h3></div>
      ${L.pts ? [['Puntos', L.pts, (p: Player) => avg(p.st.pts, p.st.gp)], ['Rebotes', L.reb, (p: Player) => avg(p.st.oreb + p.st.dreb, p.st.gp)], ['Asistencias', L.ast, (p: Player) => avg(p.st.ast, p.st.gp)]].map(([lab, p, f]) => { const pp = p as Player; return `<div class="row" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="lab" style="width:90px">${lab}</span>${ovr(pp.ovr)}<span class="grow">${pname(pp)}</span><span class="kpi" style="font-size:24px">${(f as (p: Player) => string)(pp)}</span></div>`; }).join('') : '<div class="muted">Todavía no se juega ningún partido.</div>'}
    </div>
    <div class="card"><div class="ttl"><h3>Conferencia ${t.conf === 'E' ? 'Este' : 'Oeste'}</h3><div class="grow"></div><button class="btn xs" data-a="go" data-s="standings">Tabla completa</button></div>${miniStandings(t.conf)}</div>
    <div class="col">
      ${!c.sim ? objectivesCard() : ''}
      <div class="card"><div class="ttl"><h3>Últimos partidos</h3></div>${recent.length ? recent.map(gameRow).join('') : '<div class="muted small">Sin partidos jugados.</div>'}</div>
      ${inj.length ? `<div class="card"><div class="ttl"><h3>Lesionados</h3></div>${inj.map(p => `<div class="row small" style="padding:4px 0">🚑 ${pname(p)}<span class="grow muted">${esc(p.inj!.what)}</span><span>${p.inj!.games} PJ</span></div>`).join('')}</div>` : ''}
    </div>
  </div>
  <div class="grid g2" style="margin-top:14px">${newsCard(9)}${todayCard()}</div>`;
}
function phaseBlurb() {
  const ph = w().s.phase;
  return ({ lottery: 'Temporada terminada: se viene la lotería del draft', draft: 'Noche del draft', resign: 'Renovaciones de contrato', fa: 'Agencia libre abierta', preseason: 'Pretemporada: prepara tu rotación', playin: 'Play-in', playoffs: 'Playoffs', regular: 'Temporada regular' } as Record<string, string>)[ph];
}
const kpi = (lab: string, v: string, sub: string) => `<div class="card glow"><div class="stripe"></div><div class="lab">${lab}</div><div class="kpi" style="margin-top:8px">${v}</div><div class="muted small" style="margin-top:4px">${sub}</div></div>`;
function heroCard(g: Game) {
  const s = w().s; const h = T(g.h), a = T(g.a); const today = userGameToday()?.id === g.id;
  const p = winProb(g.h, g.a, true);
  const mine = g.h === me() ? p : 1 - p;
  const sr = g.series ? s.series.find(x => x.id === g.series) : null;
  return `<div class="card hero" style="--hc1:${h.c1};--ac1:${a.c1}"><div class="bgx"></div>
    <div class="body">
      <div class="tm">${badge(g.h, 92)}<b>${esc(h.name)}</b><span class="muted small">${recStr(g.h)} · local</span></div>
      <div style="text-align:center"><div class="lab">${today ? 'HOY' : 'PRÓXIMO PARTIDO'}</div><div class="vs">VS</div><div class="small muted">${g.kind === 'po' && sr ? `Serie ${sr.wHi}-${sr.wLo}` : g.kind === 'playin' ? 'Play-in' : dayLabel(s.year, g.day)}</div></div>
      <div class="tm">${badge(g.a, 92)}<b>${esc(a.name)}</b><span class="muted small">${recStr(g.a)} · visita</span></div>
    </div>
    <div class="foot"><span class="lab">Pronóstico</span><div class="grow"><div class="meter"><i style="width:${Math.round(mine * 100)}%"></i></div></div><b>${Math.round(mine * 100)} %</b>
      ${today ? '<button class="btn pri" data-a="playToday">Jugar ▸</button>' : `<span class="muted small">${esc(h.arena)}</span>`}</div></div>`;
}
function miniStandings(conf: Conf) {
  const st = w().standings(conf);
  return `<table class="t"><tbody>${st.slice(0, 10).map((t, i) => `<tr class="${t.id === me() ? 'me' : ''} ${i === 5 ? 'cut' : i === 9 ? 'cut2' : ''}"><td class="muted">${i + 1}</td><td><span class="row click" data-a="team" data-t="${t.id}" style="gap:8px">${badge(t.id, 20)}${esc(T(t.id).name)}</span></td><td class="n"><b>${t.w}-${t.l}</b></td><td class="n muted">${t.streak ? (t.streak > 0 ? 'G' : 'P') + Math.abs(t.streak) : ''}</td></tr>`).join('')}</tbody></table>`;
}
function gameRow(g: Game) {
  const mine = me(); const home = g.h === mine; const opp = home ? g.a : g.h;
  const won = (g.hs > g.as) === home;
  return `<div class="row click" data-a="box" data-g="${g.id}" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="tag ${won ? 'green' : 'red'}">${won ? 'G' : 'P'}</span><span class="muted small" style="width:20px">${home ? 'vs' : '@'}</span>${badge(opp, 20)}<span class="grow">${esc(T(opp).name)}</span><b class="cond" style="font-size:16px">${home ? g.hs : g.as}-${home ? g.as : g.hs}${g.ot ? ' OT' : ''}</b></div>`;
}
function objectivesCard() {
  const c = C(); if (c.clubless) return '';
  const W0 = w(); const TS = W0.s.teams[c.team];
  const prog = (o: typeof c.objectives[number]) => {
    if (o.kind === 'wins') return `${TS.w}/${o.target}`;
    if (o.kind === 'tax') { const pay = W0.payroll(c.team, W0.s.year); const cn = capNums(W0.s.year); return o.target === 1 ? (pay <= cn.tax ? 'en regla' : 'sobre el impuesto') : (pay <= cn.apron2 ? 'en regla' : 'sobre el 2.º apron'); }
    if (o.kind === 'youth') { const n = W0.roster(c.team).filter(p => age(p, W0.s.year) <= 23 && p.st.min >= (o.target === 3 ? 1200 : 800)).length; return `${n}/${o.target}`; }
    return '';
  };
  return `<div class="card"><div class="ttl"><h3>Objetivos de la directiva</h3><div class="grow"></div><span class="pill">🏛 ${Math.round(c.board)}</span></div>
    ${c.objectives.map(o => `<div class="row small" style="padding:5px 0"><span class="tag ${o.prio === 1 ? 'red' : o.prio === 2 ? 'gold' : ''}">${PRIO_NAME[o.prio]}</span><span class="grow">${esc(o.text)}</span><span class="muted">${o.met === undefined ? prog(o) : o.met ? '✅' : '❌'}</span></div>`).join('')}</div>`;
}
function newsCard(n: number) {
  const ns = w().s.news.slice(0, n);
  return `<div class="card"><div class="ttl"><h3>Noticias</h3><div class="grow"></div><button class="btn xs" data-a="go" data-s="news">Todas</button></div>${ns.map(newsRow).join('') || '<div class="muted">Sin noticias.</div>'}</div>`;
}
type NewsT = ReturnType<typeof W>['s']['news'][number];
const NEWS_KIND: Record<string, [string, string]> = { game: ['Partido', '#f97316'], trade: ['Traspaso', '#a78bfa'], fa: ['Fichaje', '#34d399'], inj: ['Lesión', '#f87171'], award: ['Premio', '#fbbf24'], board: ['Directiva', '#60a5fa'], draft: ['Draft', '#22d3ee'], info: ['Liga', '#94a3b8'] };
const newsDate = (n: NewsT) => (!n.ph || ['regular', 'playin', 'playoffs'].includes(n.ph)) && n.day >= 0 && n.day < 260 ? dayLabel(n.year, n.day).replace(/ \d{4}$/, '') : `${PHASE_NAME[n.ph as keyof typeof PHASE_NAME] ?? ''} ${seasonLabel(n.year)}`;
const newsTitle = (n: NewsT) => n.title ?? n.text.replace(/^[^\p{L}\d¡¿]+/u, '');
const newsTag = (n: NewsT) => { const [l, c] = NEWS_KIND[n.kind] ?? NEWS_KIND.info; return `<span class="tag" style="background:${c}22;color:${c}">${l}</span>`; };
const newsRow = (n: NewsT) => `<div class="news ${n.pid ? 'click' : ''}" ${n.pid ? `data-a="player" data-id="${n.pid}"` : ''}><span class="d">${newsDate(n)}</span>${n.team ? badge(n.team, 18) : ''}<span>${n.title ? `<b>${esc(n.title)}</b>` : esc(newsTitle(n))}</span></div>`;
function newsHero(n: NewsT) {
  const t = n.team ? T(n.team) : null;
  return `<div class="card ${n.pid ? 'click' : ''}" ${n.pid ? `data-a="player" data-id="${n.pid}"` : ''} style="padding:0;min-height:300px;display:flex;flex-direction:column;justify-content:flex-end;background:linear-gradient(135deg, ${t?.c1 ?? '#1e293b'}, #070a10 78%)">
    ${n.team ? `<div style="position:absolute;right:-30px;top:-20px;opacity:.22">${badge(n.team, 300)}</div>` : ''}
    <div style="position:relative;padding:26px"><div class="row" style="gap:8px">${newsTag(n)}<span class="small" style="opacity:.8">${newsDate(n)}</span></div>
      <h2 style="font-size:40px;line-height:1.02;margin:12px 0 10px;max-width:780px">${esc(newsTitle(n))}</h2>
      ${n.body ? `<p style="font-size:15px;max-width:720px;opacity:.92;margin:0">${esc(n.body)}</p>` : ''}</div></div>`;
}
function newsTile(n: NewsT) {
  const t = n.team ? T(n.team) : null;
  return `<div class="card ${n.pid ? 'click' : ''}" ${n.pid ? `data-a="player" data-id="${n.pid}"` : ''} style="padding:0;display:flex;flex-direction:column">
    <div style="height:6px;background:linear-gradient(90deg, ${t?.c1 ?? '#334155'}, ${t?.c2 ?? '#475569'})"></div>
    <div style="padding:14px 16px;display:flex;flex-direction:column;gap:8px;flex:1">
      <div class="row" style="gap:8px">${newsTag(n)}<span class="tiny muted grow">${newsDate(n)}</span>${n.team ? badge(n.team, 26) : ''}</div>
      <b class="cond" style="font-size:19px;line-height:1.1">${esc(newsTitle(n))}</b>
      ${n.body ? `<div class="small muted" style="line-height:1.45">${esc(n.body)}</div>` : ''}</div></div>`;
}
function todayCard() {
  const W0 = w(); const gs = todayGames(W0);
  const played = W0.s.games.filter(g => g.played && g.day === W0.s.day - 1 && ['reg'].includes(g.kind)).slice(0, 15);
  const list = gs.length ? gs : played;
  return `<div class="card"><div class="ttl"><h3>${gs.length ? 'Hoy en la NBA' : played.length ? 'Resultados de ayer' : 'Partidos'}</h3></div>
    ${list.length ? list.map(g => `<div class="row small" style="padding:6px 0;border-bottom:1px solid var(--line)">${badge(g.a, 20)}<span style="width:44px">${T(g.a).abbr}</span><b class="cond" style="width:34px;text-align:right">${g.played ? g.as : ''}</b><span class="muted">@</span><b class="cond" style="width:34px">${g.played ? g.hs : ''}</b>${badge(g.h, 20)}<span class="grow">${T(g.h).abbr}</span>${g.played ? `<button class="btn xs" data-a="box" data-g="${g.id}">Box</button>` : (C().sim || g.h === me() || g.a === me() ? `<button class="btn xs" data-a="liveAny" data-g="${g.id}">📺 En vivo</button>` : '')}</div>`).join('') : '<div class="muted small">No hay partidos.</div>'}</div>`;
}

// ======================= MODO SIMULADOR =======================
function gameCard(g: Game, today: boolean) {
  const W0 = w(); const s = W0.s;
  const p = winProb(g.h, g.a, true);
  const sr = g.series ? s.series.find(x => x.id === g.series) : null;
  const tag = g.kind === 'po' && sr ? `Playoffs · ${T(sr.hi).abbr} ${sr.wHi}-${sr.wLo} ${T(sr.lo).abbr}` : g.kind === 'playin' ? 'Play-in' : '';
  const side = (id: string, score: number, won: boolean) => `<div class="row" style="gap:10px">${badge(id, 40)}<div class="grow"><b class="cond" style="font-size:18px">${esc(T(id).name)}</b><div class="muted tiny">${recStr(id)}</div></div><b class="cond" style="font-size:30px;${g.played && !won ? 'opacity:.45' : ''}">${g.played ? score : ''}</b></div>`;
  return `<div class="card flat" style="padding:14px">
    ${tag ? `<div class="lab" style="margin-bottom:8px">${tag}</div>` : ''}
    ${side(g.a, g.as, g.as > g.hs)}<div style="height:8px"></div>${side(g.h, g.hs, g.hs > g.as)}
    <div class="row" style="margin-top:12px">${g.played ? `<span class="tag green">Final${g.ot ? ` ${g.ot > 1 ? g.ot : ''}OT` : ''}</span><div class="grow"></div><button class="btn sm" data-a="box" data-g="${g.id}">Box score</button>`
      : today && C().sim ? `<span class="muted tiny">${T(g.h).abbr} ${Math.round(p * 100)} %</span><div class="grow"></div><button class="btn sm" data-a="liveAny" data-g="${g.id}">📺 Ver en vivo</button><button class="btn sm pri" data-a="simOne" data-g="${g.id}">⚡ Simular</button>`
      : today && (g.h === me() || g.a === me()) && !C().clubless ? `<span class="muted tiny">Tu partido de hoy</span><div class="grow"></div><button class="btn sm pri" data-a="playToday">Jugar ▸</button>`
        : `<span class="muted tiny">Pronóstico: ${T(g.h).abbr} ${Math.round(p * 100)} % · ${T(g.a).abbr} ${Math.round((1 - p) * 100)} %</span>`}</div></div>`;
}
function jornada(extra = '') {
  const W0 = w(); const s = W0.s;
  if (!['regular', 'playin', 'playoffs'].includes(s.phase)) return head(seasonLabel(s.year), 'Jornada', extra) + `<div class="card empty">${phaseBlurb()}. Los partidos vuelven con la nueva temporada.</div>`;
  const days = [...new Set(s.games.map(g => g.day))].sort((a, b) => a - b);
  let day = S.ui.jDay ?? s.day; if (!days.includes(day)) day = days.filter(d => d <= day).pop() ?? days[0];
  const idx = days.indexOf(day); const prev = days[idx - 1], next = days[idx + 1];
  const isToday = day === s.day;
  const list = (isToday ? [...todayGames(W0), ...s.games.filter(g => g.day === day && g.played)] : s.games.filter(g => g.day === day))
    .filter((g, i, arr) => arr.indexOf(g) === i).sort((a, b) => Number(a.played) - Number(b.played) || a.id - b.id);
  const pending = isToday && list.some(g => !g.played) && C().sim;
  const nav = `<div class="row" style="gap:8px">${prev != null ? `<button class="btn" data-a="jDay" data-v="${prev}">◀</button>` : ''}<div style="text-align:center;min-width:180px"><div class="lab">${isToday ? 'Hoy' : day < s.day ? 'Jugada' : 'Próxima'}</div><div class="cond" style="font-size:20px">${dayLabel(s.year, day)}</div></div>${next != null ? `<button class="btn" data-a="jDay" data-v="${next}">▶</button>` : ''}${!isToday ? `<button class="btn sm" data-a="jDay" data-v="${s.day}">Ir a hoy</button>` : ''}</div>`;
  const acts = pending ? `<button class="btn pri" data-a="advance">Simular el resto de la jornada</button>` : day > s.day && s.phase === 'regular' ? `<button class="btn pri" data-a="simToDay" data-day="${day}">Simular hasta esta fecha</button>` : '';
  return head(`${seasonLabel(s.year)} · ${PHASE_NAME[s.phase]}`, 'Jornada', `<div class="row" style="gap:12px">${extra}${nav}</div>`)
    + `<div class="row" style="margin-bottom:12px"><span class="muted">${list.length} partido${list.length === 1 ? '' : 's'}${isToday ? ` · ${list.filter(g => g.played).length} jugados` : ''}</span><div class="grow"></div>${acts}</div>`
    + (list.length ? `<div class="grid g3">${list.map(g => gameCard(g, isToday)).join('')}</div>` : '<div class="card empty">No hay partidos este día.</div>');
}
function simHome() {
  const W0 = w(); const s = W0.s;
  const played = s.games.filter(g => g.played && g.kind === 'reg').length, total = s.games.filter(g => g.kind === 'reg').length;
  const lead = (cf: Conf) => W0.standings(cf)[0];
  const elig = s.players.filter(p => p.team && p.st.gp >= Math.max(1, played / 30 * 0.5));
  const mvp = elig.slice().sort((a, b) => W0.awardScore(b, b.st) - W0.awardScore(a, a.st)).slice(0, 5);
  const inSeason = ['regular', 'playin', 'playoffs'].includes(s.phase);
  const today = inSeason ? todayGames(W0) : [];
  const ldr = (lab: string, f: (p: Player) => number) => { const top = elig.slice().sort((a, b) => f(b) - f(a)).slice(0, 3); return `<div style="margin-bottom:10px"><div class="lab" style="margin-bottom:4px">${lab}</div>${top.map((p, i) => `<div class="row small" style="padding:3px 0">${badge(p.team!, 18)}<span class="grow">${pname(p)}</span><b class="cond" style="font-size:${i ? 14 : 17}px">${f(p).toFixed(1)}</b></div>`).join('')}</div>`; };
  return `${head(`${seasonLabel(s.year)} · ${PHASE_NAME[s.phase]}`, 'Liga NBA')}
  <div class="grid g-hero">
    <div class="card"><div class="ttl"><h3>${inSeason ? `Jornada · ${dayLabel(s.year, s.day)}` : phaseBlurb()}</h3><div class="grow"></div>${inSeason ? '<button class="btn sm" data-a="go" data-s="schedule">Ver jornada completa</button>' : ''}</div>
      ${today.length ? `<div class="grid g2">${today.slice(0, 6).map(g => gameCard(g, true)).join('')}</div>${today.length > 6 ? `<div class="muted small" style="margin-top:8px">y ${today.length - 6} partidos más…</div>` : ''}` : `<div class="muted">${inSeason ? 'Hoy no hay partidos.' : 'La liga está en temporada baja: la IA maneja el draft, las renovaciones y la agencia libre.'}</div>`}</div>
    <div class="grid g2" style="align-content:start">
      ${kpi('Temporada', `${played}/${total}`, 'partidos jugados')}
      ${kpi('Campeón vigente', s.awards[s.year - 1]?.champ ? T(s.awards[s.year - 1].champ!).abbr : '—', s.awards[s.year - 1]?.champ ? esc(T(s.awards[s.year - 1].champ!).name) : 'Primera temporada')}
      ${kpi('Líder del Este', lead('E') ? T(lead('E').id).abbr : '—', lead('E') ? `${lead('E').w}-${lead('E').l}` : '')}
      ${kpi('Líder del Oeste', lead('W') ? T(lead('W').id).abbr : '—', lead('W') ? `${lead('W').w}-${lead('W').l}` : '')}
    </div>
  </div>
  <div class="grid g4" style="margin-top:14px">
    <div class="card"><div class="ttl"><h3>Este</h3></div>${miniStandings('E')}</div>
    <div class="card"><div class="ttl"><h3>Oeste</h3></div>${miniStandings('W')}</div>
    <div class="card"><div class="ttl"><h3>Carrera al MVP</h3></div>${mvp.map((p, i) => `<div class="row small" style="padding:5px 0;border-bottom:1px solid var(--line)"><b class="cond" style="width:16px">${i + 1}</b>${badge(p.team!, 22)}<span class="grow">${pname(p)}</span><span class="muted">${avg(p.st.pts, p.st.gp)} / ${avg(p.st.oreb + p.st.dreb, p.st.gp)} / ${avg(p.st.ast, p.st.gp)}</span></div>`).join('') || '<span class="muted small">Sin partidos todavía.</span>'}</div>
    <div class="card"><div class="ttl"><h3>Líderes</h3></div>${elig.length ? ldr('Puntos', p => p.st.pts / p.st.gp) + ldr('Rebotes', p => (p.st.oreb + p.st.dreb) / p.st.gp) + ldr('Asistencias', p => p.st.ast / p.st.gp) : '<span class="muted small">Sin partidos todavía.</span>'}</div>
  </div>
  <div style="margin-top:14px">${newsCard(12)}</div>`;
}

// ======================= PLANTEL =======================
function roster() {
  const W0 = w(); const team = me(); const y = W0.s.year; const cy = capYear();
  const tab = tabv('rosterTab', 'ratings');
  const sortK = S.ui.rosterSort ?? 'ovr';
  let ps = W0.roster(team);
  const key: Record<string, (p: Player) => number> = { ovr: p => p.ovr, pot: p => p.pot, age: p => -age(p, y), sal: p => salaryOf(p, cy), ppg: p => p.st.gp ? p.st.pts / p.st.gp : 0, min: p => p.st.gp ? p.st.min / p.st.gp : 0, pos: p => -POSITIONS.indexOf(p.pos) };
  ps = ps.sort((a, b) => (key[sortK] ?? key.ovr)(b) - (key[sortK] ?? key.ovr)(a));
  const th = (_k: string, l: string, n = true) => `<th class="${n ? 'n' : ''}">${l}</th>`;
  const rows = ps.map(p => {
    const r = statRow(p.st);
    const st = p.inj ? `<span class="tag red" title="${esc(p.inj.what)}">🚑 ${p.inj.games}</span>` : p.energy < 75 ? '<span class="tag gold">Cansado</span>' : '';
    if (tab === 'contracts') {
      return `<tr><td class="muted">${esc(p.num)}</td><td>${pname(p)} ${st}</td><td>${posTag(p)}</td><td class="n">${age(p, y)}</td><td>${ovr(p.ovr)}</td>${[0, 1, 2, 3].map(i => { const v = p.contract ? p.contract.sal[cy + i - p.contract.start] : 0; return `<td class="n">${v ? money(v) : '<span class="muted">—</span>'}</td>`; }).join('')}<td>${p.contract?.rookie ? '<span class="tag blue">Novato</span>' : ''}${p.bird >= 3 ? ' <span class="tag green" title="Derechos Bird: puedes renovarlo pasándote del tope">Bird</span>' : ''}</td><td><button class="btn xs red" data-a="cut" data-id="${p.id}">Cortar</button></td></tr>`;
    }
    if (tab === 'stats') return `<tr><td class="muted">${esc(p.num)}</td><td>${pname(p)} ${st}</td><td>${posTag(p)}</td><td class="n">${p.st.gp}</td><td class="n">${r.mpg}</td><td class="n"><b>${r.ppg}</b></td><td class="n">${r.rpg}</td><td class="n">${r.apg}</td><td class="n">${r.spg}</td><td class="n">${r.bpg}</td><td class="n">${r.fg}</td><td class="n">${r.tp}</td><td class="n">${r.ft}</td><td class="n">${p.st.gp ? (p.st.pm / p.st.gp >= 0 ? '+' : '') + (p.st.pm / p.st.gp).toFixed(1) : ''}</td></tr>`;
    return `<tr><td class="muted">${esc(p.num)}</td><td>${pname(p)} ${st}</td><td>${posTag(p)}</td><td class="n">${age(p, y)}</td><td>${ovr(p.ovr)}</td><td>${ovr(p.pot)}</td><td class="n muted">${ht(p.ht)}</td><td>${ctry(p.country)}</td><td class="n">${money(salaryOf(p, cy))}</td><td class="n muted">${yearsLeft(p, cy)}</td><td class="n">${r.ppg}</td><td class="n">${r.rpg}</td><td class="n">${r.apg}</td><td><span class="energy"><i style="width:${p.energy}%"></i></span></td></tr>`;
  }).join('');
  const hdr = tab === 'contracts' ? `<tr><th>#</th><th>Jugador</th><th>Pos</th>${th('age', 'Edad')}<th>Niv</th>${[0, 1, 2, 3].map(i => `<th class="n">${seasonLabel(cy + i)}</th>`).join('')}<th></th><th></th></tr>`
    : tab === 'stats' ? `<tr><th>#</th><th>Jugador</th><th>Pos</th><th class="n">PJ</th>${th('min', 'MIN')}${th('ppg', 'PTS')}<th class="n">REB</th><th class="n">AST</th><th class="n">ROB</th><th class="n">TAP</th><th class="n">TC%</th><th class="n">3P%</th><th class="n">TL%</th><th class="n">+/-</th></tr>`
      : `<tr><th>#</th><th>Jugador</th>${th('pos', 'Pos', false)}${th('age', 'Edad')}${th('ovr', 'Niv', false)}${th('pot', 'Pot', false)}<th class="n">Alt</th><th></th>${th('sal', 'Salario')}<th class="n">Años</th>${th('ppg', 'PTS')}<th class="n">REB</th><th class="n">AST</th><th>Energía</th></tr>`;
  const n = ps.length;
  return `${head('Plantel', `${esc(T(team).name)} · ${n} jugadores`, tabs('rosterTab', [['ratings', 'Nivel'], ['stats', 'Estadísticas'], ['contracts', 'Contratos']], 'ratings'))}
    ${n > 15 ? `<div class="card" style="margin-bottom:12px;border-color:rgba(251,191,36,.4)">⚠️ Tienes ${n} jugadores: el máximo es 15. Corta a alguien antes de que empiece la temporada (si no, se corta al de menor nivel).</div>` : ''}
    ${n < 13 ? `<div class="card" style="margin-bottom:12px;border-color:rgba(251,191,36,.4)">⚠️ Tienes ${n} jugadores: la NBA exige un mínimo de 13 (14 en temporada). <button class="btn sm" data-a="go" data-s="fa">Buscar agentes libres</button></div>` : ''}
    <div class="card"><div class="scroll"><table class="t" data-sk="roster-${tab}"><thead>${hdr}</thead><tbody>${rows}</tbody></table></div></div>`;
}

// ======================= ROTACIÓN =======================
function rotation() {
  const W0 = w(); const team = me(); const TS = W0.s.teams[team];
  const av = W0.available(team);
  const auto = autoRotation(av, 9 + Math.round(TS.coachRating));
  const starters = TS.starters && TS.starters.length === 5 && TS.starters.every(id => av.some(p => p.id === id)) ? TS.starters : auto.starters;
  const mins: Record<number, number> = { ...auto.mins, ...(TS.mins ?? {}) };
  const total = av.reduce((s, p) => s + (mins[p.id] ?? 0), 0);
  const bench = av.filter(p => !starters.includes(p.id)).sort((a, b) => (mins[b.id] ?? 0) - (mins[a.id] ?? 0) || b.ovr - a.ovr);
  const inj = W0.roster(team).filter(p => p.inj);
  const slot = (id: number, i: number) => {
    const p = W0.p(id);
    return `<div class="card flat" style="padding:12px;text-align:center;border-top:3px solid var(--c1)">
      <div class="lab">${POSITIONS[i]} · ${POS_NAME[POSITIONS[i]]}</div>
      <div style="margin:8px 0">${ovr(p.ovr, true)}</div>
      <div class="cond" style="font-size:17px">${pname(p)}</div><div class="muted small">${POS_NAME[p.pos]}${p.st.gp ? ' · ' + avg(p.st.pts, p.st.gp) + ' PTS' : ''}</div>
      <select style="margin-top:8px;width:100%" data-on="setStarter" data-i="${i}">${av.map(q => `<option value="${q.id}" ${q.id === id ? 'selected' : ''}>${esc(shortName(q))} (${q.pos} ${q.ovr})</option>`).join('')}</select></div>`;
  };
  const minRow = (p: Player) => `<tr><td>${starters.includes(p.id) ? '<span class="tag green">Titular</span>' : ''}</td><td>${pname(p)}</td><td>${posTag(p)}</td><td>${ovr(p.ovr)}</td><td style="width:40%"><input type="range" min="0" max="44" step="1" value="${mins[p.id] ?? 0}" data-on="setMin" data-id="${p.id}"></td><td class="n"><b>${mins[p.id] ?? 0}</b> min</td><td class="n muted">${p.st.gp ? avg(p.st.min, p.st.gp) : ''}</td></tr>`;
  const tac = TS.tactics;
  const tseg = (k: keyof Tactics, opts: [string, string][]) => `<div class="seg">${opts.map(([v, l]) => `<button class="${String(tac[k]) === v ? 'on' : ''}" data-a="tac" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div>`;
  return `${head('Cuerpo técnico', 'Rotación y tácticas', `<button class="btn" data-a="autoRot">↺ Rotación automática</button>`)}
    <div class="grid g-hero">
      <div class="col">
        <div class="card"><div class="ttl"><h3>Quinteto titular</h3><div class="grow"></div><span class="muted small">${TS.starters ? 'Elegido por ti' : 'Automático (el mejor disponible por puesto)'}</span></div>
          <div class="grid" style="grid-template-columns:repeat(5,minmax(0,1fr));gap:10px">${starters.map(slot).join('')}</div></div>
        <div class="card"><div class="ttl"><h3>Minutos por partido</h3><div class="grow"></div><span class="pill ${Math.abs(total - 240) > 12 ? 'warn' : ''}">Total ${total} / 240</span></div>
          <p class="muted small" style="margin-top:-4px">El motor reparte los minutos reales según estos objetivos, el cansancio, las faltas y el marcador. Con más de 240 los titulares descansan menos de lo que quisieras.</p>
          <table class="t"><thead><tr><th></th><th>Jugador</th><th>Pos</th><th>Niv</th><th>Objetivo</th><th></th><th class="n">Prom.</th></tr></thead><tbody>${starters.map(id => minRow(W0.p(id))).join('')}${bench.map(minRow).join('')}</tbody></table>
          ${inj.length ? `<div class="muted small" style="margin-top:8px">Lesionados: ${inj.map(p => `${esc(shortName(p))} (${p.inj!.games} PJ)`).join(', ')}</div>` : ''}</div>
      </div>
      <div class="col">
        <div class="card"><h3>Ritmo</h3>${tseg('pace', [['slow', 'Lento'], ['normal', 'Normal'], ['fast', 'Rápido']])}<p class="muted small">Rápido: más posesiones y contraataques, más cansancio.</p></div>
        <div class="card"><h3>Enfoque ofensivo</h3>${tseg('focus', [['inside', 'Pintura'], ['balanced', 'Equilibrado'], ['outside', 'Triples']])}<p class="muted small">Pintura: más tiros cerca del aro y faltas. Triples: más volumen desde afuera.</p></div>
        <div class="card"><h3>Defensa</h3>${tseg('defense', [['man', 'Individual'], ['switch', 'Cambios'], ['zone', 'Zona 2-3']])}<p class="muted small">Cambios: menos tiros abiertos con jugadores versátiles. Zona: protege la pintura, concede triples.</p></div>
        <div class="card"><h3>Opciones</h3>
          <label class="row" style="padding:6px 0"><input type="checkbox" data-on="tacChk" data-k="crash" ${tac.crash ? 'checked' : ''}> <span><b>Ir al rebote ofensivo</b><br><span class="muted small">Más segundas oportunidades, más contraataques en contra</span></span></label>
          <label class="row" style="padding:6px 0"><input type="checkbox" data-on="tacChk" data-k="press" ${tac.press ? 'checked' : ''}> <span><b>Presión toda la cancha</b><br><span class="muted small">Más robos, más faltas y cansancio</span></span></label></div>
      </div>
    </div>`;
}

// ======================= CALENDARIO =======================
function schedule() {
  const W0 = w(); const team = me(); const s = W0.s;
  const tab = tabv('schedTab', C().clubless ? 'today' : 'mine');
  const tabsH = tabs('schedTab', C().clubless ? [['today', 'Jornada']] : [['mine', 'Mi calendario'], ['today', 'Jornada']], 'mine');
  if (tab !== 'mine' || C().clubless) return jornada(tabsH);
  const gs = s.games.filter(g => g.h === team || g.a === team);
  const byDay = new Map(gs.map(g => [g.day, g]));
  // meses de la temporada (octubre a junio)
  const months: { y: number; m: number }[] = [];
  const first = dayDate(s.year, 0), lastDay = Math.max(...s.games.map(g => g.day), s.day);
  const last = dayDate(s.year, lastDay);
  for (let d = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1)); d <= last; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) months.push({ y: d.getUTCFullYear(), m: d.getUTCMonth() });
  const today = dayDate(s.year, Math.min(s.day, lastDay));
  let mi = S.ui.calM ?? months.findIndex(x => x.y === today.getUTCFullYear() && x.m === today.getUTCMonth());
  if (mi < 0 || mi >= months.length) mi = 0;
  const { y, m } = months[mi];
  const start = Date.UTC(y, m, 1), dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const lead = (new Date(start).getUTCDay() + 6) % 7; // lunes primero
  const day0 = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate());
  const mGames = gs.filter(g => { const dd = dayDate(s.year, g.day); return dd.getUTCFullYear() === y && dd.getUTCMonth() === m; });
  const mw = mGames.filter(g => g.played && (g.hs > g.as) === (g.h === team)).length, ml = mGames.filter(g => g.played).length - mw;
  const cells: string[] = [];
  for (let i = 0; i < lead; i++) cells.push('<div class="cal-c off"></div>');
  for (let dn = 1; dn <= dim; dn++) {
    const gd = Math.round((Date.UTC(y, m, dn) - day0) / 864e5);
    const g = byDay.get(gd); const isToday = gd === s.day && ['regular', 'playin', 'playoffs'].includes(s.phase);
    let inner = '';
    if (g) {
      const home = g.h === team, opp = home ? g.a : g.h; const won = g.played && (g.hs > g.as) === home;
      inner = `<div class="row" style="gap:6px;margin-top:4px">${badge(opp, 30)}<div style="min-width:0"><div class="tiny muted">${home ? 'vs' : '@'} ${T(opp).abbr}${g.kind === 'po' ? ' · PO' : g.kind === 'playin' ? ' · PI' : ''}</div>${g.played ? `<b class="${won ? 'good' : 'bad'}" style="font-size:12.5px">${won ? 'G' : 'P'} ${home ? g.hs : g.as}-${home ? g.as : g.hs}${g.ot ? ' OT' : ''}</b>` : `<span class="tiny muted">${recStr(opp)}</span>`}</div></div>`;
    }
    const act = g ? (g.played ? `data-a="box" data-g="${g.id}"` : isToday ? 'data-a="playToday"' : '') : '';
    cells.push(`<div class="cal-c ${g ? 'has' : ''} ${act ? 'click' : ''} ${g && !g.played ? (g.h === team ? 'home' : 'away') : ''}" ${act} style="${isToday ? 'outline:2px solid var(--acc);' : ''}${g?.played ? `border-left:3px solid ${(g.hs > g.as) === (g.h === team) ? 'var(--good)' : 'var(--bad)'}` : ''}"><div class="cal-n">${dn}</div>${inner}</div>`);
  }
  const monthName = new Date(start).toLocaleDateString('es-CL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const home = gs.filter(g => g.h === team && g.kind === 'reg'), rest = gs.filter(g => !g.played && g.kind === 'reg');
  const next = gs.filter(g => !g.played).sort((a, b) => a.day - b.day).slice(0, 5);
  return head('Calendario', 'Tus partidos', tabsH)
    + `<div class="grid g-hero"><div class="card"><div class="ttl">${mi > 0 ? `<button class="btn sm" data-a="calM" data-v="${mi - 1}">◀</button>` : ''}<h3 style="flex:1;text-align:center;font-size:18px;color:var(--tx)">${esc(monthName)}</h3>${mi < months.length - 1 ? `<button class="btn sm" data-a="calM" data-v="${mi + 1}">▶</button>` : ''}</div>
      <div class="cal">${['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(d => `<div class="cal-h">${d}</div>`).join('')}${cells.join('')}</div>
      <div class="row small muted" style="margin-top:10px;gap:16px"><span>${mGames.length} partidos este mes${mw + ml ? ` · ${mw}-${ml}` : ''}</span><span>▮ <span class="good">ganado</span> / <span class="bad">perdido</span></span><span>El recuadro marca hoy</span></div></div>
      <div class="col"><div class="card"><h3>Próximos partidos</h3>${next.map(g => { const hm = g.h === team, opp = hm ? g.a : g.h; return `<div class="row small" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="muted" style="width:56px">${dayLabel(s.year, g.day).replace(/ \d{4}$/, '')}</span>${badge(opp, 22)}<span class="grow">${hm ? 'vs' : '@'} ${esc(T(opp).name)}</span><span class="muted">${Math.round(winProb(team, opp, hm) * 100)} %</span></div>`; }).join('') || '<div class="muted small">No quedan partidos.</div>'}</div>
        <div class="card"><h3>Temporada</h3><div class="row small" style="justify-content:space-between;padding:4px 0"><span>Local</span><b>${W0.s.teams[team].hw}-${W0.s.teams[team].hl}</b></div><div class="row small" style="justify-content:space-between;padding:4px 0"><span>Visita</span><b>${W0.s.teams[team].w - W0.s.teams[team].hw}-${W0.s.teams[team].l - W0.s.teams[team].hl}</b></div><div class="row small" style="justify-content:space-between;padding:4px 0"><span>Partidos por jugar</span><b>${rest.length} (${rest.filter(g => g.h === team).length} de local)</b></div><div class="row small" style="justify-content:space-between;padding:4px 0"><span>Partidos de local en total</span><b>${home.length}</b></div></div></div></div>`;
}

// ======================= CLASIFICACIÓN =======================
function standings() {
  const W0 = w(); const tab = tabv('stTab', 'conf');
  const table = (rows: ReturnType<World0['standings']>, cuts: boolean) => {
    const L = rows[0];
    return `<table class="t" data-sk="st"><thead><tr><th>#</th><th>Equipo</th><th class="n">G</th><th class="n">P</th><th class="n">%</th><th class="n">Dif.</th><th class="n">Local</th><th class="n">Visita</th><th class="n">Conf</th><th class="n">Últ. 10</th><th class="n">Racha</th><th class="n">PF</th><th class="n">PC</th><th class="n">+/-</th></tr></thead><tbody>${rows.map((t, i) => {
      const gp = t.w + t.l; const l10 = t.last; const lw = l10.split('').filter(x => x === 'W').length;
      return `<tr class="${t.id === me() && !C().clubless ? 'me' : ''} ${cuts && i === 5 ? 'cut' : cuts && i === 9 ? 'cut2' : ''}"><td class="muted">${i + 1}</td><td><span class="row click" data-a="team" data-t="${t.id}" style="gap:8px">${badge(t.id, 22)}<b>${esc(T(t.id).city)} ${esc(T(t.id).name)}</b>${cuts && i < 6 ? '' : cuts && i < 10 ? ' <span class="tag">PI</span>' : ''}</span></td><td class="n"><b>${t.w}</b></td><td class="n">${t.l}</td><td class="n">${gp ? pct(t).toFixed(3).replace(/^0/, '') : '.000'}</td><td class="n muted">${i ? W0.gamesBehind(t, L).toFixed(1) : '—'}</td><td class="n">${t.hw}-${t.hl}</td><td class="n">${t.w - t.hw}-${t.l - t.hl}</td><td class="n">${t.cw}-${t.cl}</td><td class="n">${l10 ? `${lw}-${l10.length - lw}` : ''}</td><td class="n">${t.streak ? (t.streak > 0 ? 'G' : 'P') + Math.abs(t.streak) : ''}</td><td class="n">${gp ? (t.pf / gp).toFixed(1) : ''}</td><td class="n">${gp ? (t.pa / gp).toFixed(1) : ''}</td><td class="n ${t.pf >= t.pa ? 'good' : 'bad'}">${gp ? ((t.pf - t.pa) / gp >= 0 ? '+' : '') + ((t.pf - t.pa) / gp).toFixed(1) : ''}</td></tr>`;
    }).join('')}</tbody></table>`;
  };
  let body = '';
  if (tab === 'conf') body = `<div class="grid">${(['E', 'W'] as Conf[]).map(cf => `<div class="card"><h3>Conferencia ${cf === 'E' ? 'Este' : 'Oeste'}</h3><div class="scroll">${table(W0.standings(cf), true)}</div><div class="muted tiny" style="margin-top:8px">1-6: playoffs directos · 7-10: play-in</div></div>`).join('')}</div>`;
  else if (tab === 'div') body = `<div class="grid g2">${(['E', 'W'] as Conf[]).flatMap(cf => DIVS[cf].map(d => `<div class="card"><h3>${d}</h3>${table(W0.standings(cf).filter(t => T(t.id).div === d), false)}</div>`)).join('')}</div>`;
  else body = `<div class="card"><div class="scroll">${table(W0.standings(), false)}</div></div>`;
  return head(seasonLabel(W0.s.year), 'Clasificación', tabs('stTab', [['conf', 'Conferencias'], ['div', 'Divisiones'], ['league', 'Liga']], 'conf')) + body;
}
type World0 = ReturnType<typeof W>;

// ======================= ESTADÍSTICAS =======================
const STATS: [string, string, (s: StatLine) => number, number][] = [
  ['pts', 'Puntos', s => s.pts / s.gp, 1], ['reb', 'Rebotes', s => (s.oreb + s.dreb) / s.gp, 1], ['ast', 'Asistencias', s => s.ast / s.gp, 1], ['stl', 'Robos', s => s.stl / s.gp, 1],
  ['blk', 'Tapones', s => s.blk / s.gp, 1], ['tpm', 'Triples', s => s.tpm / s.gp, 1], ['fg', 'TC %', s => (s.fga >= s.gp * 5 ? s.fgm / s.fga : 0) * 100, 1], ['tp', '3P %', s => (s.tpa >= s.gp * 2.5 ? s.tpm / s.tpa : 0) * 100, 1],
];
function stats() {
  const W0 = w(); const po = tabv('statSeason', 'reg') === 'po';
  const line = (p: Player) => (po ? p.po : p.st);
  const all = W0.s.players.filter(p => p.team && !p.retired && line(p).gp > 0);
  const minGp = po ? 1 : Math.max(1, Math.round(Math.max(...Object.values(W0.s.teams).map(t => t.w + t.l), 0) * 0.55));
  const elig = all.filter(p => line(p).gp >= minGp);
  const sortK = S.ui.statSort ?? 'pts';
  const st = STATS.find(x => x[0] === sortK) ?? STATS[0];
  const filt = S.ui.statTeam ?? 'all';
  const list = elig.filter(p => filt === 'all' || p.team === filt || (filt === 'pos' + p.pos)).sort((a, b) => st[2](line(b)) - st[2](line(a))).slice(0, 250);
  const leaders = STATS.slice(0, 8).map(([k, l, f]) => { const top = elig.slice().sort((a, b) => f(line(b)) - f(line(a))).slice(0, 5); return `<div class="card"><div class="ttl"><h3>${l}</h3></div>${top.map((p, i) => `<div class="row small" style="padding:4px 0;${i === 0 ? 'font-size:14px' : ''}"><span class="muted" style="width:14px">${i + 1}</span>${badge(p.team!, i === 0 ? 26 : 18)}<span class="grow">${pname(p)}</span><b class="cond" style="font-size:${i === 0 ? 20 : 15}px">${f(line(p)).toFixed(1)}</b></div>`).join('') || '<span class="muted small">—</span>'}</div>`; }).join('');
  const th = (_k: string, l: string) => `<th class="n">${l}</th>`;
  return `${head(`${seasonLabel(W0.s.year)} · ${po ? 'Playoffs' : 'Temporada regular'}`, 'Estadísticas', tabs('statSeason', [['reg', 'Temporada'], ['po', 'Playoffs']], 'reg'))}
    <div class="grid g4">${leaders}</div>
    <div class="card" style="margin-top:14px"><div class="ttl"><h3>Jugadores (mínimo ${minGp} PJ)</h3><div class="grow"></div>
      <select data-on="statTeam"><option value="all">Toda la liga</option>${POSITIONS.map(p => `<option value="pos${p}" ${filt === 'pos' + p ? 'selected' : ''}>${POS_NAME[p]}s</option>`).join('')}${TEAMS.map(t => `<option value="${t.id}" ${filt === t.id ? 'selected' : ''}>${esc(t.city)} ${esc(t.name)}</option>`).join('')}</select></div>
      <div class="scroll"><table class="t" data-sk="stats"><thead><tr><th>#</th><th>Jugador</th><th>Eq</th><th class="n">PJ</th><th class="n">MIN</th>${th('pts', 'PTS')}${th('reb', 'REB')}${th('ast', 'AST')}${th('stl', 'ROB')}${th('blk', 'TAP')}${th('tpm', '3PM')}${th('fg', 'TC%')}${th('tp', '3P%')}<th class="n">TL%</th></tr></thead>
      <tbody>${list.map((p, i) => { const s = line(p); const r = statRow(s); return `<tr class="${p.team === me() ? 'me' : ''}"><td class="muted">${i + 1}</td><td>${pname(p)}</td><td>${badge(p.team!, 18)}</td><td class="n">${s.gp}</td><td class="n">${r.mpg}</td><td class="n"><b>${r.ppg}</b></td><td class="n">${r.rpg}</td><td class="n">${r.apg}</td><td class="n">${r.spg}</td><td class="n">${r.bpg}</td><td class="n">${avg(s.tpm, s.gp)}</td><td class="n">${r.fg}</td><td class="n">${r.tp}</td><td class="n">${r.ft}</td></tr>`; }).join('')}</tbody></table></div></div>`;
}

// ======================= PLAYOFFS =======================
function playoffs() {
  const W0 = w(); const s = W0.s;
  const pig = W0.playinGames();
  const seriesBox = (id: string | null, sr = id ? s.series.find(x => x.id === id) : undefined) => {
    if (!sr) return `<div class="series" style="opacity:.35"><div class="st">—</div><div class="st">—</div></div>`;
    const row = (t: string, seed: number, wins: number) => `<div class="st ${sr.winner ? (sr.winner === t ? 'win' : 'lose') : ''}"><span class="muted tiny" style="width:12px">${seed}</span>${badge(t, 20)}<span class="click" data-a="team" data-t="${t}">${T(t).abbr}</span><span class="w">${wins}</span></div>`;
    return `<div class="series click" data-a="seriesInfo" data-id="${sr.id}" style="${sr.hi === me() || sr.lo === me() ? 'border-color:var(--acc)' : ''}">${row(sr.hi, sr.hiSeed, sr.wHi)}${row(sr.lo, sr.loSeed, sr.wLo)}</div>`;
  };
  if (!s.series.length && !pig.length) {
    // proyección
    const proj = (cf: Conf) => W0.standings(cf).slice(0, 10);
    return head(seasonLabel(s.year), 'Playoffs', '') + `<div class="card"><h3>Si los playoffs empezaran hoy</h3><div class="grid g2">${(['E', 'W'] as Conf[]).map(cf => `<div><div class="lab" style="margin-bottom:6px">${cf === 'E' ? 'Este' : 'Oeste'}</div>${proj(cf).map((t, i) => `<div class="row small" style="padding:4px 0;${i === 6 ? 'border-top:1px dashed var(--line2);margin-top:4px;padding-top:8px' : ''}"><span class="muted" style="width:16px">${i + 1}</span>${badge(t.id, 20)}<span class="grow">${esc(T(t.id).name)}</span><span>${t.w}-${t.l}</span>${i >= 6 ? '<span class="tag">Play-in</span>' : ''}</div>`).join('')}</div>`).join('')}</div></div>`;
  }
  const col = (r: number, cf: string) => s.series.filter(x => x.round === r && x.conf === cf);
  const order1 = ['1v8', '4v5', '3v6', '2v7'];
  const sort1 = (cf: string) => order1.map(k => col(1, cf).find(x => x.id.endsWith(k))?.id ?? null);
  const pad = (arr: (string | null)[], n: number) => { const a = arr.slice(); while (a.length < n) a.push(null); return a; };
  const ids = (r: number, cf: string) => col(r, cf).map(x => x.id);
  const fin = s.series.find(x => x.round === 4);
  const champ = fin?.winner;
  const bracket = s.series.length ? `<div class="card"><div class="bracket">
      <div class="bcol">${sort1('W').map(id => seriesBox(id)).join('')}</div>
      <div class="bcol">${pad(ids(2, 'W'), 2).map(id => seriesBox(id)).join('')}</div>
      <div class="bcol">${pad(ids(3, 'W'), 1).map(id => seriesBox(id)).join('')}</div>
      <div class="bcol" style="text-align:center"><div class="lab">Finales NBA</div>${seriesBox(fin?.id ?? null)}${champ ? `<div style="margin-top:12px">${badge(champ, 72)}<div class="cond" style="font-size:18px;margin-top:6px">🏆 ${esc(T(champ).name)}</div></div>` : ''}</div>
      <div class="bcol">${pad(ids(3, 'E'), 1).map(id => seriesBox(id)).join('')}</div>
      <div class="bcol">${pad(ids(2, 'E'), 2).map(id => seriesBox(id)).join('')}</div>
      <div class="bcol">${sort1('E').map(id => seriesBox(id)).join('')}</div>
    </div><div class="row muted tiny" style="justify-content:space-between;margin-top:8px"><span>◀ Oeste</span><span>Este ▶</span></div></div>` : '';
  const pi = pig.length ? `<div class="card" style="margin-bottom:14px"><h3>Play-in</h3><div class="grid g2">${(['E', 'W'] as Conf[]).map(cf => `<div>${pig.filter(g => g.series!.startsWith(`PI-${cf}`)).map(g => `<div class="row small" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="lab" style="width:70px">${g.series!.endsWith('78') ? '7.º vs 8.º' : g.series!.endsWith('910') ? '9.º vs 10.º' : 'Decisivo'}</span>${badge(g.a, 20)}${T(g.a).abbr} <b>${g.played ? g.as : ''}</b><span class="muted">@</span><b>${g.played ? g.hs : ''}</b> ${T(g.h).abbr}${badge(g.h, 20)}<span class="grow"></span>${g.played ? `<button class="btn xs" data-a="box" data-g="${g.id}">Box</button>` : ''}</div>`).join('')}</div>`).join('')}</div></div>` : '';
  return head(seasonLabel(s.year), 'Playoffs', '') + pi + bracket;
}

// ======================= TRASPASOS =======================
function trade() {
  const W0 = w(); const y = tradeYear(W0); const mine = me();
  const u = S.ui; u.tr ??= { them: '', give: [], get: [], giveK: [], getK: [] };
  const tr = u.tr as { them: string; give: number[]; get: number[]; giveK: string[]; getK: string[] };
  const closed = tradeWindowOpen(W0);
  const others = TEAMS.filter(t => t.id !== mine);
  const them = tr.them || '';
  const offer = buildOffer();
  const ev = them ? evalTrade(W0, offer) : null;
  const side = (team: string, sel: number[], selK: string[], key: 'give' | 'get') => {
    const ps = W0.roster(team).sort((a, b) => b.ovr - a.ovr);
    const ks = W0.s.teams[team].picks.slice().sort((a, b) => a.year - b.year || a.rd - b.rd);
    return `<div class="card"><div class="ttl">${badge(team, 32)}<div><div class="cond" style="font-size:18px">${esc(T(team).name)}</div><div class="muted tiny">${recStr(team)} · planilla ${money(W0.payroll(team, y))}</div></div></div>
      <div class="scroll" style="max-height:46vh"><table class="t"><tbody>${ps.map(p => `<tr class="click ${sel.includes(p.id) ? 'me' : ''}" data-a="trTog" data-k="${key}" data-id="${p.id}"><td>${sel.includes(p.id) ? '☑' : '☐'}</td><td>${ovr(p.ovr)}</td><td><b>${esc(fullName(p))}</b><div class="tiny muted">${p.pos} · ${age(p, y)} años · pot ${p.pot}</div></td><td class="n">${money(salaryOf(p, y))}<div class="tiny muted">${yearsLeft(p, y)} años</div></td><td class="n tiny muted" title="Valor de mercado (para la IA)">${tradeValue(p, y).toFixed(1)}</td></tr>`).join('')}</tbody></table></div>
      <div class="lab" style="margin:10px 0 6px">Picks del draft</div><div class="chip-row">${ks.map(k => `<span class="pill click" data-a="trTogK" data-k="${key}K" data-id="${pickKey(k)}" style="${selK.includes(pickKey(k)) ? 'background:var(--c1);border-color:var(--c2)' : ''}">${pickLabel(k)}</span>`).join('') || '<span class="muted small">Sin picks</span>'}</div></div>`;
  };
  const sumSal = (ps: Player[]) => ps.reduce((s, p) => s + salaryOf(p, y), 0);
  return `${head('Mercado', 'Centro de traspasos', `<select data-on="trTeam"><option value="">Elige un equipo…</option>${others.map(t => `<option value="${t.id}" ${t.id === them ? 'selected' : ''}>${esc(t.city)} ${esc(t.name)} (${recStr(t.id)})</option>`).join('')}</select>`)}
    ${(() => { const ts = tradeStatus(W0); return `<div class="card" style="margin-bottom:12px;border-color:${ts.open ? 'rgba(52,211,153,.4)' : 'rgba(248,113,113,.4)'}">${ts.open ? '🔁' : '🔒'} <b>${esc(ts.short)}.</b> ${esc(ts.long)}</div>`; })()}
    ${closed ? '' : `<p class="muted small" style="margin-top:-6px">Reglas: bajo el tope, cualquier cosa que quepa; sobre el tope, recibes hasta 125 % + 0,25 M del salario que mandas; sobre el 1.er apron, 110 %; sobre el 2.º apron, no puedes recibir más de lo que envías.</p>`}
    ${them ? `<div class="grid g2">${side(mine, tr.give, tr.giveK, 'give')}${side(them, tr.get, tr.getK, 'get')}</div>
    <div class="card" style="margin-top:14px"><div class="row wrap" style="gap:24px">
      <div><div class="lab">Envías</div><div class="kpi" style="font-size:22px">${money(sumSal(offer.give))}</div><div class="small muted">${offer.give.length} jugadores · ${offer.giveK.length} picks</div></div>
      <div style="font-size:26px">⇄</div>
      <div><div class="lab">Recibes</div><div class="kpi" style="font-size:22px">${money(sumSal(offer.get))}</div><div class="small muted">${offer.get.length} jugadores · ${offer.getK.length} picks</div></div>
      <div class="grow">${ev ? `${ev.why.map(x => `<div class="bad small">⚠️ ${esc(x)}</div>`).join('')}${ev.ok ? `<div class="row"><div class="grow"><div class="meter"><i style="width:${Math.max(3, Math.min(100, 50 + ev.score * 12))}%"></i></div></div><b class="${ev.accept ? 'good' : 'warn'}">${esc(ev.mood)}</b></div>` : ''}` : ''}</div>
      <div class="btns"><button class="btn" data-a="trAsk" ${closed ? 'disabled' : ''}>¿Qué pedirían?</button><button class="btn pri" data-a="trDo" ${ev?.accept ? '' : 'disabled'}>Proponer traspaso</button><button class="btn sm" data-a="trClear">Limpiar</button></div>
    </div></div>` : `<div class="card empty">Elige con qué equipo quieres negociar. También puedes abrir la ficha de cualquier equipo y apretar “Proponer traspaso”.</div>`}`;
}
function buildOffer(): TradeOffer {
  const W0 = w(); const tr = S.ui.tr ?? { them: '', give: [], get: [], giveK: [], getK: [] };
  const findK = (team: string, keys: string[]) => (team ? W0.s.teams[team].picks.filter(k => keys.includes(pickKey(k))) : []);
  return { me: me(), them: tr.them, give: tr.give.map((id: number) => W0.p(id)).filter((p: Player) => p && p.team === me()), get: tr.get.map((id: number) => W0.p(id)).filter((p: Player) => p && p.team === tr.them), giveK: findK(me(), tr.giveK), getK: findK(tr.them, tr.getK) };
}

// ======================= AGENTES LIBRES Y RENOVACIONES =======================
function fa() {
  const W0 = w(); const s = W0.s; const c = C(); const ny = s.year + 1;
  const inSeason = ['regular', 'playin', 'playoffs'].includes(s.phase);
  const y = inSeason ? s.year : ny;
  const opts: [string, string][] = [['market', 'Agentes libres']];
  if (s.phase === 'resign' && !c.sim) opts.unshift(['resign', `Renovaciones (${W0.expiring(c.team).length})`]);
  if (s.phase === 'fa') opts.push(['offers', `Mis ofertas (${s.fa!.offers.filter(o => o.team === c.team).length})`]);
  const tab = opts.some(o => o[0] === S.ui.faTab) ? S.ui.faTab : opts[0][0];
  const cn = capNums(y); const pay = c.sim ? 0 : W0.payroll(c.team, y);
  const capInfo = c.sim ? '' : `<div class="row wrap" style="gap:10px;margin-bottom:12px"><span class="pill">Planilla ${seasonLabel(y)}: <b>${money(pay)}</b></span><span class="pill">Espacio bajo el tope: <b class="${cn.cap - pay > 0 ? 'good' : 'bad'}">${money(cn.cap - pay)}</b></span><span class="pill">Excepción nivel medio: <b>${s.teams[c.team].fin.mleUsed ? 'usada' : money(pay <= cn.apron1 ? cn.mle : pay <= cn.apron2 ? cn.tmle : 0)}</b></span><span class="pill">${W0.roster(c.team).length}/15 jugadores</span></div>`;
  let body = '';
  if (tab === 'resign') {
    const ex = W0.expiring(c.team).sort((a, b) => b.ovr - a.ovr);
    body = `<p class="muted">Estos contratos terminan. Lo que no renueves pasa a la agencia libre. Con derechos Bird (3+ temporadas en el equipo) puedes pasarte del tope salarial para renovarlos.</p>
      <div class="card"><table class="t" data-sk="resign"><thead><tr><th>Jugador</th><th>Pos</th><th class="n">Edad</th><th>Niv</th><th>Pot</th><th class="n">Pide</th><th></th><th></th></tr></thead><tbody>${ex.map(p => { const ask = askingPrice(p, ny); const done = yearsLeft(p, ny) > 0; return `<tr><td>${pname(p)}</td><td>${posTag(p)}</td><td class="n">${age(p, ny)}</td><td>${ovr(p.ovr)}</td><td>${ovr(p.pot)}</td><td class="n">${money(ask.sal)} × ${ask.years}</td><td>${p.bird >= 3 ? '<span class="tag green">Bird</span>' : ''}</td><td>${done ? '<span class="tag green">Renovado</span>' : `<button class="btn sm pri" data-a="offerModal" data-id="${p.id}" data-mode="resign">Negociar</button>`}</td></tr>`; }).join('') || '<tr><td colspan="8" class="muted">No tienes contratos que terminen.</td></tr>'}</tbody></table></div>`;
  } else if (tab === 'offers') {
    const offs = s.fa!.offers.filter(o => o.team === c.team);
    body = `<div class="card"><table class="t"><thead><tr><th>Jugador</th><th>Niv</th><th class="n">Oferta</th><th class="n">Ofertas rivales</th><th></th></tr></thead><tbody>${offs.map(o => { const p = W0.p(o.pid); const riv = s.fa!.offers.filter(x => x.pid === o.pid && x.team !== c.team); return `<tr><td>${pname(p)}</td><td>${ovr(p.ovr)}</td><td class="n">${money(o.sal)} × ${o.years}</td><td class="n">${riv.length ? `${riv.length} (${riv.map(r => T(r.team).abbr).join(', ')})` : '—'}</td><td><button class="btn xs red" data-a="offerCancel" data-id="${o.pid}">Retirar</button></td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">Sin ofertas pendientes.</td></tr>'}</tbody></table><p class="muted small">Los jugadores deciden en los días siguientes: pesan el dinero, qué tan ganador es el equipo, el mercado y los años.</p></div>`;
  } else {
    const posF = S.ui.faPos ?? 'all';
    const list = W0.freeAgents().filter(p => posF === 'all' || p.pos === posF).sort((a, b) => b.ovr - a.ovr).slice(0, 80);
    body = `<div class="card"><div class="ttl"><h3>${list.length} jugadores</h3><div class="grow"></div>${tabs('faPos', [['all', 'Todos'], ...POSITIONS.map(p => [p, p] as [string, string])], 'all')}</div>
      <div class="scroll"><table class="t" data-sk="fa"><thead><tr><th>Jugador</th><th>Pos</th><th class="n">Edad</th><th>Niv</th><th>Pot</th><th class="n">Pide</th>${s.phase === 'fa' ? '<th class="n">Interesados</th>' : ''}<th></th></tr></thead><tbody>${list.map(p => {
        const ask = askingPrice(p, y); const n = s.fa ? s.fa.offers.filter(o => o.pid === p.id).length : 0; const mineO = s.fa?.offers.some(o => o.pid === p.id && o.team === c.team);
        return `<tr><td>${pname(p)}<div class="tiny muted">${esc(p.college || '')}</div></td><td>${posTag(p)}</td><td class="n">${age(p, y)}</td><td>${ovr(p.ovr)}</td><td>${ovr(p.pot)}</td><td class="n">${inSeason ? money(minSalary(p.exp, y)) : `${money(ask.sal)} × ${ask.years}`}</td>${s.phase === 'fa' ? `<td class="n">${n || ''}</td>` : ''}<td>${c.sim || c.clubless ? '' : inSeason ? `<button class="btn xs" data-a="signNow" data-id="${p.id}">Fichar</button>` : s.phase === 'fa' ? `<button class="btn xs ${mineO ? '' : 'pri'}" data-a="offerModal" data-id="${p.id}" data-mode="fa">${mineO ? 'Cambiar oferta' : 'Ofertar'}</button>` : ''}</td></tr>`;
      }).join('')}</tbody></table></div></div>`;
  }
  const kicker = s.phase === 'fa' ? `Agencia libre · día ${s.fa!.day + 1} de 12` : s.phase === 'resign' ? 'Renovaciones' : inSeason ? 'Fichajes durante la temporada (al mínimo, contrato de 1 año)' : PHASE_NAME[s.phase];
  return head(kicker, tab === 'resign' ? 'Renovar contratos' : 'Agentes libres', tabs('faTab', opts, opts[0][0])) + (c.sim ? '' : capInfo) + body;
}

// ======================= DRAFT =======================
function draft() {
  const W0 = w(); const s = W0.s; const c = C();
  if (s.phase === 'lottery') return lotteryScreen();
  const dy = s.phase === 'draft' ? s.year + 1 : s.year + 1;
  const avail = W0.draftAvail();
  const onClock = s.phase === 'draft' ? s.draft?.[s.draftPos] : undefined;
  const myTurn = !!onClock && W0.isUser(onClock.team);
  const sortK = S.ui.boardSort ?? 'rank';
  const view = (pr: typeof avail[number]) => scoutView(pr);
  const list = avail.slice().sort((a, b) => sortK === 'pot' ? view(b).pot - view(a).pot : sortK === 'ovr' ? view(b).ovr - view(a).ovr : a.rank - b.rank).slice(0, 70);
  const board = `<div class="card"><div class="ttl"><h3>Big board · clase ${dy}</h3><div class="grow"></div>${!c.sim ? `<span class="pill" title="Cada informe cuesta 10 puntos y afina el rango de nivel y potencial">🔎 ${s.scoutPts} pts de scouting</span>` : ''}${tabs('boardSort', [['rank', 'Ranking'], ['pot', 'Potencial'], ['ovr', 'Nivel']], 'rank')}</div>
    <div class="scroll" style="max-height:62vh"><table class="t" data-sk="board"><thead><tr><th>#</th><th>Prospecto</th><th>Pos</th><th>Procedencia</th><th class="n">Edad</th><th class="n">Alt</th><th class="n">Env.</th><th>Nivel</th><th>Potencial</th><th class="n">PTS/REB/AST</th><th>Scouting</th><th></th></tr></thead><tbody>${list.map(pr => {
      const v = view(pr); const p = pr.p;
      return `<tr><td class="muted">${pr.rank}</td><td><b class="click" data-a="prospect" data-id="${p.id}">${esc(fullName(p))}</b></td><td>${posTag(p)}</td><td class="small">${ctry(p.country)} ${esc(pr.school)} <span class="muted tiny">${esc(pr.cls)}</span></td><td class="n">${age(p, dy)}</td><td class="n">${ht(p.ht)}</td><td class="n muted">${ht(pr.wing)}</td><td>${v.sure ? ovr(v.ovr) : `<span class="ovr ${tier(v.ovr)}" style="opacity:.85">${potTxt(v.ovrLo, v.ovrHi)}</span>`}</td><td>${v.sure ? ovr(v.pot) : `<span class="ovr ${tier(v.pot)}" style="opacity:.85">${potTxt(v.potLo, v.potHi)}</span>`}</td><td class="n small">${pr.stats.length ? `${pr.stats[0].toFixed(1)}/${pr.stats[1].toFixed(1)}/${pr.stats[2].toFixed(1)}` : ''}</td><td><div class="bar" style="width:60px"><i class="t-gold" style="width:${pr.scout}%"></i></div></td><td>${myTurn ? `<button class="btn xs pri" data-a="draftPick" data-id="${p.id}">Elegir</button>` : !c.sim && pr.scout < 100 ? `<button class="btn xs" data-a="scout" data-id="${p.id}">🔎</button>` : ''}</td></tr>`;
    }).join('')}</tbody></table></div></div>`;
  if (s.draft && s.phase !== 'draft' && s.draftPos >= s.draft.length) {
    // draft terminado: resumen de todas las elecciones
    const mineP = s.draft.filter(sl => W0.isUser(sl.team) && sl.pid);
    const row = (sl: typeof s.draft[number]) => { const p = sl.pid ? W0.s.players.find(x => x.id === sl.pid) : null; return `<tr class="${W0.isUser(sl.team) ? 'me' : ''}"><td class="muted">${sl.pk}</td><td>${badge(sl.team, 20)} ${T(sl.team).abbr}${sl.orig !== sl.team ? ` <span class="muted tiny">vía ${T(sl.orig).abbr}</span>` : ''}</td><td>${p ? pname(p) : '—'}</td><td>${p ? posTag(p) : ''}</td><td class="small muted">${p ? esc(p.college) : ''}</td><td>${p ? ovr(p.ovr) : ''}</td><td>${p ? ovr(p.pot) : ''}</td></tr>`; };
    return head(`Draft ${s.year + 1}`, 'Draft terminado', !c.sim && s.phase === 'resign' ? '<button class="btn pri" data-a="go" data-s="fa">Ir a renovaciones ▸</button>' : '')
      + (c.sim ? '' : `<div class="card" style="margin-bottom:14px"><h3>Tus elecciones</h3>${mineP.length ? mineP.map(sl => { const p = W0.p(sl.pid!); return `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><b class="cond" style="width:34px;font-size:18px">#${sl.pk}</b>${ovr(p.ovr)}<span class="grow">${pname(p)} <span class="muted">${POS_NAME[p.pos]} · ${esc(p.college)}</span></span><span class="muted small">potencial ${p.pot}</span></div>`; }).join('') : '<div class="muted">No tenías elecciones en este draft.</div>'}</div>`)
      + `<div class="grid g2"><div class="card"><h3>Primera ronda</h3><table class="t"><tbody>${s.draft.filter(x => x.pk <= 30).map(row).join('')}</tbody></table></div><div class="card"><h3>Segunda ronda</h3><table class="t"><tbody>${s.draft.filter(x => x.pk > 30).map(row).join('')}</tbody></table></div></div>`;
  }
  if (s.phase !== 'draft') {
    // temporada: orden proyectado y mis picks
    const order = W0.standings().slice().reverse();
    const myPicks = c.clubless || c.sim ? [] : s.teams[c.team].picks.filter(k => k.year === dy);
    return head(`Draft ${dy}`, 'Scouting y big board', '') + `<div class="grid g-hero" style="margin-bottom:14px"><div class="card"><h3>Orden proyectado (antes de la lotería)</h3><div class="chip-row">${order.slice(0, 14).map((t, i) => `<span class="pill" title="${(LOTTERY_ODDS[i] / 10).toFixed(1)} % de ganar la 1.ª">${i + 1}. ${badge(t.id, 16)} ${T(t.id).abbr} ${t.w}-${t.l}</span>`).join('')}</div><p class="muted small" style="margin-top:8px">Los 14 equipos fuera de playoffs van a la lotería: los tres peores tienen 14 % de ganar la primera elección.</p></div>
      ${c.sim ? '' : `<div class="card"><h3>Tus picks ${dy}</h3>${myPicks.length ? myPicks.map(k => `<div class="row small" style="padding:4px 0">🧢 ${pickLabel(k)}</div>`).join('') : '<div class="muted small">No tienes picks este año.</div>'}</div>`}</div>` + board;
  }
  const d = s.draft!;
  const strip = `<div class="pickstrip">${d.slice(Math.max(0, s.draftPos - 3), s.draftPos + 12).map(sl => { const p = sl.pid ? W0.p(sl.pid) : null; return `<div class="pk ${sl === onClock ? 'now' : ''}" style="${W0.isUser(sl.team) ? 'border-color:var(--c2)' : ''}"><div class="row" style="gap:6px"><b>${sl.pk}</b>${badge(sl.team, 18)}<span class="muted">${T(sl.team).abbr}</span></div><div class="small" style="margin-top:4px;min-height:32px">${p ? `<b>${esc(shortName(p))}</b><br><span class="muted tiny">${p.pos} · ${esc(p.college)}</span>` : sl === onClock ? '<span class="good">EN EL RELOJ</span>' : sl.orig !== sl.team ? `<span class="muted tiny">vía ${T(sl.orig).abbr}</span>` : ''}</div></div>`; }).join('')}</div>`;
  const clock = onClock ? `<div class="clockbar" style="--oc1:${T(onClock.team).c1}"><div><div class="otc">EN EL RELOJ</div><div class="pk">#${onClock.pk}</div></div>${badge(onClock.team, 64)}<div class="grow"><div class="cond" style="font-size:28px">${esc(T(onClock.team).city)} ${esc(T(onClock.team).name)}</div><div class="small" style="opacity:.85">${onClock.pk <= 30 ? 'Primera ronda' : 'Segunda ronda'}${onClock.orig !== onClock.team ? ` · pick original de ${T(onClock.orig).name}` : ''}</div></div>
    ${myTurn ? '<b class="cond" style="font-size:20px">¡TE TOCA ELEGIR!</b>' : `<div class="btns"><button class="btn" data-a="draftOne">Siguiente pick</button><button class="btn pri" data-a="draftSim">${c.sim ? 'Simular draft' : 'Simular hasta mi pick'}</button></div>`}</div>` : `<div class="card"><b>Terminó el draft.</b> <button class="btn pri" data-a="draftSim">Continuar</button></div>`;
  const recent = d.filter(sl => sl.pid).slice(-8).reverse();
  const myLeft = c.sim ? [] : d.filter(sl => W0.isUser(sl.team));
  const myLine = c.sim ? '' : `<div class="row small" style="margin-top:10px;gap:8px"><span class="lab">Tus picks</span>${myLeft.length ? myLeft.map(sl => `<span class="pill" style="${sl.pid ? 'opacity:.55' : ''}">#${sl.pk}${sl.pid ? ` · ${esc(shortName(W0.p(sl.pid)))}` : ''}</span>`).join('') : '<span class="muted">No tienes elecciones en este draft: si simulas, corre completo.</span>'}</div>`;
  return head(`Draft ${dy}`, 'Noche del draft', '') + clock + myLine + `<div style="margin:14px 0">${strip}</div><div class="grid g-hero">${board}<div class="card"><h3>Últimas elecciones</h3>${recent.map(sl => { const p = W0.p(sl.pid!); return `<div class="row small" style="padding:6px 0;border-bottom:1px solid var(--line)"><b class="cond" style="width:26px">${sl.pk}</b>${badge(sl.team, 20)}<span class="grow">${pname(p)} <span class="muted">${p.pos}</span></span>${ovr(p.ovr)}</div>`; }).join('') || '<span class="muted small">Aún no hay elecciones.</span>'}</div></div>`;
}
function lotteryScreen() {
  const W0 = w(); const s = W0.s; const L = s.lottery ?? [];
  const shown = S.ui.lotShown ?? 0; // cuántas posiciones reveladas (desde la 14 hacia la 1)
  const byAfter = L.slice().sort((a, b) => a.after - b.after);
  const revealed = byAfter.slice(14 - shown);
  return head(`Draft ${s.year + 1}`, 'Lotería del draft', `<div class="btns">${shown < 14 ? `<button class="btn" data-a="lotNext">Revelar siguiente</button><button class="btn" data-a="lotAll">Revelar todo</button>` : ''}<button class="btn pri" data-a="startDraft">Ir al draft ▸</button></div>`)
    + `<p class="muted">La lotería es solo para los 14 equipos que no fueron a playoffs: se revelan de la 14 a la 1 (las 4 primeras se sortean, el resto va por récord). Más abajo está el resto del orden del draft.</p>
    <div class="lotto">${byAfter.map(x => { const vis = revealed.includes(x); const jump = x.before - x.after; return `<div class="ball" style="${vis ? `background:linear-gradient(140deg,${T(x.team).c1},#0c1018)` : 'opacity:.45'};${W0.follows(x.team) && vis ? 'outline:3px solid var(--acc)' : ''}"><div class="lab">Elección</div><div class="n">${x.after}</div>${vis ? `${badge(x.team, 54)}<div class="cond" style="font-size:16px;margin-top:6px">${esc(T(x.team).name)}</div><div class="small ${jump > 0 ? 'up' : jump < 0 ? 'down' : 'muted'}">${jump > 0 ? `▲ subió ${jump}` : jump < 0 ? `▼ bajó ${-jump}` : '='} (era ${x.before}.º)</div>` : '<div style="font-size:40px;margin:10px 0">❔</div>'}</div>`; }).join('')}</div>`
    + (() => { const d = s.draft ?? []; const chip = (sl: typeof d[number]) => `<div class="pk" style="${W0.follows(sl.team) ? 'border-color:var(--c2)' : ''}"><div class="row" style="gap:6px"><b>${sl.pk}</b>${badge(sl.team, 22)}<span>${T(sl.team).abbr}</span></div><div class="tiny muted" style="margin-top:4px">${sl.orig !== sl.team ? `vía ${T(sl.orig).abbr}` : `${s.teams[sl.orig].w}-${s.teams[sl.orig].l}`}</div></div>`;
      return `<div class="card" style="margin-top:16px"><h3>Elecciones 15 a 30 · equipos que fueron a playoffs (peor récord primero)</h3><div class="pickstrip" style="flex-wrap:wrap">${d.filter(x => x.pk > 14 && x.pk <= 30).map(chip).join('')}</div></div>
        <div class="card" style="margin-top:14px"><h3>Segunda ronda · 31 a 60 (por récord, sin lotería)</h3><div class="pickstrip" style="flex-wrap:wrap">${d.filter(x => x.pk > 30).map(chip).join('')}</div></div>`; })();
}

// ======================= FINANZAS =======================
function finances() {
  const W0 = w(); const s = W0.s; const team = me(); const TS = s.teams[team]; const t = T(team);
  const y = capYear(); const cn = capNums(y); const pay = W0.payroll(team, y);
  const tax = luxuryTax(pay, y);
  const lo = Math.min(cn.minPay * 0.85, pay * 0.95), hi = Math.max(cn.apron2 * 1.08, pay * 1.04);
  const X = (v: number) => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100));
  const TH: [string, number, string, string][] = [
    ['Piso', cn.minPay, '#64748b', 'Mínimo que hay que gastar. Si terminas la temporada regular por debajo, pagas la diferencia igual.'],
    ['Tope', cn.cap, '#34d399', 'Bajo el tope, el espacio libre sirve para fichar agentes libres. Sobre él: solo excepción de nivel medio, mínimos y derechos Bird.'],
    ['Impuesto', cn.tax, '#fbbf24', 'Sobre esta línea pagas impuesto de lujo al final de la temporada regular, en tramos cada vez más caros.'],
    ['1.er apron', cn.apron1, '#fb923c', `La excepción de nivel medio baja a ${money(cn.tmle)} y en traspasos solo recibes hasta 110 % de lo que envías.`],
    ['2.º apron', cn.apron2, '#f87171', 'Sin excepción de nivel medio y en traspasos no puedes recibir más sueldo del que mandas.'],
  ];
  // etiquetas bajo la barra en carriles para que no se encimen
  const lanes: number[] = []; const lab = TH.map(([n, v]) => { const x = X(v); let ln = 0; while (lanes[ln] != null && x - lanes[ln] < 11) ln++; lanes[ln] = x; return { n, v, x, ln }; });
  const zones = [lo, ...TH.map(t => t[1]), hi].map((v, i, arr) => i < arr.length - 1 ? `<i style="left:${X(v)}%;width:${X(arr[i + 1]) - X(v)}%;background:${['#64748b', '#34d399', '#60a5fa', '#fbbf24', '#fb923c', '#f87171'][i]}33"></i>` : '').join('');
  const capViz = `<div class="capviz">
      <div class="cv-you" style="left:${X(pay)}%"><span>Tu planilla <b>${money(pay)}</b></span></div>
      <div class="cv-bar">${zones}<div class="cv-fill" style="width:${X(pay)}%"></div>${TH.map(([, v, c]) => `<div class="cv-mk" style="left:${X(v)}%;background:${c}"></div>`).join('')}</div>
      <div class="cv-labs" style="height:${(Math.max(...lab.map(l => l.ln)) + 1) * 34}px">${lab.map(l => `<div class="cv-lab" style="left:${l.x}%;top:${l.ln * 34}px"><b>${l.n}</b><span>${money(l.v)}</span></div>`).join('')}</div>
    </div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-top:6px">${TH.map(([n, v, c, txt]) => { const dlt = pay - v; const above = dlt > 0; return `<div class="card flat" style="padding:12px;border-top:3px solid ${c}"><div class="row"><b class="cond" style="font-size:16px">${n}</b><div class="grow"></div><b>${money(v)}</b></div><div class="small ${n === 'Piso' ? (above ? 'good' : 'bad') : above ? 'bad' : 'good'}" style="margin:4px 0 6px;font-weight:700">${above ? `Estás ${money(dlt)} sobre` : `Te faltan ${money(-dlt)} para llegar`}</div><div class="tiny muted" style="line-height:1.45">${txt}</div></div>`; }).join('')}</div>`;
  const ros = W0.roster(team).sort((a, b) => salaryOf(b, y) - salaryOf(a, y));
  const est = ticketEstimate(W0, team, TS.ticket);
  const fin = Object.entries(TS.fin).filter(([k]) => !['asistencia', 'partidosLocal', 'mleUsed'].includes(k));
  const inc = fin.filter(([, v]) => v > 0), exp = fin.filter(([, v]) => v < 0);
  const tot = fin.reduce((a, [, v]) => a + v, 0);
  const avgAtt = TS.fin.partidosLocal ? Math.round(TS.fin.asistencia / TS.fin.partidosLocal) : 0;
  return `${head('Finanzas', `${esc(t.city)} ${esc(t.name)}`, `<span class="pill">💰 Caja: <b>${money(TS.cash)}</b></span>`)}
    <div class="card" style="margin-bottom:14px"><div class="ttl"><h3>Tope salarial ${seasonLabel(y)}</h3><div class="grow"></div><span class="pill">Planilla <b>${money(pay)}</b></span>${tax > 0 ? `<span class="pill bad">Impuesto de lujo estimado: <b>${money(tax)}</b></span>` : '<span class="pill good">Sin impuesto de lujo</span>'}</div>
      ${capViz}
      <p class="muted small" style="margin:12px 0 0">Excepción de nivel medio: ${money(cn.mle)} (una por verano, si quedas bajo el 1.er apron) · salario máximo según años de experiencia: 25 / 30 / 35 % del tope · todos los montos suben 5 % por temporada.</p></div>
    <div class="grid g-hero">
      <div class="card"><h3>Contratos</h3><div class="scroll"><table class="t" data-sk="fincon"><thead><tr><th>Jugador</th><th>Niv</th>${[0, 1, 2, 3, 4].map(i => `<th class="n">${seasonLabel(y + i)}</th>`).join('')}</tr></thead><tbody>${ros.map(p => `<tr><td>${pname(p)}${p.contract?.rookie ? ' <span class="tag blue">Novato</span>' : ''}</td><td>${ovr(p.ovr)}</td>${[0, 1, 2, 3, 4].map(i => { const v = p.contract ? p.contract.sal[y + i - p.contract.start] : 0; return `<td class="n">${v ? money(v) : ''}</td>`; }).join('')}</tr>`).join('')}
        <tr data-fixed="1"><td><b>Total</b></td><td></td>${[0, 1, 2, 3, 4].map(i => `<td class="n"><b>${money(W0.payroll(team, y + i))}</b></td>`).join('')}</tr></tbody></table></div></div>
      <div class="col">
        <div class="card"><h3>Entradas</h3>
          <div class="row"><input type="range" min="40" max="320" step="5" value="${TS.ticket}" data-input="ticket" class="grow"><b class="kpi" style="font-size:24px" id="tk">$${TS.ticket}</b></div>
          <div id="tkEst" class="small" style="margin-top:8px">${ticketTxt(est)}</div>
          ${avgAtt ? `<div class="muted small" style="margin-top:6px">Asistencia promedio esta temporada: ${avgAtt.toLocaleString('es-CL')} (${Math.round(avgAtt / t.cap * 100)} %)</div>` : ''}</div>
        <div class="card"><h3>Temporada ${seasonLabel(s.year)}</h3>
          ${inc.map(([k, v]) => `<div class="row small" style="padding:4px 0"><span class="grow">${esc(k)}</span><b class="good">${money(v)}</b></div>`).join('')}
          ${exp.map(([k, v]) => `<div class="row small" style="padding:4px 0"><span class="grow">${esc(k)}</span><b class="bad">${money(v)}</b></div>`).join('')}
          <div class="row" style="padding-top:8px;margin-top:6px;border-top:1px solid var(--line)"><b class="grow">Resultado</b><b class="${tot >= 0 ? 'good' : 'bad'}">${money(tot)}</b></div></div>
      </div>
    </div>`;
}
const ticketTxt = (e: ReturnType<typeof ticketEstimate>) => `<div class="row" style="margin:4px 0 10px"><span class="lab" style="white-space:nowrap">Ventaja de local</span><div class="grow"><div class="meter"><i style="width:${Math.round(e.edge * 100)}%"></i></div></div><b class="${e.edge >= 0.9 ? 'good' : e.edge >= 0.6 ? 'warn' : 'bad'}">${Math.round(e.edge * 100)} %</b></div>Asistencia estimada <b>${e.att.toLocaleString('es-CL')}</b> de ${e.cap.toLocaleString('es-CL')} (${Math.round(e.att / e.cap * 100)} %) · <b>${money(e.per)}</b> por partido${e.left ? ` · <b>${money(e.season)}</b> en los ${e.left} partidos de local que quedan` : ''}<div class="muted tiny" style="margin-top:6px">Entradas más caras recaudan más pero llenan menos el estadio, y un estadio a medio llenar empuja menos: la ventaja de local es máxima con el 95 % de los asientos ocupados. En playoffs el público llena más.</div>`;

// ======================= CARRERA =======================
function jobsCard() {
  const W0 = w(); const v = vacancyList(W0); const c = C();
  return `<div class="card"><div class="ttl"><h3>Equipos buscando GM y entrenador</h3><div class="grow"></div><span class="pill">⭐ Reputación ${Math.round(c.rep)}</span></div>
    ${v.length ? v.map(x => `<div class="row" style="padding:8px 0;border-bottom:1px solid var(--line)">${badge(x.id, 32)}<div class="grow"><b>${esc(T(x.id).city)} ${esc(T(x.id).name)}</b><div class="tiny muted">${recStr(x.id)} · fuerza ${w().strength(x.id).toFixed(1)} · pide reputación ${x.need}</div></div>${x.ok ? `<button class="btn sm pri" data-a="takeJob" data-t="${x.id}">Aceptar</button>` : '<span class="tag">Falta reputación</span>'}</div>`).join('') : '<div class="muted">Ahora no hay puestos libres. Aparecen más al final de cada temporada y cuando despiden a alguien.</div>'}</div>`;
}
function careerScreen() {
  const W0 = w(); const c = C();
  if (c.sim) {
    return head('Modo simulador', 'Cambiar de equipo') + `<div class="teams">${TEAMS.map(t => `<div class="tcard ${t.id === c.team ? 'on' : ''}" style="--tc1:${t.c1};--tc2:${t.c2};color:#fff" data-a="follow" data-t="${t.id}"><div class="bdg">${badge(t.id, 90)}</div><div class="city">${esc(t.city)}</div><div class="nm">${esc(t.name)}</div><div class="meta">${recStr(t.id)}</div></div>`).join('')}</div>`;
  }
  const hist = c.seasons.slice().reverse();
  return `${head('Carrera', esc(c.manager), c.clubless ? '' : `<button class="btn red" data-a="resignJob">Renunciar</button>`)}
    <div class="grid g4" style="margin-bottom:14px">
      ${kpi('Confianza de la directiva', `${Math.round(c.board)}`, c.board < 30 ? '⚠️ En la cuerda floja' : c.board < 50 ? 'Dudas' : c.board < 75 ? 'Estable' : 'Total respaldo')}
      ${kpi('Reputación', `${Math.round(c.rep)}`, 'Define qué equipos te quieren')}
      ${kpi('Temporadas', `${c.seasons.length}`, `${c.seasons.filter(x => x.champ).length} títulos`)}
      ${kpi('Récord total', `${c.seasons.reduce((a, x) => a + x.w, 0)}-${c.seasons.reduce((a, x) => a + x.l, 0)}`, 'Temporadas terminadas')}
    </div>
    <div class="card" style="margin-bottom:14px"><div class="meter"><i style="width:${c.board}%"></i></div><div class="row tiny muted" style="justify-content:space-between;margin-top:4px"><span>Despido</span><span>22</span><span>50</span><span>100</span></div></div>
    <div class="grid g2">${c.clubless ? jobsCard() : objectivesCard()}
      <div class="card"><h3>Historial</h3><table class="t" data-sk="career"><thead><tr><th>Temporada</th><th>Equipo</th><th class="n">Récord</th><th>Resultado</th></tr></thead><tbody>${hist.map(x => `<tr><td>${seasonLabel(x.year)}</td><td>${badge(x.team, 20)} ${esc(T(x.team).name)}</td><td class="n">${x.w}-${x.l}</td><td>${esc(x.result)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Tu primera temporada está en curso.</td></tr>'}</tbody></table></div>
      ${!c.clubless ? jobsCard() : ''}
      <div class="card"><h3>Cómo funciona</h3><p class="small muted">Cada temporada la directiva fija objetivos con prioridad alta, media o baja según la fuerza del plantel y el mercado. Al final se evalúan: cumplir una prioridad alta sube mucho la confianza y fallarla la hunde. Durante la temporada, cada partido la mueve según lo esperado. Con la confianza bajo 22 al cierre te despiden; bajo 12 después de 35 partidos, a mitad de temporada. La reputación sube con objetivos y títulos y baja con despidos y renuncias: los equipos fuertes y de mercado grande piden más (${repNeeded(W0, 'LAL')} los Lakers, por ejemplo).</p></div>
    </div>`;
}

// ======================= EQUIPOS, NOTICIAS, HISTORIA =======================
function league() {
  const W0 = w(); const y = capYear();
  const list = TEAMS.slice().sort((a, b) => W0.strength(b.id) - W0.strength(a.id));
  return head('Liga', 'Los 30 equipos') + `<div class="card"><table class="t" data-sk="league"><thead><tr><th>#</th><th>Equipo</th><th class="n">Fuerza</th><th class="n">Récord</th><th>Figura</th><th class="n">Planilla</th><th class="n">Caja</th></tr></thead><tbody>${list.map((t, i) => { const star = W0.roster(t.id).sort((a, b) => b.ovr - a.ovr)[0]; return `<tr class="click ${t.id === me() ? 'me' : ''}" data-a="team" data-t="${t.id}"><td class="muted">${i + 1}</td><td><span class="row" style="gap:8px">${badge(t.id, 26)}<b>${esc(t.city)} ${esc(t.name)}</b></span></td><td class="n">${ovr(Math.round(W0.strength(t.id)))}</td><td class="n">${recStr(t.id)}</td><td>${star ? `${esc(fullName(star))} <span class="muted">${star.ovr}</span>` : ''}</td><td class="n">${money(W0.payroll(t.id, y))}</td><td class="n muted">${money(W0.s.teams[t.id].cash)}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function newsScreen() {
  const W0 = w(); const f = tabv('newsF', 'all');
  const ns = W0.s.news.filter(n => f === 'all' || (f === 'mine' ? n.team === me() : n.kind === f));
  const opts: [string, string][] = [['all', 'Todas'], ...(C().sim || C().clubless ? [] : [['mine', 'Mi equipo'] as [string, string]]), ['game', 'Partidos'], ['trade', 'Traspasos'], ['fa', 'Fichajes'], ['inj', 'Lesiones'], ['award', 'Premios'], ['draft', 'Draft']];
  if (!ns.length) return head('Noticias', 'NBA Hoy', tabs('newsF', opts, 'all')) + '<div class="card empty">Sin noticias.</div>';
  const rich = ns.filter(n => n.title);
  const hero = rich.slice(0, 40).find(n => n.big) ?? rich[0] ?? ns[0];
  const side = rich.filter(n => n !== hero).slice(0, 5);
  const tiles = rich.filter(n => n !== hero && !side.includes(n)).slice(0, 12);
  const brief = ns.filter(n => n !== hero && !side.includes(n) && !tiles.includes(n)).slice(0, 60);
  return head('Noticias', 'NBA Hoy', tabs('newsF', opts, 'all'))
    + `<div class="grid g-hero">${newsHero(hero)}<div class="card"><h3>Titulares</h3>${side.map(n => `<div class="${n.pid ? 'click' : ''}" ${n.pid ? `data-a="player" data-id="${n.pid}"` : ''} style="padding:9px 0;border-bottom:1px solid var(--line)"><div class="row" style="gap:6px;margin-bottom:4px">${newsTag(n)}<span class="tiny muted grow">${newsDate(n)}</span>${n.team ? badge(n.team, 18) : ''}</div><b>${esc(newsTitle(n))}</b></div>`).join('') || '<div class="muted small">—</div>'}</div></div>`
    + (tiles.length ? `<div class="grid g3" style="margin-top:14px">${tiles.map(newsTile).join('')}</div>` : '')
    + (brief.length ? `<div class="card" style="margin-top:14px"><h3>Breves</h3>${brief.map(newsRow).join('')}</div>` : '');
}
function history() {
  const W0 = w(); const A = W0.s.awards; const years = Object.keys(A).map(Number).sort((a, b) => b - a);
  const nm = (id?: number) => { if (!id) return '—'; const p = W0.s.players.find(x => x.id === id); return p ? `${pname(p)} <span class="muted tiny">${p.hist.find(h => h.year === p.hist[p.hist.length - 1]?.year)?.team ? '' : ''}</span>` : '—'; };
  return head('Historia', 'Campeones y premios') + (years.length ? `<div class="grid g2">${years.map(y => { const a = A[y]; return `<div class="card"><div class="ttl">${a.champ ? badge(a.champ, 40) : ''}<div><div class="lab">${seasonLabel(y)}</div><div class="cond" style="font-size:20px">${a.champ ? `🏆 ${esc(T(a.champ).city)} ${esc(T(a.champ).name)}` : 'En curso'}</div>${a.runner ? `<div class="muted tiny">Finalista: ${esc(T(a.runner).name)}</div>` : ''}</div></div>
    ${[['MVP', a.mvp], ['MVP de las Finales', a.fmvp], ['Defensor del Año', a.dpoy], ['Novato del Año', a.roy], ['Sexto Hombre', a.smoy], ['Mayor Progreso', a.mip]].map(([l, id]) => `<div class="row small" style="padding:3px 0"><span class="lab" style="width:140px">${l}</span>${nm(id as number | undefined)}</div>`).join('')}
    ${a.allNba ? `<div class="small" style="margin-top:6px"><span class="lab">All-NBA 1.er equipo</span><br>${a.allNba[0].map(id => nm(id)).join(' · ')}</div>` : ''}</div>`; }).join('')}</div>` : '<div class="card empty">Todavía no termina ninguna temporada.</div>');
}

// ======================= MERCADO (resumen de movimientos) =======================
function marketLists(y: number, win: 'all' | 'off' | 'in') {
  const s = w().s; const ok = (m: { y: number; off: boolean }) => m.y === y && (win === 'all' || (win === 'off') === m.off);
  const alive = new Set(s.players.filter(p => !p.retired).map(p => p.id));
  const moves = (s.moves ?? []).filter(m => ok(m) && alive.has(m.pid));
  const fa = moves.filter(m => m.k === 'fa' && m.from !== m.to).sort((a, b) => b.ovr - a.ovr);
  const re = moves.filter(m => m.k === 'resign').sort((a, b) => b.ovr - a.ovr);
  const tr = (s.trades ?? []).filter(ok).sort((a, b) => b.val - a.val);
  return { fa, re, tr };
}
const teamTag = (id: string | null) => id ? `<span class="row" style="gap:5px;display:inline-flex">${badge(id, 20)}${T(id).abbr}</span>` : '<span class="muted small">Sin equipo</span>';
function moveRow(m: NonNullable<ReturnType<typeof W>['s']['moves']>[number], showFrom = true) {
  const p = w().s.players.find(x => x.id === m.pid);
  return `<tr><td>${ovr(m.ovr)}</td><td>${p ? pname(p) : `<b>${esc(m.n)}</b>`}<div class="tiny muted">${POS_NAME[m.pos as keyof typeof POS_NAME] ?? m.pos} · ${m.age} años${p?.retired || !p ? ' · retirado' : ''}</div></td>${showFrom ? `<td>${teamTag(m.from)}</td><td class="muted">→</td>` : ''}<td>${teamTag(m.to)}</td><td class="n">${money(m.sal)} × ${m.yrs}</td></tr>`;
}
function tradeRow(t: NonNullable<ReturnType<typeof W>['s']['trades']>[number]) {
  return `<div class="card flat" style="padding:12px;margin-bottom:8px"><div class="row" style="gap:14px;align-items:flex-start"><div class="grow"><div class="row" style="gap:6px">${badge(t.a, 24)}<b>${esc(T(t.a).name)}</b> <span class="muted small">recibe</span></div><div class="small" style="margin-top:4px">${t.aGets.map(esc).join(' · ')}</div></div><div style="font-size:22px;padding-top:6px">⇄</div><div class="grow"><div class="row" style="gap:6px">${badge(t.b, 24)}<b>${esc(T(t.b).name)}</b> <span class="muted small">recibe</span></div><div class="small" style="margin-top:4px">${t.bGets.map(esc).join(' · ')}</div></div></div>${t.off ? '' : `<div class="tiny muted" style="margin-top:6px">${dayLabel(t.y, t.day)}</div>`}</div>`;
}
export function marketSummaryModal(y: number) {
  const { fa, re, tr } = marketLists(y, 'off');
  const W0 = w(); const dr = (W0.s.draft ?? W0.s.lastDraft ?? []).filter(sl => sl.pid).slice(0, 5);
  modal(`<div class="lab">Temporada baja · camino a ${seasonLabel(y)}</div><h2 style="font-size:30px;margin-bottom:14px">Resumen del mercado</h2>
    <div class="grid g2">
      <div class="card flat"><h3>Agentes libres que cambiaron de equipo</h3>${fa.length ? `<table class="t"><tbody>${fa.slice(0, 10).map(m => moveRow(m)).join('')}</tbody></table>` : '<div class="muted small">Ninguno.</div>'}</div>
      <div class="col">
        <div class="card flat"><h3>Renovaciones destacadas</h3>${re.length ? `<table class="t"><tbody>${re.slice(0, 6).map(m => moveRow(m, false)).join('')}</tbody></table>` : '<div class="muted small">Ninguna.</div>'}</div>
        ${dr.length ? `<div class="card flat"><h3>Top 5 del draft</h3>${dr.map(sl => { const p = W0.p(sl.pid!); return p ? `<div class="row small" style="padding:4px 0"><b class="cond" style="width:22px">${sl.pk}</b>${badge(sl.team, 20)}<span class="grow">${pname(p)}</span>${ovr(p.pot)}</div>` : ''; }).join('')}</div>` : ''}
      </div>
    </div>
    <div class="card flat" style="margin-top:14px"><h3>Traspasos</h3>${tr.length ? tr.slice(0, 6).map(tradeRow).join('') : '<div class="muted small">No hubo traspasos en la temporada baja.</div>'}</div>
    <div class="btns" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-a="go" data-s="moves">Ver todos los movimientos</button><button class="btn pri" data-a="closeModal">Cerrar</button></div>`, 'wide');
}
function movesScreen() {
  const W0 = w(); const s = W0.s;
  const cur = ['regular', 'playin', 'playoffs'].includes(s.phase) ? s.year : s.year + 1;
  const years = [...new Set([cur, ...(s.moves ?? []).map(m => m.y), ...(s.trades ?? []).map(t => t.y)])].sort((a, b) => b - a);
  const y = S.ui.mvY && years.includes(S.ui.mvY) ? S.ui.mvY : cur;
  const win = tabv('mvWin', 'all') as 'all' | 'off' | 'in';
  const tab = tabv('mvTab', 'fa');
  const { fa, re, tr } = marketLists(y, win);
  let body = '';
  if (tab === 'fa') body = fa.length ? `<div class="card"><table class="t" data-sk="movfa"><thead><tr><th>Niv</th><th>Jugador</th><th>Venía de</th><th></th><th>Firma con</th><th class="n">Contrato</th></tr></thead><tbody>${fa.slice(0, 120).map(m => moveRow(m)).join('')}</tbody></table></div>` : '<div class="card empty">Sin fichajes de agentes libres en este período.</div>';
  else if (tab === 'resign') body = re.length ? `<div class="card"><table class="t" data-sk="movre"><thead><tr><th>Niv</th><th>Jugador</th><th>Equipo</th><th class="n">Contrato</th></tr></thead><tbody>${re.slice(0, 120).map(m => moveRow(m, false)).join('')}</tbody></table></div>` : '<div class="card empty">Sin renovaciones en este período.</div>';
  else body = tr.length ? tr.map(tradeRow).join('') : '<div class="card empty">Sin traspasos en este período.</div>';
  return head('Mercado', `Movimientos ${seasonLabel(y)}`, `<select data-on="mvY">${years.map(v => `<option value="${v}" ${v === y ? 'selected' : ''}>${seasonLabel(v)}</option>`).join('')}</select>`)
    + `<div class="row wrap" style="margin-bottom:12px">${tabs('mvTab', [['fa', `Agentes libres (${fa.length})`], ['trade', `Traspasos (${tr.length})`], ['resign', `Renovaciones (${re.length})`]], 'fa')}<div class="grow"></div>${tabs('mvWin', [['all', 'Todo'], ['off', 'Temporada baja'], ['in', 'Durante la temporada']], 'all')}</div>` + body;
}

// ======================= MODALES =======================
export function openPlayer(id: number) {
  const W0 = w(); const p = W0.s.players.find(x => x.id === id) ?? W0.s.prospects.find(x => x.p.id === id)?.p; if (!p) return;
  const y = W0.s.year; const cy = capYear(); const t = p.team ? T(p.team) : null;
  const c1 = t?.c1 ?? '#334155';
  const r = statRow(p.st);
  const mine = !!p.team && p.team === me() && !C().sim && !C().clubless;
  const groups = ATTR_GROUPS.map(([g, ks]) => `<div><div class="lab" style="margin-bottom:8px">${g}</div>${ks.map(k => `<div class="attr"><span>${ATTR_NAME[k]}</span><b class="n">${p.a[k]}</b>${bar(p.a[k])}</div>`).join('')}</div>`).join('');
  const ctr = p.contract ? p.contract.sal.map((v, i) => ({ y: p.contract!.start + i, v })).filter(x => x.y >= cy) : [];
  modal(`<div class="card pcard" style="--pc1:${c1}">
    <div class="hd" style="color:${textOn(c1)}"><div class="num">${esc(p.num || '')}</div>
      <div class="row" style="align-items:flex-start;gap:18px;position:relative">
        ${ovr(p.ovr, true)}
        <div class="grow"><div class="nm1">${esc(p.fn)}</div><div class="nm2">${esc(p.ln)}</div>
          <div class="row wrap small" style="margin-top:10px;gap:14px;opacity:.92"><span>${POS_NAME[p.pos]}</span><span>${age(p, y)} años</span><span>${ht(p.ht)} (${htCm(p.ht)})</span><span>${p.wt} lb</span><span>${ctry(p.country)} ${esc(p.college || '')}</span></div>
          <div class="row wrap small" style="margin-top:6px;gap:10px;opacity:.92">${t ? `<span class="row click" data-a="team" data-t="${p.team}" style="gap:6px">${badge(p.team!, 22)} ${esc(t.city)} ${esc(t.name)}</span>` : '<span>Agente libre</span>'}${p.draft ? `<span>Draft ${p.draft.year}: ${p.draft.rd}.ª ronda, pick ${p.draft.pk} (${T(p.draft.team)?.abbr ?? ''})</span>` : ''}<span>${p.exp} temporadas NBA</span></div></div>
        <div style="text-align:center"><div class="lab" style="color:inherit;opacity:.8">Potencial</div>${ovr(p.pot, true)}</div>
      </div></div>
    <div style="padding:18px 20px">
      ${p.inj ? `<div class="pill bad" style="margin-bottom:12px">🚑 ${esc(p.inj.what)} · ${p.inj.games} partidos</div>` : ''}
      <div class="grid g4" style="margin-bottom:16px">${groups}</div>
      <div class="grid g2">
        <div><div class="lab" style="margin-bottom:6px">Temporada ${seasonLabel(y)}</div><div class="row wrap" style="gap:16px">${[['PJ', String(p.st.gp)], ['PTS', r.ppg], ['REB', r.rpg], ['AST', r.apg], ['TC%', r.fg], ['3P%', r.tp]].map(([l, v]) => `<div><div class="kpi" style="font-size:24px">${v}</div><div class="lab">${l}</div></div>`).join('')}</div></div>
        <div><div class="lab" style="margin-bottom:6px">Contrato</div>${ctr.length ? `<div class="row wrap" style="gap:8px">${ctr.map(x => `<span class="pill">${seasonLabel(x.y)} <b>${money(x.v)}</b></span>`).join('')}</div>${p.contract?.rookie ? '<span class="tag blue" style="margin-top:6px">Contrato de novato</span>' : ''} ${p.bird >= 3 ? '<span class="tag green">Derechos Bird</span>' : ''}` : '<span class="muted">Sin contrato</span>'}</div>
      </div>
      ${p.hist.length ? `<div class="lab" style="margin:16px 0 6px">Carrera</div><div class="scroll" style="max-height:220px"><table class="t" data-sk="phist"><thead><tr><th>Temp.</th><th>Eq</th><th class="n">Niv</th><th class="n">PJ</th><th class="n">MIN</th><th class="n">PTS</th><th class="n">REB</th><th class="n">AST</th><th class="n">TC%</th><th class="n">3P%</th></tr></thead><tbody>${p.hist.slice().reverse().map(h => `<tr><td>${seasonLabel(h.year)}</td><td>${badge(h.team, 18)}</td><td class="n">${h.ovr}</td><td class="n">${h.gp}</td><td class="n">${h.min}</td><td class="n"><b>${h.pts}</b></td><td class="n">${h.reb}</td><td class="n">${h.ast}</td><td class="n">${pctf(h.fg)}</td><td class="n">${pctf(h.tp)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${p.awards.length ? `<div class="lab" style="margin:16px 0 6px">Premios</div><div class="chip-row">${p.awards.slice().reverse().map(a => `<span class="pill">🏅 ${esc(a)}</span>`).join('')}</div>` : ''}
      <div class="btns" style="margin-top:18px">
        ${mine ? `<button class="btn red" data-a="cut" data-id="${p.id}">Cortar</button>` : ''}
        ${p.team && p.team !== me() && !C().sim && !C().clubless ? `<button class="btn pri" data-a="tradeFor" data-id="${p.id}">Proponer traspaso</button>` : ''}
        ${!p.team && !C().sim && !C().clubless && W0.s.phase === 'fa' ? `<button class="btn pri" data-a="offerModal" data-id="${p.id}" data-mode="fa">Ofertar contrato</button>` : ''}
        ${!p.team && !C().sim && !C().clubless && ['regular', 'playin', 'playoffs'].includes(W0.s.phase) && W0.s.players.includes(p) ? `<button class="btn pri" data-a="signNow" data-id="${p.id}">Fichar</button>` : ''}
        <div class="grow"></div><button class="btn" data-a="closeModal">Cerrar</button></div>
    </div></div>`, 'wide np');
}

export function openTeam(id: string) {
  const W0 = w(); const t = T(id); const y = capYear(); const TS = W0.s.teams[id];
  const ros = W0.roster(id).sort((a, b) => b.ovr - a.ovr);
  modal(`<div class="row" style="gap:16px;margin-bottom:14px">${badge(id, 72)}<div class="grow"><div class="lab">${t.conf === 'E' ? 'Conferencia Este' : 'Conferencia Oeste'} · ${esc(t.div)}</div><h2 style="font-size:30px">${esc(t.city)} ${esc(t.name)}</h2><div class="muted small">${TS.w}-${TS.l} · ${esc(t.arena)} · fuerza ${W0.strength(id).toFixed(1)} · planilla ${money(W0.payroll(id, y))}</div></div>
    ${id !== me() && !C().sim && !C().clubless ? `<button class="btn pri" data-a="tradeWith" data-t="${id}">Proponer traspaso</button>` : ''}</div>
    <div class="scroll" style="max-height:56vh"><table class="t" data-sk="team"><thead><tr><th>#</th><th>Jugador</th><th>Pos</th><th class="n">Edad</th><th>Niv</th><th>Pot</th><th class="n">Salario</th><th class="n">Años</th><th class="n">PTS</th><th class="n">REB</th><th class="n">AST</th></tr></thead><tbody>${ros.map(p => { const r = statRow(p.st); return `<tr><td class="muted">${esc(p.num)}</td><td>${pname(p)}${p.inj ? ' 🚑' : ''}</td><td>${posTag(p)}</td><td class="n">${age(p, W0.s.year)}</td><td>${ovr(p.ovr)}</td><td>${ovr(p.pot)}</td><td class="n">${money(salaryOf(p, y))}</td><td class="n muted">${yearsLeft(p, y)}</td><td class="n">${r.ppg}</td><td class="n">${r.rpg}</td><td class="n">${r.apg}</td></tr>`; }).join('')}</tbody></table></div>
    <div class="lab" style="margin:12px 0 6px">Picks</div><div class="chip-row">${TS.picks.slice().sort((a, b) => a.year - b.year || a.rd - b.rd).map(k => `<span class="pill">${pickLabel(k)}</span>`).join('')}</div>
    <div class="btns" style="margin-top:14px;justify-content:flex-end"><button class="btn" data-a="closeModal">Cerrar</button></div>`, 'wide');
}

export function openBox(gid: number) {
  const W0 = w(); const g = W0.s.games.find(x => x.id === gid); if (!g) return;
  const lines = g.box ?? [];
  const side = (team: string) => {
    const ls = lines.filter(l => l.team === team).sort((a, b) => Number(b.starter) - Number(a.starter) || b.s.min - a.s.min);
    if (!ls.length) return `<div class="muted small">No se guardó el box score de este partido (solo se guardan los de tu equipo y los de playoffs).</div>`;
    const tot = ls.reduce((a, l) => { for (const k in l.s) (a as any)[k] += (l.s as any)[k]; return a; }, { pts: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, pf: 0 } as any);
    return `<table class="t" data-sk="box"><thead><tr><th>Jugador</th><th class="n">MIN</th><th class="n">PTS</th><th class="n">REB</th><th class="n">AST</th><th class="n">ROB</th><th class="n">TAP</th><th class="n">PÉR</th><th class="n">TC</th><th class="n">3P</th><th class="n">TL</th><th class="n">+/-</th></tr></thead><tbody>${ls.map(l => { const p = W0.p(l.pid); const s = l.s; return `<tr><td>${p ? pname(p) : '?'}${l.starter ? '' : ''}</td><td class="n">${Math.round(s.min)}</td><td class="n"><b>${s.pts}</b></td><td class="n">${s.oreb + s.dreb}</td><td class="n">${s.ast}</td><td class="n">${s.stl}</td><td class="n">${s.blk}</td><td class="n">${s.tov}</td><td class="n">${s.fgm}-${s.fga}</td><td class="n">${s.tpm}-${s.tpa}</td><td class="n">${s.ftm}-${s.fta}</td><td class="n">${s.pm > 0 ? '+' : ''}${s.pm}</td></tr>`; }).join('')}
      <tr data-fixed="1"><td><b>Total</b></td><td></td><td class="n"><b>${tot.pts}</b></td><td class="n">${tot.oreb + tot.dreb}</td><td class="n">${tot.ast}</td><td class="n">${tot.stl}</td><td class="n">${tot.blk}</td><td class="n">${tot.tov}</td><td class="n">${tot.fgm}-${tot.fga}</td><td class="n">${tot.tpm}-${tot.tpa}</td><td class="n">${tot.ftm}-${tot.fta}</td><td></td></tr></tbody></table>`;
  };
  const q = g.q ?? [];
  const tot = (team: string) => lines.filter(l => l.team === team).reduce((a, l) => { for (const k in l.s) (a as any)[k] = ((a as any)[k] || 0) + (l.s as any)[k]; return a; }, {} as Record<string, number>);
  const ta = tot(g.a), th = tot(g.h);
  const gs = (x: StatLine) => x.pts + 0.4 * x.fgm - 0.7 * x.fga - 0.4 * (x.fta - x.ftm) + 0.7 * x.oreb + 0.3 * x.dreb + x.stl + 0.7 * x.ast + 0.7 * x.blk - 0.4 * x.pf - x.tov;
  const stars = (team: string) => lines.filter(l => l.team === team).sort((x, y) => gs(y.s) - gs(x.s)).slice(0, 3).map(l => { const p = W0.p(l.pid); return p ? `<div class="row small" style="padding:4px 0">${ovr(p.ovr)}<span class="grow">${pname(p)}</span><span><b>${l.s.pts}</b> PTS · ${l.s.oreb + l.s.dreb} REB · ${l.s.ast} AST</span></div>` : ''; }).join('');
  const cmp = (lab: string, x: number, y: number, fmt = (v: number) => String(v)) => { const t = (x + y) || 1; return `<div style="padding:4px 0"><div class="row small"><b style="width:70px">${fmt(x)}</b><span class="grow muted" style="text-align:center">${lab}</span><b style="width:70px;text-align:right">${fmt(y)}</b></div><div class="row" style="gap:3px;margin-top:3px"><div style="height:5px;border-radius:5px;background:${T(g.a).c1};flex:${x / t}"></div><div style="height:5px;border-radius:5px;background:${T(g.h).c1};flex:${y / t}"></div></div></div>`; };
  const pc = (m = 0, a = 0) => (a ? Math.round(m / a * 100) : 0);
  const winner = g.hs > g.as ? g.h : g.a;
  const summary = lines.length ? `<div class="grid g2" style="margin-bottom:16px">
      <div class="card flat"><h3>Figuras</h3><div class="lab" style="margin:4px 0">${esc(T(g.a).name)}</div>${stars(g.a)}<div class="lab" style="margin:8px 0 4px">${esc(T(g.h).name)}</div>${stars(g.h)}</div>
      <div class="card flat"><h3>Comparación</h3>${cmp('% de campo', pc(ta.fgm, ta.fga), pc(th.fgm, th.fga), v => v + ' %')}${cmp('Triples', ta.tpm || 0, th.tpm || 0)}${cmp('Tiros libres', ta.ftm || 0, th.ftm || 0)}${cmp('Rebotes', (ta.oreb || 0) + (ta.dreb || 0), (th.oreb || 0) + (th.dreb || 0))}${cmp('Asistencias', ta.ast || 0, th.ast || 0)}${cmp('Robos', ta.stl || 0, th.stl || 0)}${cmp('Tapones', ta.blk || 0, th.blk || 0)}${cmp('Pérdidas', ta.tov || 0, th.tov || 0)}</div></div>` : '';
  const qtable = q.length ? `<table class="t quarters" style="max-width:520px;margin:0 auto 16px"><thead><tr><th></th>${q.map((_, i) => `<th>${i < 4 ? i + 1 : 'OT' + (i - 3 > 1 ? i - 3 : '')}</th>`).join('')}<th>T</th></tr></thead><tbody><tr><td>${badge(g.a, 18)} ${T(g.a).abbr}</td>${q.map(x => `<td>${x[1]}</td>`).join('')}<td><b>${g.as}</b></td></tr><tr><td>${badge(g.h, 18)} ${T(g.h).abbr}</td>${q.map(x => `<td>${x[0]}</td>`).join('')}<td><b>${g.hs}</b></td></tr></tbody></table>` : '';
  modal(`<div class="row" style="justify-content:center;gap:22px;margin-bottom:6px">${badge(g.a, 64)}<div style="text-align:center"><div class="lab">${g.kind === 'po' ? 'Playoffs' : g.kind === 'playin' ? 'Play-in' : dayLabel(W0.s.year, g.day)}</div><div class="cond" style="font-size:50px;line-height:1">${g.as} <span class="muted">-</span> ${g.hs}</div><div class="muted small">${g.ot ? `Final (${g.ot > 1 ? g.ot : ''}OT)` : 'Final'} · gana ${esc(T(winner).name)}</div></div>${badge(g.h, 64)}</div>
    <div style="height:10px"></div>${qtable}${summary}
    <h3>${esc(T(g.a).city)} ${esc(T(g.a).name)}</h3><div class="scroll" style="max-height:none">${side(g.a)}</div>
    <h3 style="margin-top:16px">${esc(T(g.h).city)} ${esc(T(g.h).name)}</h3><div class="scroll" style="max-height:none">${side(g.h)}</div>
    <div class="btns" style="margin-top:14px;justify-content:flex-end"><button class="btn" data-a="closeModal">Cerrar</button></div>`, 'wide');
}

function offerModal(id: number, mode: 'fa' | 'resign') {
  const W0 = w(); const p = W0.p(id); const ny = W0.s.year + 1;
  const ask = askingPrice(p, ny); const max = maxSalary(p.exp, ny); const min = minSalary(p.exp, ny);
  const prev = W0.s.fa?.offers.find(o => o.pid === id && o.team === me());
  S.ui.offer = { id, mode, sal: prev?.sal ?? ask.sal, years: prev?.years ?? ask.years };
  modal(`<div class="row" style="gap:14px">${ovr(p.ovr, true)}<div><div class="lab">${mode === 'resign' ? 'Renovación' : 'Oferta de agencia libre'}</div><h2>${esc(fullName(p))}</h2><div class="muted small">${POS_NAME[p.pos]} · ${age(p, ny)} años · pot ${p.pot}</div></div></div>
    <p style="margin-top:14px">Pide <b>${money(ask.sal)}</b> por temporada durante <b>${ask.years}</b> años. Rango permitido: ${money(min)} a ${money(max)}.</p>
    <div class="grid g2" style="margin-top:8px"><div><div class="lab">Salario anual (M$)</div><input type="number" step="0.1" min="${min}" max="${max}" value="${S.ui.offer.sal}" data-input="offerSal" style="width:100%"></div>
    <div><div class="lab">Años</div><div class="seg">${[1, 2, 3, 4, 5].map(n => `<button class="${S.ui.offer.years === n ? 'on' : ''}" data-a="offerYears" data-v="${n}">${n}</button>`).join('')}</div></div></div>
    <div class="btns" style="margin-top:18px;justify-content:flex-end"><button class="btn" data-a="closeModal">Cancelar</button><button class="btn pri" data-a="offerSend">${mode === 'resign' ? 'Renovar' : 'Enviar oferta'}</button></div>`);
}
function prospectModal(id: number, replace = false) {
  const W0 = w(); const pr = W0.s.prospects.find(x => x.p.id === id); if (!pr) return;
  const v = scoutView(pr); const p = pr.p;
  modal(`<div class="row" style="gap:14px"><span class="ovr ${tier(v.pot)} big" style="font-size:22px">${v.sure ? v.pot : potTxt(v.potLo, v.potHi)}</span><div class="grow"><div class="lab">Prospecto #${pr.rank} · ${esc(pr.cls)}</div><h2>${esc(fullName(p))}</h2><div class="muted small">${POS_NAME[p.pos]} · ${age(p, W0.s.year + 1)} años · ${ht(p.ht)} · envergadura ${ht(pr.wing)} · salto ${pr.vert}" · ${ctry(p.country)} ${esc(pr.school)}</div></div></div>
    <div class="grid g3" style="margin-top:14px">${[['Nivel actual', v.sure ? String(v.ovr) : potTxt(v.ovrLo, v.ovrHi)], ['Potencial', v.sure ? String(v.pot) : potTxt(v.potLo, v.potHi)], ['Scouting', `${pr.scout} %`]].map(([l, x]) => `<div class="card flat"><div class="lab">${l}</div><div class="kpi">${x}</div></div>`).join('')}</div>
    ${pr.stats.length ? `<p class="small" style="margin-top:12px">Por 36 minutos: <b>${pr.stats[0].toFixed(1)}</b> PTS · <b>${pr.stats[1].toFixed(1)}</b> REB · <b>${pr.stats[2].toFixed(1)}</b> AST · <b>${pr.stats[3].toFixed(1)}</b> TAP · <b>${pr.stats[4].toFixed(1)}</b> ROB</p>` : ''}
    ${pr.scout >= 60 ? `<div class="grid g4" style="margin-top:10px">${ATTR_GROUPS.map(([g, ks]) => `<div><div class="lab" style="margin-bottom:6px">${g}</div>${ks.map(k => `<div class="attr"><span>${ATTR_NAME[k]}</span><b class="n">${Math.round(p.a[k] / 3) * 3}</b>${bar(p.a[k])}</div>`).join('')}</div>`).join('')}</div>` : '<p class="muted small">Con más scouting verás sus atributos.</p>'}
    <div class="btns" style="margin-top:14px;justify-content:flex-end">${!C().sim && pr.scout < 100 ? `<button class="btn" data-a="scout" data-id="${id}" data-m="1">🔎 Informe (10 pts · te quedan ${W0.s.scoutPts})</button>` : ''}<button class="btn" data-a="closeModal">Cerrar</button></div>`, 'wide', replace);
}

// ======================= ACCIONES =======================
type Act = (d: DOMStringMap) => void | Promise<void>;
export const screenActions: Record<string, Act> = {
  tab: d => { S.ui[d.k!] = d.v; render(); },
  sort: d => { S.ui[d.k!] = d.v; render(); },
  statTeam: d => { S.ui.statTeam = d.value; render(); },
  cut: d => { const p = w().p(+d.id!); if (S.ui.cutArm !== p.id) { S.ui.cutArm = p.id; toast(`Vuelve a apretar “Cortar” para confirmar: ${esc(fullName(p))} (se paga lo que le queda de contrato).`); setTimeout(() => { if (S.ui.cutArm === p.id) S.ui.cutArm = null; }, 4000); return; } S.ui.cutArm = null; const e = release(w(), p); if (e) toast(e, true); else { closeAll(); toast(`✂️ ${esc(fullName(p))} fue cortado.`); } render(); },
  setStarter: d => {
    const W0 = w(); const TS = W0.s.teams[me()]; const av = W0.available(me()); const auto = autoRotation(av, 9 + Math.round(TS.coachRating));
    const cur = (TS.starters && TS.starters.length === 5 && TS.starters.every(id => av.some(p => p.id === id)) ? TS.starters : auto.starters).slice();
    const pid = +d.value!; const i = +d.i!; const j = cur.indexOf(pid);
    if (j >= 0) cur[j] = cur[i];
    cur[i] = pid; TS.starters = cur;
    TS.mins = { ...auto.mins, ...(TS.mins ?? {}) };
    if ((TS.mins[pid] ?? 0) < 24) TS.mins[pid] = 30;
    render();
  },
  setMin: d => { const TS = w().s.teams[me()]; const av = w().available(me()); const auto = autoRotation(av, 9 + Math.round(TS.coachRating)); TS.mins = { ...auto.mins, ...(TS.mins ?? {}) }; TS.mins[+d.id!] = +d.value!; render(); },
  autoRot: () => { const TS = w().s.teams[me()]; TS.starters = null; TS.mins = null; toast('Rotación automática restablecida.'); render(); },
  tac: d => { const TS = w().s.teams[me()]; (TS.tactics as any)[d.k!] = d.v; render(); },
  tacChk: d => { const TS = w().s.teams[me()]; (TS.tactics as any)[d.k!] = !!d.checked; render(); },
  ticket: d => { const W0 = w(); const TS = W0.s.teams[me()]; TS.ticket = +d.value!; const e = ticketEstimate(W0, me(), TS.ticket); const a = document.getElementById('tk'), b = document.getElementById('tkEst'); if (a) a.textContent = `$${TS.ticket}`; if (b) b.innerHTML = ticketTxt(e); },
  trTeam: d => { S.ui.tr = { them: d.value, give: [], get: [], giveK: [], getK: [] }; render(); },
  trTog: d => { const tr = S.ui.tr; const arr: number[] = tr[d.k!]; const id = +d.id!; const i = arr.indexOf(id); if (i >= 0) arr.splice(i, 1); else arr.push(id); render(); },
  trTogK: d => { const tr = S.ui.tr; const arr: string[] = tr[d.k!]; const i = arr.indexOf(d.id!); if (i >= 0) arr.splice(i, 1); else arr.push(d.id!); render(); },
  trClear: () => { S.ui.tr = { ...S.ui.tr, give: [], get: [], giveK: [], getK: [] }; render(); },
  trAsk: () => { const o = buildOffer(); if (!o.get.length && !o.getK.length) { toast('Primero marca qué quieres recibir.', true); return; } const r = aiAsk(w(), o); if (!r) { toast(`${esc(T(o.them).name)} no encuentra un trato que le sirva con tu plantel.`, true); return; } S.ui.tr.give = r.give.map(p => p.id); S.ui.tr.giveK = r.giveK.map(pickKey); toast(`${esc(T(o.them).name)} propone esto. Revísalo y aprieta “Proponer traspaso”.`); render(); },
  trDo: () => { const o = buildOffer(); const e = doTrade(w(), o); if (e) { toast(esc(e), true); return; } toast('🔁 ¡Traspaso realizado!'); S.ui.tr = { them: o.them, give: [], get: [], giveK: [], getK: [] }; render(); },
  tradeWith: d => { S.ui.tr = { them: d.t, give: [], get: [], giveK: [], getK: [] }; S.screen = 'trade'; closeAll(); render(); },
  tradeFor: d => { const p = w().p(+d.id!); S.ui.tr = { them: p.team, give: [], get: [p.id], giveK: [], getK: [] }; S.screen = 'trade'; closeAll(); render(); },
  offerModal: d => offerModal(+d.id!, d.mode as 'fa' | 'resign'),
  offerSal: d => { S.ui.offer.sal = +d.value!; },
  offerYears: d => { S.ui.offer.years = +d.v!; const el = document.querySelector('#modal .seg'); el?.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === d.v)); },
  offerSend: () => {
    const W0 = w(); const o = S.ui.offer; const p = W0.p(o.id); const sal = Math.round(o.sal * 10) / 10;
    const e = o.mode === 'resign' ? W0.resign(p, sal, o.years) : W0.offer(me(), p, sal, o.years);
    if (e) { toast(esc(e), true); return; }
    closeModal(); toast(o.mode === 'resign' ? `✍️ ${esc(fullName(p))} renovó.` : `📨 Oferta enviada a ${esc(fullName(p))}. Decidirá en los próximos días.`); render();
  },
  offerCancel: d => { const fa = w().s.fa; if (fa) fa.offers = fa.offers.filter(o => !(o.pid === +d.id! && o.team === me())); render(); },
  signNow: d => { const p = w().p(+d.id!); const e = signNow(w(), me(), p); if (e) toast(esc(e), true); else { closeModal(); toast(`✍️ Fichaste a ${esc(fullName(p))}.`); } render(); },
  scout: d => { const e = scout(w(), +d.id!); if (e) toast(esc(e), true); if (d.m) prospectModal(+d.id!, true); else render(); },
  prospect: d => prospectModal(+d.id!),
  draftPick: d => { const W0 = w(); const r = W0.makePick(+d.id!); if (r) toast(`🧢 Elegiste a ${esc(fullName(r.pr.p))} con el pick ${r.slot.pk}.`); render(); },
  draftOne: () => { const W0 = w(); if (W0.s.draft && W0.s.draftPos < W0.s.draft.length) W0.makePick(); render(); },
  lotNext: () => { S.ui.lotShown = Math.min(14, (S.ui.lotShown ?? 0) + 1); render(); },
  lotAll: () => { S.ui.lotShown = 14; render(); },
  startDraft: () => { const W0 = w(); S.ui.lotShown = 0; advanceAuto(W0); S.screen = 'draft'; render(); },
  takeJob: d => { const e = takeJob(w(), d.t!); if (e) { toast(esc(e), true); return; } toast(`🤝 ¡Nuevo trabajo en ${esc(T(d.t!).name)}!`); S.screen = 'home'; render(); },
  resignJob: () => { if (S.ui.resArm !== 1) { S.ui.resArm = 1; toast('Vuelve a apretar “Renunciar” para confirmar. Tu reputación bajará un poco.'); setTimeout(() => { S.ui.resArm = 0; }, 4000); return; } S.ui.resArm = 0; resignJob(w()); S.screen = 'career'; render(); },
  follow: d => { const c = career(w()); c.team = d.t!; toast(`Ahora sigues a ${esc(T(d.t!).name)}.`); S.screen = 'home'; render(); },
  seriesInfo: d => {
    const W0 = w(); const sr = W0.s.series.find(x => x.id === d.id); if (!sr) return;
    const gs = sr.games.map(id => W0.s.games.find(g => g.id === id)!).filter(Boolean);
    modal(`<h2>${esc(T(sr.hi).name)} ${sr.wHi}-${sr.wLo} ${esc(T(sr.lo).name)}</h2><div style="margin-top:12px">${gs.map((g, i) => `<div class="row small" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="lab" style="width:70px">Partido ${i + 1}</span>${badge(g.a, 20)}${T(g.a).abbr} <b>${g.played ? g.as : ''}</b><span class="muted">@</span><b>${g.played ? g.hs : ''}</b> ${T(g.h).abbr}${badge(g.h, 20)}<span class="grow"></span>${g.played ? `<button class="btn xs" data-a="box" data-g="${g.id}">Box</button>` : '<span class="muted">Por jugar</span>'}</div>`).join('')}</div><div class="btns" style="margin-top:14px;justify-content:flex-end"><button class="btn" data-a="closeModal">Cerrar</button></div>`);
  },
  liveAny: d => { const W0 = w(); const g = W0.s.games.find(x => x.id === +d.g!)!; S.live = startLive(g, C().sim ? -1 : W0.follows(g.a) && !W0.follows(g.h) ? 1 : 0); render(); },
  jDay: d => { S.ui.jDay = +d.v!; render(); },
  calM: d => { S.ui.calM = +d.v!; render(); },
  mvY: d => { S.ui.mvY = +d.value!; render(); },
};
void finishGame; void simUntil; void strengthRank;
