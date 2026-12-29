// Tipos del mundo del juego

export type Pos = 'PG' | 'SG' | 'SF' | 'PF' | 'C';
export const POSITIONS: Pos[] = ['PG', 'SG', 'SF', 'PF', 'C'];
export const POS_NAME: Record<Pos, string> = { PG: 'Base', SG: 'Escolta', SF: 'Alero', PF: 'Ala-pívot', C: 'Pívot' };

export const ATTRS = ['ins', 'mid', 'three', 'ft', 'pas', 'hand', 'reb', 'inD', 'perD', 'stl', 'blk', 'ath', 'iq', 'sta'] as const;
export type AttrKey = typeof ATTRS[number];
export type Attrs = Record<AttrKey, number>;
export const ATTR_NAME: Record<AttrKey, string> = {
  ins: 'Finalización', mid: 'Media distancia', three: 'Triple', ft: 'Tiro libre', pas: 'Pase', hand: 'Manejo',
  reb: 'Rebote', inD: 'Defensa interior', perD: 'Defensa perimetral', stl: 'Robo', blk: 'Tapón', ath: 'Atletismo', iq: 'IQ', sta: 'Resistencia',
};
export const ATTR_GROUPS: [string, AttrKey[]][] = [
  ['Ataque', ['ins', 'mid', 'three', 'ft']], ['Creación', ['pas', 'hand', 'iq']], ['Defensa', ['inD', 'perD', 'stl', 'blk']], ['Físico', ['reb', 'ath', 'sta']],
];

/** Tendencias (de las estadísticas reales): cómo juega, no qué tan bien */
export interface Tend { usg: number; r3: number; rft: number; astp: number; tov: number }

export interface StatLine {
  gp: number; gs: number; min: number; pts: number; oreb: number; dreb: number; ast: number; stl: number; blk: number; tov: number;
  fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number; pf: number; pm: number;
}
export const emptyLine = (): StatLine => ({ gp: 0, gs: 0, min: 0, pts: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, pf: 0, pm: 0 });

export interface Contract {
  sal: number[];   // millones por temporada, desde la temporada `start`
  start: number;   // temporada (año de inicio) del primer salario
  rookie?: boolean;
  option?: 'player' | 'team'; // opción en el último año
}

export interface Season { year: number; team: string; gp: number; min: number; pts: number; reb: number; ast: number; stl: number; blk: number; fg: number; tp: number; ovr: number; po?: boolean }

export interface Player {
  id: number; bref?: string;
  fn: string; ln: string; pos: Pos;
  born: number;     // año de nacimiento
  ht: number; wt: number; country: string; college: string;
  a: Attrs; t: Tend;
  ovr: number; pot: number;
  team: string | null;      // null = agente libre
  contract: Contract | null;
  bird: number;             // temporadas seguidas en su equipo (derechos Bird a partir de 3)
  num: string;
  inj: { games: number; what: string } | null;
  st: StatLine; po: StatLine;
  hist: Season[];
  draft: { year: number; rd: number; pk: number; team: string } | null;
  exp: number;
  mood: number;             // 0-100
  dev: number;              // ética de trabajo (-3..3): acelera o frena su progresión
  awards: string[];
  energy: number;           // cansancio acumulado entre partidos (0-100)
  retired?: boolean;
  last?: string;            // último equipo (para saber de dónde viene un agente libre)
}

export interface Tactics {
  pace: 'slow' | 'normal' | 'fast';
  focus: 'inside' | 'balanced' | 'outside';
  defense: 'man' | 'switch' | 'zone';
  crash: boolean;       // ir al rebote ofensivo (más rebotes, menos defensa de transición)
  press: boolean;       // presión toda la cancha (más robos, más cansancio y faltas)
}
export const defaultTactics = (): Tactics => ({ pace: 'normal', focus: 'balanced', defense: 'man', crash: false, press: false });

export interface Pick { year: number; rd: 1 | 2; orig: string }

export interface TeamState {
  id: string;
  w: number; l: number; hw: number; hl: number; cw: number; cl: number; dw: number; dl: number;
  streak: number; last: string;   // racha (+ ganadas / - perdidas), últimos resultados 'WLWW…'
  pf: number; pa: number;
  tactics: Tactics;
  starters: number[] | null;      // quinteto elegido por el usuario (si no, automático)
  mins: Record<number, number> | null; // minutos objetivo del usuario
  picks: Pick[];
  cash: number; ticket: number; hype: number;
  fin: Record<string, number>;    // ingresos (+) y gastos (-) de la temporada
  coachRating: number;            // calidad del entrenador de la IA (para los equipos que no maneja el usuario)
}

export interface Game {
  id: number; day: number; h: string; a: string;
  played: boolean; hs: number; as: number; ot: number;
  kind: 'reg' | 'cup' | 'playin' | 'po';
  series?: string;        // id de la serie de playoffs
  box?: BoxLine[];        // se guarda para los partidos del usuario y de playoffs
  top?: [number, number, number, number]; // mejor anotador de cada equipo: [pid local, pts, pid visita, pts]
  q?: number[][];         // puntos por cuarto [local, visita] (cuando se guarda el box)
}
export interface BoxLine { pid: number; team: string; s: StatLine; starter: boolean }

export interface Series {
  id: string; round: number; conf: 'E' | 'W' | 'F';
  hi: string; lo: string; hiSeed: number; loSeed: number;
  wHi: number; wLo: number; games: number[]; winner?: string;
}

export interface News { day: number; year: number; text: string; kind: 'info' | 'trade' | 'fa' | 'inj' | 'award' | 'board' | 'draft' | 'game'; team?: string; title?: string; body?: string; pid?: number; big?: boolean; ph?: string }
