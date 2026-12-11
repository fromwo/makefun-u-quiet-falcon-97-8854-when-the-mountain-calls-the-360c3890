// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. The map is ASCII text on a canvas;
// the right panel always shows the seed, the region, the quest, the clue, the gear, the
// vitals and the log, so every screenshot carries the whole game state.
import { FIELD, FONT, MAP, PALETTE, PANEL, PLAYER } from './config.js';
import { GEAR } from './config.js';
import { regionOf } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const GEAR_ORDER = ['torch', 'rope', 'boots'];
const GEAR_COLOR = { torch: PALETTE.gearTorch, rope: PALETTE.gearRope, boots: PALETTE.gearBoots };

/** Split `text` into lines of at most `width` characters, on word boundaries. */
function wrap(text, width) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line.length > 0 && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line.length > 0 ? line + ' ' + word : word;
    }
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function font(size) {
    if (!fonts.has(size)) fonts.set(size, size + 'px ' + FONT);
    return fonts.get(size);
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align) {
    context.font = font(size);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'top';
    context.fillText(value, x, y);
  }

  function tileColor(world, x, y) {
    const tile = world.at(x, y);
    if (tile === '#') return PALETTE.wall;
    if (tile === '~') return PALETTE.chasm;
    if (tile === ',') return PALETTE.scree;
    if (tile === ' ') return world.player.gear.torch ? PALETTE.floorDim : PALETTE.gloom;
    if (tile === 'X') return PALETTE.rockfall;
    return PALETTE.floor;
  }

  function drawMap(world) {
    context.fillStyle = PALETTE.mapBg;
    context.fillRect(MAP.originX - 4, MAP.originY - 4, MAP.cols * MAP.cellW + 8, MAP.rows * MAP.cellH + 8);
    const foes = world.foes();
    const gearItems = world.gearItems();
    const objective = world.objective();
    const trailhead = world.trailhead();
    const player = world.player;
    context.font = font(18);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (let y = 0; y < MAP.rows; y += 1) {
      for (let x = 0; x < MAP.cols; x += 1) {
        const cx = MAP.originX + x * MAP.cellW + MAP.cellW / 2;
        const cy = MAP.originY + y * MAP.cellH + MAP.cellH / 2;
        const tile = world.at(x, y);
        let glyph = tile === ' ' ? '.' : tile;
        let color = tileColor(world, x, y);
        if (x === trailhead.x && y === trailhead.y && !(player.x === x && player.y === y)) {
          glyph = 'H';
          color = PALETTE.door;
        }
        const gear = gearItems.find((g) => g.x === x && g.y === y);
        if (gear) {
          glyph = GEAR[gear.kind].glyph;
          color = GEAR_COLOR[gear.kind];
        }
        if (objective && objective.x === x && objective.y === y) {
          glyph = objective.glyph;
          color = objective.kind === 'shrine' ? PALETTE.shrine : PALETTE.relic;
        }
        const foe = foes.find((f) => f.x === x && f.y === y);
        if (foe) {
          glyph = foe.glyph;
          color = foe.isBeast ? PALETTE.beast : { wolf: PALETTE.wolf, bat: PALETTE.bat, snake: PALETTE.snake }[foe.kind];
        }
        if (player.x === x && player.y === y) {
          glyph = '@';
          color = PALETTE.player;
        }
        context.fillStyle = color;
        context.fillText(glyph, cx, cy + 1);
      }
    }
    // Faint region numbers, one per room, so the nine regions read at a glance.
    context.font = font(13);
    for (let region = 0; region < 9; region += 1) {
      const room = world.rooms()[region];
      const cx = MAP.originX + room.x * MAP.cellW + MAP.cellW / 2;
      const cy = MAP.originY + room.y * MAP.cellH + MAP.cellH / 2;
      context.fillStyle = '#39415a';
      context.fillText(String(region + 1), cx, cy + 1);
    }
  }

  function drawTopBar(world) {
    const quest = world.quest();
    const region = regionOf(world.player.x, world.player.y) + 1;
    text('WHEN THE MOUNTAIN CALLS', 16, 14, 26, PALETTE.text, 'left');
    const phase = world.state.phase === 'return' ? 'RETURNING' : world.state.phase === 'out' ? 'OUTBOUND' : world.state.phase.toUpperCase();
    text('SEED ' + world.state.seed + '   REGION ' + region + '/9   ' + phase, 1264, 20, 20, PALETTE.muted, 'right');
    if (world.state.changed) {
      text('THE PASS HAS CHANGED', 640, 44, 16, PALETTE.banner, 'center');
    } else {
      text(quest.title.toUpperCase(), 640, 44, 16, PALETTE.muted, 'center');
    }
  }

  function bar(x, y, width, frac, color) {
    context.fillStyle = '#232a38';
    context.fillRect(x, y, width, 12);
    context.fillStyle = color;
    context.fillRect(x, y, Math.max(0, Math.round(width * frac)), 12);
  }

  function drawPanel(world) {
    const x = PANEL.x;
    const w = PANEL.width;
    const quest = world.quest();
    const player = world.player;
    let y = MAP.originY;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x - 8, MAP.originY - 4, w + 16, MAP.rows * MAP.cellH + 8);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(x - 8, MAP.originY - 4, w + 16, MAP.rows * MAP.cellH + 8);

    text('QUEST', x, y, 15, PALETTE.bright, 'left');
    y += 20;
    for (const line of wrap(quest.title + ' — ' + quest.clue.replace(/^CLUE: /, ''), 28)) {
      text(line, x, y, 15, PALETTE.text, 'left');
      y += 19;
    }
    y += 8;
    text('CLUE', x, y, 15, PALETTE.bright, 'left');
    y += 20;
    for (const line of wrap(quest.clue, 28)) {
      text(line, x, y, 15, PALETTE.good, 'left');
      y += 19;
    }
    y += 8;
    text('GEAR', x, y, 15, PALETTE.bright, 'left');
    y += 20;
    for (const kind of GEAR_ORDER) {
      const have = player.gear[kind];
      const line = (have ? '[x] ' : '[ ] ') + GEAR[kind].glyph + ' ' + GEAR[kind].name
        + (have ? '' : '  — gates ' + GEAR[kind].hazard);
      for (const piece of wrap(line, 28)) {
        text(piece, x, y, 15, have ? GEAR_COLOR[kind] : PALETTE.muted, 'left');
        y += 19;
      }
    }
    y += 8;
    text('VITALS', x, y, 15, PALETTE.bright, 'left');
    y += 20;
    text('HP ' + player.hp + '/' + PLAYER.hp, x, y, 15, PALETTE.text, 'left');
    bar(x + 74, y + 2, 150, player.hp / PLAYER.hp, player.hp > 6 ? PALETTE.good : PALETTE.danger);
    y += 20;
    text('STAMINA ' + player.stamina + '/' + PLAYER.stamina, x, y, 15, PALETTE.text, 'left');
    bar(x + 74, y + 2, 150, player.stamina / PLAYER.stamina, PALETTE.chasm);
    y += 20;
    text('STONES ' + player.stones + '   TURNS ' + world.state.turns + '   FOES ' + world.state.kills, x, y, 15, PALETTE.text, 'left');
    y += 26;
    text('LOG', x, y, 15, PALETTE.bright, 'left');
    y += 20;
    const log = world.state.log.slice(-4);
    for (const line of log) {
      for (const piece of wrap(line, 28)) {
        text(piece, x, y, 13, PALETTE.muted, 'left');
        y += 17;
      }
    }
    y = MAP.originY + MAP.rows * MAP.cellH - 58;
    text('Move: arrows / WASD / hjkl', x, y, 13, PALETTE.muted, 'left');
    text('. wait   r rest   x look   u torch', x, y + 17, 13, PALETTE.muted, 'left');
    text('Original ASCII game — no external art.', x, y + 38, 12, PALETTE.muted, 'left');
  }

  /** The encounter box: an ordinary foe beside you, and four ways out of it. */
  function drawEncounter(world) {
    const foe = world.adjacentFoe();
    if (!foe || world.state.phase === 'won' || world.state.phase === 'dead') return;
    const boxW = 620;
    const boxH = 148;
    const x = (FIELD.width - boxW) / 2;
    const y = FIELD.height - boxH - 24;
    context.fillStyle = 'rgba(23, 18, 12, 0.96)';
    context.fillRect(x, y, boxW, boxH);
    context.strokeStyle = PALETTE.danger;
    context.lineWidth = 2;
    context.strokeRect(x, y, boxW, boxH);
    context.lineWidth = 1;
    text('ENCOUNTER — a ' + foe.name + ' blocks the trail! (' + foe.hp + ' HP, hits ' + foe.dmg + ')', x + 16, y + 12, 17, PALETTE.danger, 'left');
    text('[1] Fight it — bump to strike', x + 16, y + 42, 16, PALETTE.text, 'left');
    const torchLine = world.player.gear.torch
      ? '[2] Scare it with your torch (u)'
      : '[2] Scare it — you have no torch';
    text(torchLine, x + 16, y + 64, 16, world.player.gear.torch ? PALETTE.text : PALETTE.muted, 'left');
    text('[3] Throw a stone to lure it away (' + world.player.stones + ' left)', x + 16, y + 86, 16, PALETTE.text, 'left');
    text('[4] Step back and let it lose interest', x + 16, y + 108, 16, PALETTE.text, 'left');
  }

  function drawCenterPanel(title, lines, prompt, titleColor) {
    const wrapped = [];
    for (const line of lines) wrapped.push(...wrap(line, 58));
    const lineH = 26;
    const height = 120 + wrapped.length * lineH + 56;
    const width = 680;
    const x = (FIELD.width - width) / 2 - 140;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(18, 22, 29, 0.97)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.lineWidth = 1;
    text(title, x + width / 2, y + 24, 40, titleColor || PALETTE.text, 'center');
    for (let i = 0; i < wrapped.length; i += 1) {
      text(wrapped[i], x + width / 2, y + 96 + i * lineH, 18, PALETTE.muted, 'center');
    }
    text(prompt, x + width / 2, y + height - 44, 20, PALETTE.bright, 'center');
  }

  function draw(world, screen) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawMap(world);
    drawTopBar(world);
    drawPanel(world);
    if (screen === SCREEN_TITLE) {
      const quest = world.quest();
      drawCenterPanel('WHEN THE MOUNTAIN CALLS', [
        quest.title + ' — ' + quest.clue,
        quest.hint,
        'Nine regions. One @. Turn-based: arrows / WASD / hjkl to move,',
        '. to wait, r to rest, x to look, u to use your torch.',
        'Gear gates danger: torch lights the dark, rope spans the chasm,',
        'iron boots grip the scree. The pass changes on the way back.',
        'Original ASCII game — no external art or assets.',
      ], 'Press Space to begin the climb');
      return;
    }
    if (screen === SCREEN_PLAY) {
      drawEncounter(world);
      return;
    }
    if (screen === SCREEN_PAUSED) {
      drawCenterPanel('PAUSED', ['The mountain waits.'], 'Press P to carry on');
      return;
    }
    if (screen === SCREEN_OVER) {
      const won = world.state.phase === 'won';
      const outcomeLines = wrap(world.state.outcome, 52);
      const extra = won
        ? ['The trailhead is behind you. The mountain lets you go.']
        : ['Death ends the run. Press Space to climb again.'];
      drawCenterPanel(won ? 'THE MOUNTAIN IS CROSSED' : 'YOU DIED', [...outcomeLines, '', ...extra],
        won ? 'Press Space to climb again' : 'Press Space to try again',
        won ? PALETTE.good : PALETTE.danger);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
