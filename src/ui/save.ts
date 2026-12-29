// Guardado en el navegador (localStorage, comprimido con gzip cuando el navegador lo permite)

import { World, type WorldState } from '../sim/league';

const KEY = 'nba-manager-save-v1';
export interface SaveMeta { team: string; mode: string; year: number; phase: string; manager: string; at: number }

async function gz(text: string): Promise<string> {
  const CS = (globalThis as any).CompressionStream;
  if (!CS) return 'J' + text;
  const stream = new Blob([text]).stream().pipeThrough(new CS('gzip'));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return 'G' + btoa(bin);
}
async function gunz(data: string): Promise<string> {
  if (data[0] === 'J') return data.slice(1);
  const bin = atob(data.slice(1)); const buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  const DS = (globalThis as any).DecompressionStream;
  const stream = new Blob([buf]).stream().pipeThrough(new DS('gzip'));
  return await new Response(stream).text();
}

export async function saveWorld(w: World): Promise<string> {
  try {
    const s = w.save();
    const meta: SaveMeta = { team: s.career?.team ?? '', mode: s.mode, year: s.year, phase: s.phase, manager: s.career?.manager ?? '', at: Date.now() };
    localStorage.setItem(KEY, await gz(JSON.stringify(s)));
    localStorage.setItem(KEY + '-meta', JSON.stringify(meta));
    return '';
  } catch (e) { return 'No se pudo guardar (¿almacenamiento del navegador lleno?).'; }
}
export function saveMeta(): SaveMeta | null { try { const m = localStorage.getItem(KEY + '-meta'); return m ? JSON.parse(m) : null; } catch { return null; } }
export async function loadWorld(): Promise<World | null> {
  try { const d = localStorage.getItem(KEY); if (!d) return null; const s = JSON.parse(await gunz(d)) as WorldState; return new World(s); } catch { return null; }
}
export function deleteSave() { try { localStorage.removeItem(KEY); localStorage.removeItem(KEY + '-meta'); } catch { /* nada */ } }
