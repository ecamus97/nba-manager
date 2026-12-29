// Piezas de interfaz reutilizables (HTML como texto)

import { TEAM, flag, COUNTRY } from '../data/teams';
import type { Player, StatLine } from '../sim/types';
import { POS_NAME } from '../sim/types';
import { fullName } from '../sim/players';

export const esc = (s: string) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const money = (m: number) => `${m < 0 ? '−' : ''}$${Math.abs(m) >= 100 ? Math.round(Math.abs(m)) : Math.abs(m).toFixed(1)}M`;
export const pctf = (x: number, d = 1) => (isFinite(x) ? (x * 100).toFixed(d) : '0.0');
export const avg = (n: number, g: number, d = 1) => (g ? (n / g).toFixed(d) : '0.0');

export function textOn(hex: string) {
  const c = hex.replace('#', ''); const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#0b0e14' : '#ffffff';
}
/** Escudo del equipo: monograma con sus colores */
/** Escudo del equipo: el logo real (public/logos) */
export function badge(id: string, size = 32) {
  const t = TEAM[id]; if (!t) return '';
  return `<img class="badge" src="logos/${id}.png" width="${size}" height="${size}" alt="${esc(t.name)}" title="${esc(t.city)} ${esc(t.name)}" loading="lazy" decoding="async">`;
}
export const nbaLogo = (h = 28) => `<img class="nbalogo" src="logos/NBA.png" alt="NBA" style="height:${h}px;width:auto">`;
/** Monograma con los colores del equipo (respaldo) */
export function monogram(id: string, size = 32) {
  const t = TEAM[id]; if (!t) return '';
  const fs = size * (t.abbr.length > 3 ? 0.28 : 0.34);
  return `<svg class="badge" width="${size}" height="${size}" viewBox="0 0 40 40" aria-label="${esc(t.name)}"><defs><linearGradient id="g${id}${size}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.c1}"/><stop offset="1" stop-color="${shade(t.c1, -25)}"/></linearGradient></defs><circle cx="20" cy="20" r="18.5" fill="url(#g${id}${size})" stroke="${t.c2}" stroke-width="2.6"/><text x="20" y="21" text-anchor="middle" dominant-baseline="middle" font-family="Oswald, Impact, sans-serif" font-weight="700" font-size="${(fs / size * 40).toFixed(1)}" fill="${textOn(t.c1)}" letter-spacing=".5">${t.abbr}</text></svg>`;
}
export function shade(hex: string, pct: number) {
  const c = hex.replace('#', ''); const f = (i: number) => Math.max(0, Math.min(255, Math.round(parseInt(c.slice(i, i + 2), 16) * (1 + pct / 100))));
  return `#${[0, 2, 4].map(i => f(i).toString(16).padStart(2, '0')).join('')}`;
}

/** Ficha de nivel con el color de su categoría (como en el 2K) */
export function tier(o: number) { return o >= 90 ? 't-ame' : o >= 85 ? 't-ruby' : o >= 80 ? 't-gold' : o >= 75 ? 't-silver' : o >= 70 ? 't-bronze' : 't-base'; }
export const ovr = (o: number, big = false) => `<span class="ovr ${tier(o)}${big ? ' big' : ''}">${Math.round(o)}</span>`;
export const potTxt = (lo: number, hi: number) => (lo === hi ? `${hi}` : `${lo}–${hi}`);

export const pname = (p: Player) => `<span class="pl click" data-a="player" data-id="${p.id}">${esc(fullName(p))}</span>`;
export const posTag = (p: Player) => `<span class="pos" title="${POS_NAME[p.pos]}">${p.pos}</span>`;
export const ctry = (c: string) => `<span title="${esc(COUNTRY[c]?.[0] ?? c)}">${flag(c)}</span>`;
export const ht = (inch: number) => `${Math.floor(inch / 12)}'${Math.round(inch % 12)}"`;
export const htCm = (inch: number) => `${Math.round(inch * 2.54)} cm`;

export function bar(v: number, max = 99) {
  const w = Math.max(0, Math.min(100, (v / max) * 100));
  return `<div class="bar"><i class="${tier(v)}" style="width:${w}%"></i></div>`;
}
export function statRow(s: StatLine) {
  const g = Math.max(1, s.gp);
  return { ppg: avg(s.pts, g), rpg: avg(s.oreb + s.dreb, g), apg: avg(s.ast, g), spg: avg(s.stl, g), bpg: avg(s.blk, g), mpg: avg(s.min, g), fg: s.fga ? pctf(s.fgm / s.fga) : '—', tp: s.tpa ? pctf(s.tpm / s.tpa) : '—', ft: s.fta ? pctf(s.ftm / s.fta) : '—' };
}
export const icon = (name: string) => ({
  home: '⌂', roster: '👥', rot: '⟳', tac: '♟', cal: '📅', table: '🏆', stats: '📊', trade: '⇄', fa: '✍', draft: '🧢', fin: '💰', board: '🏛', league: '🌐', news: '📰', po: '🏀',
} as Record<string, string>)[name] ?? '•';
