// Las 30 franquicias de la NBA (temporada 2026-27)

export type Conf = 'E' | 'W';
export interface TeamDef {
  id: string;      // código de Basketball-Reference
  abbr: string;    // sigla que se muestra
  city: string; name: string;
  conf: Conf; div: string;
  c1: string; c2: string; // colores
  arena: string; cap: number;
  market: number;  // tamaño de mercado 1 (chico) a 5 (enorme): ingresos y atractivo para agentes libres
}

const T = (id: string, abbr: string, city: string, name: string, conf: Conf, div: string, c1: string, c2: string, arena: string, cap: number, market: number): TeamDef =>
  ({ id, abbr, city, name, conf, div, c1, c2, arena, cap, market });

export const TEAMS: TeamDef[] = [
  T('BOS', 'BOS', 'Boston', 'Celtics', 'E', 'Atlántico', '#007A33', '#BA9653', 'TD Garden', 19156, 4),
  T('BRK', 'BKN', 'Brooklyn', 'Nets', 'E', 'Atlántico', '#111111', '#FFFFFF', 'Barclays Center', 17732, 5),
  T('NYK', 'NYK', 'New York', 'Knicks', 'E', 'Atlántico', '#006BB6', '#F58426', 'Madison Square Garden', 19812, 5),
  T('PHI', 'PHI', 'Philadelphia', '76ers', 'E', 'Atlántico', '#006BB6', '#ED174C', 'Xfinity Mobile Arena', 20478, 4),
  T('TOR', 'TOR', 'Toronto', 'Raptors', 'E', 'Atlántico', '#CE1141', '#000000', 'Scotiabank Arena', 19800, 4),
  T('CHI', 'CHI', 'Chicago', 'Bulls', 'E', 'Central', '#CE1141', '#000000', 'United Center', 20917, 5),
  T('CLE', 'CLE', 'Cleveland', 'Cavaliers', 'E', 'Central', '#860038', '#FDBB30', 'Rocket Arena', 19432, 2),
  T('DET', 'DET', 'Detroit', 'Pistons', 'E', 'Central', '#C8102E', '#1D42BA', 'Little Caesars Arena', 20332, 3),
  T('IND', 'IND', 'Indiana', 'Pacers', 'E', 'Central', '#002D62', '#FDBB30', 'Gainbridge Fieldhouse', 17923, 2),
  T('MIL', 'MIL', 'Milwaukee', 'Bucks', 'E', 'Central', '#00471B', '#EEE1C6', 'Fiserv Forum', 17341, 1),
  T('ATL', 'ATL', 'Atlanta', 'Hawks', 'E', 'Sureste', '#E03A3E', '#C1D32F', 'State Farm Arena', 17044, 3),
  T('CHO', 'CHA', 'Charlotte', 'Hornets', 'E', 'Sureste', '#1D1160', '#00788C', 'Spectrum Center', 19077, 2),
  T('MIA', 'MIA', 'Miami', 'Heat', 'E', 'Sureste', '#98002E', '#F9A01B', 'Kaseya Center', 19600, 4),
  T('ORL', 'ORL', 'Orlando', 'Magic', 'E', 'Sureste', '#0077C0', '#C4CED4', 'Kia Center', 18846, 2),
  T('WAS', 'WAS', 'Washington', 'Wizards', 'E', 'Sureste', '#002B5C', '#E31837', 'Capital One Arena', 20356, 3),
  T('DEN', 'DEN', 'Denver', 'Nuggets', 'W', 'Noroeste', '#0E2240', '#FEC524', 'Ball Arena', 19520, 3),
  T('MIN', 'MIN', 'Minnesota', 'Timberwolves', 'W', 'Noroeste', '#0C2340', '#78BE20', 'Target Center', 18978, 2),
  T('OKC', 'OKC', 'Oklahoma City', 'Thunder', 'W', 'Noroeste', '#007AC1', '#EF3B24', 'Paycom Center', 18203, 1),
  T('POR', 'POR', 'Portland', 'Trail Blazers', 'W', 'Noroeste', '#E03A3E', '#000000', 'Moda Center', 19393, 2),
  T('UTA', 'UTA', 'Utah', 'Jazz', 'W', 'Noroeste', '#4B2683', '#000000', 'Delta Center', 18306, 1),
  T('GSW', 'GSW', 'Golden State', 'Warriors', 'W', 'Pacífico', '#1D428A', '#FFC72C', 'Chase Center', 18064, 5),
  T('LAC', 'LAC', 'LA', 'Clippers', 'W', 'Pacífico', '#C8102E', '#1D428A', 'Intuit Dome', 18000, 4),
  T('LAL', 'LAL', 'Los Angeles', 'Lakers', 'W', 'Pacífico', '#552583', '#FDB927', 'Crypto.com Arena', 18997, 5),
  T('PHO', 'PHX', 'Phoenix', 'Suns', 'W', 'Pacífico', '#1D1160', '#E56020', 'PHX Arena', 17071, 3),
  T('SAC', 'SAC', 'Sacramento', 'Kings', 'W', 'Pacífico', '#5A2D81', '#63727A', 'Golden 1 Center', 17608, 2),
  T('DAL', 'DAL', 'Dallas', 'Mavericks', 'W', 'Suroeste', '#00538C', '#B8C4CA', 'American Airlines Center', 19200, 4),
  T('HOU', 'HOU', 'Houston', 'Rockets', 'W', 'Suroeste', '#CE1141', '#C4CED4', 'Toyota Center', 18055, 4),
  T('MEM', 'MEM', 'Memphis', 'Grizzlies', 'W', 'Suroeste', '#5D76A9', '#12173F', 'FedExForum', 17794, 1),
  T('NOP', 'NOP', 'New Orleans', 'Pelicans', 'W', 'Suroeste', '#0C2340', '#C8102E', 'Smoothie King Center', 16867, 1),
  T('SAS', 'SAS', 'San Antonio', 'Spurs', 'W', 'Suroeste', '#C4CED4', '#000000', 'Frost Bank Center', 18418, 2),
];
export const TEAM: Record<string, TeamDef> = Object.fromEntries(TEAMS.map(t => [t.id, t]));
export const DIVS: Record<Conf, string[]> = { E: ['Atlántico', 'Central', 'Sureste'], W: ['Noroeste', 'Pacífico', 'Suroeste'] };
export const fullName = (id: string) => `${TEAM[id].city} ${TEAM[id].name}`;

/** Países (código de Basketball-Reference) → nombre y bandera */
export const COUNTRY: Record<string, [string, string]> = {
  US: ['Estados Unidos', '🇺🇸'], CA: ['Canadá', '🇨🇦'], FR: ['Francia', '🇫🇷'], RS: ['Serbia', '🇷🇸'], SI: ['Eslovenia', '🇸🇮'], GR: ['Grecia', '🇬🇷'],
  DE: ['Alemania', '🇩🇪'], ES: ['España', '🇪🇸'], AU: ['Australia', '🇦🇺'], TR: ['Turquía', '🇹🇷'], CM: ['Camerún', '🇨🇲'], NG: ['Nigeria', '🇳🇬'],
  LT: ['Lituania', '🇱🇹'], LV: ['Letonia', '🇱🇻'], HR: ['Croacia', '🇭🇷'], IT: ['Italia', '🇮🇹'], BS: ['Bahamas', '🇧🇸'], JM: ['Jamaica', '🇯🇲'],
  DO: ['Rep. Dominicana', '🇩🇴'], BR: ['Brasil', '🇧🇷'], AR: ['Argentina', '🇦🇷'], JP: ['Japón', '🇯🇵'], CN: ['China', '🇨🇳'], GB: ['Reino Unido', '🇬🇧'],
  IL: ['Israel', '🇮🇱'], FI: ['Finlandia', '🇫🇮'], SE: ['Suecia', '🇸🇪'], CH: ['Suiza', '🇨🇭'], AT: ['Austria', '🇦🇹'], CZ: ['Chequia', '🇨🇿'],
  UA: ['Ucrania', '🇺🇦'], GE: ['Georgia', '🇬🇪'], ME: ['Montenegro', '🇲🇪'], BA: ['Bosnia', '🇧🇦'], SN: ['Senegal', '🇸🇳'], SS: ['Sudán del Sur', '🇸🇸'],
  CD: ['RD Congo', '🇨🇩'], ML: ['Malí', '🇲🇱'], NZ: ['Nueva Zelanda', '🇳🇿'], PL: ['Polonia', '🇵🇱'], NL: ['Países Bajos', '🇳🇱'], BE: ['Bélgica', '🇧🇪'],
  PT: ['Portugal', '🇵🇹'], DK: ['Dinamarca', '🇩🇰'], RU: ['Rusia', '🇷🇺'], MX: ['México', '🇲🇽'], PR: ['Puerto Rico', '🇵🇷'], VE: ['Venezuela', '🇻🇪'],
  GN: ['Guinea', '🇬🇳'], AO: ['Angola', '🇦🇴'], EG: ['Egipto', '🇪🇬'], TN: ['Túnez', '🇹🇳'], LC: ['Santa Lucía', '🇱🇨'], HT: ['Haití', '🇭🇹'],
  GH: ['Ghana', '🇬🇭'], SD: ['Sudán', '🇸🇩'], BG: ['Bulgaria', '🇧🇬'], MK: ['Macedonia del Norte', '🇲🇰'], IS: ['Islandia', '🇮🇸'], KR: ['Corea del Sur', '🇰🇷'],
  PH: ['Filipinas', '🇵🇭'], CV: ['Cabo Verde', '🇨🇻'], CG: ['Congo', '🇨🇬'], GA: ['Gabón', '🇬🇦'], NO: ['Noruega', '🇳🇴'], EE: ['Estonia', '🇪🇪'],
  HU: ['Hungría', '🇭🇺'], ZA: ['Sudáfrica', '🇿🇦'], RO: ['Rumania', '🇷🇴'], SK: ['Eslovaquia', '🇸🇰'], BZ: ['Belice', '🇧🇿'], TT: ['Trinidad y Tobago', '🇹🇹'], VI: ['Islas Vírgenes', '🇻🇮'],
};
export const flag = (c: string) => COUNTRY[c]?.[1] ?? '🏳️';
