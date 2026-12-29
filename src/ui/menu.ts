// Menú principal y creación de partida

import { TEAMS, TEAM } from '../data/teams';
import { REAL_PLAYERS } from '../data/players';
import { esc, badge, ovr, nbaLogo } from './h';
import { saveMeta, deleteSave } from './save';
import { S, render, startNewGame, continueGame, toast } from './app';
import { seasonLabel, PHASE_NAME } from '../sim/league';

function teamStrength(id: string) {
  const ps = REAL_PLAYERS.filter(r => r[2] === id).map(r => r[10] as number).sort((a, b) => b - a).slice(0, 9);
  const wts = [1.4, 1.3, 1.2, 1.1, 1, 0.8, 0.6, 0.45, 0.3];
  return ps.reduce((s, o, i) => s + o * wts[i], 0) / wts.slice(0, ps.length).reduce((a, b) => a + b, 0);
}
function stars(id: string) { return REAL_PLAYERS.filter(r => r[2] === id).sort((a, b) => (b[10] as number) - (a[10] as number)).slice(0, 2); }

export function renderMenu(): string {
  const m = S.menu;
  if (m === 'new') return newGame();
  const meta = saveMeta();
  return `<div class="menu"><div class="court-bg"></div>
    <div class="mcard" style="position:relative;text-align:center">
      <div style="margin-bottom:18px">${nbaLogo(84)}</div>
      <div class="lab" style="letter-spacing:.4em;margin-bottom:10px">Temporada 2026-27 · planteles reales</div>
      <div class="logo">NBA <span>MANAGER</span></div>
      <p class="muted" style="font-size:16px;max-width:560px;margin:14px auto 26px">Arma tu dinastía como GM y entrenador, o sigue la liga entera en modo simulador. Draft completo, agencia libre con tope salarial, impuesto de lujo y aprons, traspasos y partidos en vivo jugada a jugada.</p>
      <div class="btns" style="justify-content:center">
        ${meta ? `<button class="btn pri big" data-a="menuContinue">▶ Continuar · ${meta.team ? esc(TEAM[meta.team]?.name ?? '') : 'sin equipo'} ${seasonLabel(meta.year)} (${PHASE_NAME[meta.phase as keyof typeof PHASE_NAME] ?? ''})</button>` : ''}
        <button class="btn ${meta ? '' : 'pri'} big" data-a="menuNew">Nueva partida</button>
        ${meta ? '<button class="btn red big" data-a="menuDelete">Borrar partida</button>' : ''}
      </div>
      <div class="muted small" style="margin-top:34px">Jugadores y contratos desde Basketball-Reference · clase del draft 2027 según el big board de Tankathon</div>
    </div></div>`;
}

function newGame() {
  const u = S.ui; u.newMode ??= 'career'; u.newTeam ??= ''; u.newSort ??= 'conf'; u.newConf ??= 'all';
  let teams = TEAMS.slice();
  if (u.newSort === 'str') teams.sort((a, b) => teamStrength(b.id) - teamStrength(a.id));
  else if (u.newSort === 'weak') teams.sort((a, b) => teamStrength(a.id) - teamStrength(b.id));
  else teams.sort((a, b) => a.conf.localeCompare(b.conf) || a.city.localeCompare(b.city));
  const sel = u.newTeam ? TEAM[u.newTeam] : null;
  const card = (id: string) => {
    const t = TEAM[id]; const st = teamStrength(id); const ss = stars(id);
    return `<div class="tcard ${u.newTeam === id ? 'on' : ''}" style="--tc1:${t.c1};--tc2:${t.c2};color:#fff" data-a="pickTeam" data-t="${id}">
      <div class="bdg">${badge(id, 96)}</div>
      <div class="city">${esc(t.city)}</div><div class="nm">${esc(t.name)}</div>
      <div class="meta">${ovr(Math.round(st))} <span style="opacity:.85">${ss.map(r => esc(String(r[1]).split(' ').slice(-1)[0])).join(' · ')}</span></div></div>`;
  };
  return `<div class="page" style="max-width:1200px;margin:0 auto">
    <div class="ph"><div><div class="lab">Nueva partida</div><h1>${u.newMode === 'sim' ? 'Modo simulador' : 'Elige tu franquicia'}</h1></div><div class="grow"></div><button class="btn" data-a="menuBack">← Volver</button></div>
    <div class="grid g-hero">
      ${u.newMode === 'sim' ? `<div class="card" style="display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;min-height:420px;gap:14px">${nbaLogo(90)}
        <h2 style="font-size:30px">Los 30 equipos en manos de la IA</h2>
        <p class="muted" style="max-width:520px">No eliges equipo ni tomas decisiones: la liga avanza sola, con traspasos, draft y agencia libre manejados por la IA. Tú decides cómo verla: partido a partido (en vivo o simulado), por jornada, por semana, por mes o temporadas completas.</p>
        <div class="row wrap" style="justify-content:center;max-width:620px">${TEAMS.map(t => badge(t.id, 34)).join('')}</div></div>` : `<div class="card">
        <div class="row wrap" style="margin-bottom:12px"><div class="seg">
          <button class="${u.newSort === 'conf' ? 'on' : ''}" data-a="newSort" data-v="conf">Por conferencia</button><button class="${u.newSort === 'str' ? 'on' : ''}" data-a="newSort" data-v="str">Más fuertes</button><button class="${u.newSort === 'weak' ? 'on' : ''}" data-a="newSort" data-v="weak">Reconstrucción</button></div><div class="grow"></div>
          <div class="seg">${[['all', 'Ambas conferencias'], ['E', 'Este'], ['W', 'Oeste']].map(([k, l]) => `<button class="${u.newConf === k ? 'on' : ''}" data-a="newConf" data-v="${k}">${l}</button>`).join('')}</div></div>
        ${u.newSort === 'conf'
          ? (['E', 'W'] as const).filter(cf => u.newConf === 'all' || u.newConf === cf).map(cf => `<div class="lab" style="margin:6px 0 8px">Conferencia ${cf === 'E' ? 'Este' : 'Oeste'}</div><div class="teams" style="margin-bottom:14px">${teams.filter(t => t.conf === cf).map(t => card(t.id)).join('')}</div>`).join('')
          : `<div class="teams">${teams.filter(t => u.newConf === 'all' || t.conf === u.newConf).map(t => card(t.id)).join('')}</div>`}
      </div>`}
      <div class="col">
        <div class="card"><h3>Modo de juego</h3>
          <div class="col">
            <div class="card flat click" data-a="newMode" data-v="career" style="${u.newMode === 'career' ? 'outline:2px solid var(--acc)' : ''}"><b class="cond" style="font-size:18px">🏛 Carrera · GM y entrenador</b><div class="muted small">Armas el plantel (draft, traspasos, agencia libre, renovaciones) y diriges los partidos. La directiva te pone objetivos con prioridades: si no cumples, te despiden. Tu reputación decide qué equipos te quieren.</div></div>
            <div class="card flat click" data-a="newMode" data-v="sim" style="${u.newMode === 'sim' ? 'outline:2px solid var(--acc)' : ''}"><b class="cond" style="font-size:18px">🔭 Simulador</b><div class="muted small">La IA maneja a los 30 equipos. Sigues la liga, juegas en vivo cualquier partido y cambias de equipo cuando quieras. Ideal para simular décadas.</div></div>
          </div></div>
        ${u.newMode === 'sim' ? `<button class="btn pri big" style="width:100%;justify-content:center" data-a="newStart">Comenzar simulación ▸</button>` : `<div class="card"><h3>Tu nombre</h3><input type="text" id="mgr" value="${esc(u.newName ?? 'Esteban Camus')}" style="width:100%" data-input="newName" /></div>
        <div class="card" style="--c1:${sel?.c1 ?? '#333'}"><div class="stripe" style="background:linear-gradient(90deg,${sel?.c1 ?? '#333'},${sel?.c2 ?? '#666'})"></div>
          ${sel ? `<div class="row">${badge(sel.id, 56)}<div><div class="cond" style="font-size:22px">${esc(sel.city)} ${esc(sel.name)}</div><div class="muted small">${esc(sel.arena)} · ${sel.cap.toLocaleString('es-CL')} asientos · mercado ${'★'.repeat(sel.market)}</div></div></div>` : '<div class="muted">Elige un equipo de la lista.</div>'}
          <button class="btn pri big" style="width:100%;margin-top:14px;justify-content:center" data-a="newStart" ${sel ? '' : 'disabled'}>Comenzar ▸</button></div>`}
      </div>
    </div></div>`;
}

export const menuActions: Record<string, (d: DOMStringMap) => void> = {
  menuNew: () => { S.menu = 'new'; render(); },
  menuBack: () => { S.menu = 'main'; render(); },
  menuContinue: () => { void continueGame(); },
  menuDelete: () => { if (confirmDelete()) { deleteSave(); toast('Partida borrada.'); render(); } },
  pickTeam: d => { S.ui.newTeam = d.t; render(); },
  newMode: d => { S.ui.newMode = d.v; render(); },
  newSort: d => { S.ui.newSort = d.v; render(); },
  newConf: d => { S.ui.newConf = d.v; render(); },
  newName: d => { S.ui.newName = d.value; },
  newStart: () => { const u = S.ui; if (!u.newTeam && u.newMode !== 'sim') return; startNewGame(u.newTeam, (u.newName ?? 'Esteban Camus').trim(), u.newMode === 'sim', (Date.now() % 1e9) | 0); },
};
let delArmed = 0;
function confirmDelete() { const now = Date.now(); if (now - delArmed < 3000) return true; delArmed = now; toast('Vuelve a apretar “Borrar partida” para confirmar.'); return false; }
