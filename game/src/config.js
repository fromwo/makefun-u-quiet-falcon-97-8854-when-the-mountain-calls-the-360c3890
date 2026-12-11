// Every tuning number, colour and piece of fixed text in one place. The playfield is a
// fixed 1280x720 logical area; the renderer scales it to the window, so no rule below
// depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The map grid: 60 columns by 24 rows of ASCII cells, in a 3x3 layout of regions. */
export const MAP = { cols: 60, rows: 24, cellW: 16, cellH: 26, originX: 16, originY: 64 };

/** The right-hand panel: quest, clue, gear, vitals, the log and the credits line. */
export const PANEL = { x: 992, width: 272 };

export const PLAYER = { hp: 20, stamina: 60, stones: 3, attack: 2 };

/** Ordinary foes: glyph, hit points, damage per hit and how far they notice you. */
export const FOE = {
  wolf: { glyph: 'w', name: 'wolf', hp: 3, dmg: 2, sight: 6, speed: 1 },
  bat: { glyph: 'v', name: 'bat', hp: 2, dmg: 1, sight: 5, speed: 2 },
  snake: { glyph: 's', name: 'snake', hp: 2, dmg: 1, sight: 4, speed: 1 },
};

/** The quest's beast: driven out (it flees) once its hit points fall to FLEE_AT or less. */
export const BEAST = { glyph: 'M', name: 'mountain beast', hp: 10, dmg: 3, sight: 7, fleeAt: 3 };

/** The three pieces of gear, each the only key to one kind of danger. */
export const GEAR = {
  torch: { glyph: 'T', name: 'Torch', hazard: 'gloom', verb: 'lights the dark' },
  rope: { glyph: 'R', name: 'Rope', hazard: 'chasm', verb: 'spans the gap' },
  boots: { glyph: 'B', name: 'Iron Boots', hazard: 'scree', verb: 'grip the loose stone' },
};

export const QUESTS = {
  relic: { verb: 'Recover the relic', noun: 'the Sun Relic', glyph: '*', done: 'You lift the Sun Relic from its bed of stone.' },
  curse: { verb: 'Break the curse', noun: 'the old shrine', glyph: 'S', done: 'The curse breaks like ice in spring.' },
  beast: { verb: 'Drive out the beast', noun: 'the mountain beast', glyph: 'M', done: 'The beast turns and flees down the far slope.' },
};

export const PALETTE = {
  backdrop: '#0c0f14',
  mapBg: '#12161d',
  floor: '#8a94a6',
  floorDim: '#4a5261',
  wall: '#6b5a44',
  door: '#c9a86a',
  player: '#ffd94d',
  chasm: '#3d7ea6',
  scree: '#a08c6d',
  gloom: '#2c3442',
  rockfall: '#b0483e',
  relic: '#ffe066',
  shrine: '#7fe3d0',
  beast: '#e5534b',
  wolf: '#d98a4b',
  bat: '#b48ae0',
  snake: '#7ec850',
  gearTorch: '#ffb347',
  gearRope: '#d8c08a',
  gearBoots: '#b8c4d0',
  panel: '#171c26',
  panelEdge: '#2c3442',
  text: '#e8ecf2',
  muted: '#9aa4b5',
  bright: '#ffd94d',
  danger: '#ff6b5e',
  good: '#7ec850',
  banner: '#ffd94d',
};

export const FONT = '"DejaVu Sans Mono", "Liberation Mono", Menlo, Consolas, monospace';
export const MAP_FONT = '18px ' + FONT;
export const PANEL_FONT = '15px ' + FONT;
export const PANEL_FONT_SMALL = '13px ' + FONT;
export const TITLE_FONT = '44px ' + FONT;
export const BIG_FONT = '30px ' + FONT;
