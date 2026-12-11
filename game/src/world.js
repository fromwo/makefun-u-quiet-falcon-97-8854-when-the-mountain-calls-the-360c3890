// The game's rules and state, with no drawing and no browser in it: a seeded mountain
// pass of nine connected regions, the @ adventurer, gear that gates danger, foes with
// real tactical answers, one quest per seed, and a pass that changes on the way back.
// step() advances one player turn and returns what happened as bit flags, so the caller
// can react without the world knowing about screens or sound.
import { BEAST, FOE, GEAR, MAP, PLAYER, QUESTS } from './config.js';
import { pick, rollInt } from './random.js';

export const EVENT_NONE = 0;
export const EVENT_HIT = 1;
export const EVENT_PICKUP = 2;
export const EVENT_QUEST = 4;
export const EVENT_WIN = 8;
export const EVENT_DEAD = 16;
export const EVENT_CHANGE = 32;

const TILE_WALL = '#';
const TILE_FLOOR = '.';
const TILE_CHASM = '~';
const TILE_SCREE = ',';
const TILE_GLOOM = ' ';
const TILE_ROCKFALL = 'X';

/** Region (0-8) of a map tile; the screen shows region + 1. */
export function regionOf(x, y) {
  return Math.floor(x / 20) + 3 * Math.floor(y / 8);
}

function regionName(region) {
  return 'Region ' + (region + 1);
}

/** Compass words from the trailhead (region 1) to a region, for the true clue. */
function directionTo(region) {
  const dx = (region % 3) - 0;
  const dy = Math.floor(region / 3) - 0;
  const ns = dy > 0 ? 'south' : dy < 0 ? 'north' : '';
  const ew = dx > 0 ? 'east' : dx < 0 ? 'west' : '';
  return [ns, ew].filter(Boolean).join('-') || 'here';
}

const CLUE_HAZARDS = { relic: 'the dark hollow', curse: 'the chasm', beast: 'the scree slope' };

export function createWorld(random) {
  const seed = random.seed ?? 0;
  const tiles = new Array(MAP.cols * MAP.rows).fill(TILE_WALL);
  const rooms = [];
  const corridors = new Map();
  const gearItems = [];
  const foes = [];
  let objective = null;
  let quest = null;
  let trailhead = { x: 0, y: 0 };
  const player = {
    x: 0, y: 0, hp: PLAYER.hp, stamina: PLAYER.stamina, stones: PLAYER.stones,
    gear: { torch: false, rope: false, boots: false },
    facing: { dx: 1, dy: 0 },
  };
  const state = {
    seed, phase: 'out', turns: 0, kills: 0, changed: false,
    log: [], deathCause: '', deathRegion: 0, outcome: '',
  };

  const at = (x, y) => tiles[y * MAP.cols + x];
  const set = (x, y, tile) => { tiles[y * MAP.cols + x] = tile; };
  const inBounds = (x, y) => x >= 0 && y >= 0 && x < MAP.cols && y < MAP.rows;
  const foeAt = (x, y) => foes.find((f) => f.x === x && f.y === y) || null;
  const gearAt = (x, y) => gearItems.find((g) => g.x === x && g.y === y) || null;

  function log(message) {
    state.log.push(message);
    if (state.log.length > 5) state.log.shift();
  }

  /** A tile the player can stand on with this gear (foes count as blocked for paths). */
  function walkable(x, y, gear) {
    if (!inBounds(x, y)) return false;
    const tile = at(x, y);
    if (tile === TILE_WALL || tile === TILE_ROCKFALL) return false;
    if (tile === TILE_GLOOM && !gear.torch) return false;
    if (tile === TILE_CHASM && !gear.rope) return false;
    if (tile === TILE_SCREE && !gear.boots) return false;
    return true;
  }

  /** Breadth-first path from `from` to `to` (steps after `from`); [] when unreachable.
   * With `stopAdjacent`, a tile next to `to` counts as arrival (for hunting a foe). */
  function findPath(from, to, gear, stopAdjacent) {
    if (from.x === to.x && from.y === to.y) return [];
    const key = (x, y) => y * MAP.cols + x;
    const prev = new Map();
    const queue = [from];
    prev.set(key(from.x, from.y), null);
    const finish = (nx, ny) => {
      const path = [];
      let node = { x: nx, y: ny };
      while (node && !(node.x === from.x && node.y === from.y)) {
        path.unshift(node);
        node = prev.get(key(node.x, node.y));
      }
      return path;
    };
    while (queue.length > 0) {
      const cur = queue.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (!walkable(nx, ny, gear) || foeAt(nx, ny)) continue;
        const k = key(nx, ny);
        if (prev.has(k)) continue;
        prev.set(k, cur);
        if (nx === to.x && ny === to.y) return finish(nx, ny);
        if (stopAdjacent && Math.abs(nx - to.x) + Math.abs(ny - to.y) === 1) return finish(nx, ny);
        queue.push({ x: nx, y: ny });
      }
    }
    return [];
  }

  function carveRoom(room) {
    for (let y = room.y; y < room.y + room.h; y += 1) {
      for (let x = room.x; x < room.x + room.w; x += 1) set(x, y, TILE_FLOOR);
    }
  }

  function carveCorridor(a, b, record) {
    const path = [];
    let x = a.cx;
    let y = a.cy;
    const stepX = b.cx > a.cx ? 1 : -1;
    while (x !== b.cx) {
      if (at(x, y) === TILE_WALL) set(x, y, TILE_FLOOR);
      path.push({ x, y });
      x += stepX;
    }
    const stepY = b.cy > a.cy ? 1 : -1;
    while (y !== b.cy) {
      if (at(x, y) === TILE_WALL) set(x, y, TILE_FLOOR);
      path.push({ x, y });
      y += stepY;
    }
    if (record) corridors.set(record, path);
    return path;
  }

  function randomFloorIn(room) {
    for (let tries = 0; tries < 60; tries += 1) {
      const x = room.x + rollInt(random, room.w);
      const y = room.y + rollInt(random, room.h);
      if (at(x, y) === TILE_FLOOR && !foeAt(x, y) && !gearAt(x, y) && !(objective && objective.x === x && objective.y === y)
        && !(room === rooms[0] && x === room.cx && y === room.cy)) {
        return { x, y };
      }
    }
    return { x: room.cx, y: room.cy };
  }

  function placeFoe(region, kind, isBeast) {
    const room = rooms[region];
    const spot = randomFloorIn(room);
    const spec = isBeast ? BEAST : FOE[kind];
    foes.push({
      kind: isBeast ? 'beast' : kind, glyph: spec.glyph, name: spec.name,
      hp: spec.hp, dmg: spec.dmg, sight: spec.sight, speed: spec.speed || 1,
      x: spot.x, y: spot.y, lure: null, calm: false, isBeast: !!isBeast,
    });
  }

  function generate() {
    // Nine rooms on a 3x3 grid of regions.
    for (let region = 0; region < 9; region += 1) {
      const col0 = (region % 3) * 20;
      const row0 = Math.floor(region / 3) * 8;
      const room = {
        x: col0 + 1 + rollInt(random, 3),
        y: row0 + 1 + rollInt(random, 2),
        w: 15 + rollInt(random, 3),
        h: 5 + rollInt(random, 2),
      };
      room.cx = room.x + Math.floor(room.w / 2);
      room.cy = room.y + Math.floor(room.h / 2);
      rooms.push(room);
      carveRoom(room);
    }
    // Corridors join right and down neighbours, so every region connects.
    for (let region = 0; region < 9; region += 1) {
      if (region % 3 < 2) carveCorridor(rooms[region], rooms[region + 1], region + '-' + (region + 1));
      if (region < 6) carveCorridor(rooms[region], rooms[region + 3], region + '-' + (region + 3));
    }
    // The quest: one per seed, its goal in a far region, and a clue that tells the truth.
    const questTypes = ['relic', 'curse', 'beast'];
    const questType = questTypes[seed % 3];
    const objectiveRegion = 5 + rollInt(random, 4);
    quest = {
      type: questType, region: objectiveRegion,
      title: QUESTS[questType].verb,
      clue: 'CLUE: ' + QUESTS[questType].noun + ' waits in ' + regionName(objectiveRegion)
        + ' — go ' + directionTo(objectiveRegion) + ' from the trailhead, past ' + CLUE_HAZARDS[questType] + '.',
      hint: 'Gear lies ahead: a torch near the trailhead, a rope to the east, iron boots below.',
    };
    // Gear, each placed before the danger it opens.
    const torchSpot = randomFloorIn(rooms[0]);
    gearItems.push({ kind: 'torch', ...torchSpot });
    const ropeSpot = randomFloorIn(rooms[2]);
    gearItems.push({ kind: 'rope', ...ropeSpot });
    const bootsSpot = randomFloorIn(rooms[5]);
    gearItems.push({ kind: 'boots', ...bootsSpot });
    // Hazards, each gated by one piece of gear.
    const gloomPath = corridors.get('0-1') || [];
    for (const tile of gloomPath.slice(Math.floor(gloomPath.length / 2) - 1, Math.floor(gloomPath.length / 2) + 1)) {
      set(tile.x, tile.y, TILE_GLOOM);
    }
    const chasmPath = corridors.get('3-4') || [];
    for (const tile of chasmPath.slice(Math.floor(chasmPath.length / 2) - 1, Math.floor(chasmPath.length / 2) + 2)) {
      set(tile.x, tile.y, TILE_CHASM);
    }
    const screeRoom = rooms[6];
    const screeSpot = randomFloorIn(screeRoom);
    for (let dy = 0; dy < 2; dy += 1) {
      for (let dx = 0; dx < 3; dx += 1) {
        const x = screeSpot.x + dx;
        const y = screeSpot.y + dy;
        if (inBounds(x, y) && at(x, y) === TILE_FLOOR) set(x, y, TILE_SCREE);
      }
    }
    // The quest's goal: a relic to lift or a shrine to break. A beast quest has no
    // pickup — the beast itself, placed below, is the goal.
    const goalSpot = randomFloorIn(rooms[objectiveRegion]);
    if (questType !== 'beast') {
      objective = { kind: questType === 'curse' ? 'shrine' : 'relic', glyph: QUESTS[questType].glyph, ...goalSpot };
    }
    trailhead = { x: rooms[0].cx, y: rooms[0].cy };
    player.x = trailhead.x;
    player.y = trailhead.y;
    // Ordinary foes in every region past the first; the beast, if any, in the goal region.
    for (let region = 1; region < 9; region += 1) {
      const count = region === objectiveRegion && questType === 'beast' ? 1 : 2;
      for (let i = 0; i < count; i += 1) placeFoe(region, pick(random, ['wolf', 'bat', 'snake']), false);
    }
    if (questType === 'beast') placeFoe(objectiveRegion, 'beast', true);
    log('You stand at the trailhead. ' + quest.title + '.');
    log(quest.clue);
  }

  /** The pass changes on the way back: rockfall seals old roads, a new crack opens. */
  /** The pass changes on the way back: rockfall seals old roads (never every exit of
   * the region the quest ends in), and a new crack opens diagonally, a shortcut out. */
  function applyReturnChange() {
    state.changed = true;
    const region = quest.region;
    const neighbours = [];
    if (region >= 3) neighbours.push([Math.min(region, region - 3), Math.max(region, region - 3)]);
    if (region < 6) neighbours.push([Math.min(region, region + 3), Math.max(region, region + 3)]);
    if (region % 3 > 0) neighbours.push([Math.min(region, region - 1), Math.max(region, region - 1)]);
    if (region % 3 < 2) neighbours.push([Math.min(region, region + 1), Math.max(region, region + 1)]);
    const keys = neighbours.map(([a, b]) => a + '-' + b).filter((key) => corridors.has(key));
    // Seal old roads, but always leave one way out of the quest's region.
    const sealCount = keys.length <= 2 ? 1 : 2;
    for (const key of keys.slice(0, sealCount)) {
      const path = corridors.get(key);
      const mid = path[Math.floor(path.length / 2)];
      if (mid && at(mid.x, mid.y) === TILE_FLOOR) set(mid.x, mid.y, TILE_ROCKFALL);
    }
    // A new shortcut cracks open diagonally from the quest's region toward the trailhead.
    const diagonals = [];
    if (region >= 3 && region % 3 > 0) diagonals.push(region - 4);
    if (region >= 3 && region % 3 < 2) diagonals.push(region - 2);
    if (region < 6 && region % 3 > 0) diagonals.push(region + 2);
    if (region < 6 && region % 3 < 2) diagonals.push(region + 4);
    if (diagonals.length > 0) carveCorridor(rooms[region], rooms[diagonals[0]], null);
    // The foes have moved on too.
    for (const foe of foes) {
      const spot = randomFloorIn(rooms[rollInt(random, 9)]);
      foe.x = spot.x;
      foe.y = spot.y;
      foe.lure = null;
    }
    log('THE PASS HAS CHANGED — rockfall seals the old road; a new crack opens.');
    return EVENT_CHANGE;
  }

  function completeQuest() {
    state.phase = 'return';
    log(QUESTS[quest.type].done);
    log('Now get back to the trailhead in Region 1.');
    return EVENT_QUEST | applyReturnChange();
  }

  function die(cause) {
    state.phase = 'dead';
    state.deathCause = cause;
    state.deathRegion = regionOf(player.x, player.y) + 1;
    state.outcome = 'You died in Region ' + state.deathRegion + ' — ' + cause
      + '. The mountain keeps its secret. Turns: ' + state.turns + ', foes beaten: ' + state.kills + '.';
    log('You fall. The mountain keeps its secret.');
    return EVENT_DEAD;
  }

  function win() {
    state.phase = 'won';
    state.outcome = 'You made it back to the trailhead — ' + quest.title.toLowerCase()
      + ', and lived to tell it. Turns: ' + state.turns + ', foes beaten: ' + state.kills
      + ', HP left: ' + player.hp + '.';
    log('You made it back. The mountain lets you go.');
    return EVENT_WIN;
  }

  function attackFoe(foe) {
    foe.hp -= PLAYER.attack;
    let events = EVENT_NONE;
    if (foe.hp <= 0) {
      foes.splice(foes.indexOf(foe), 1);
      state.kills += 1;
      log('You strike down the ' + foe.name + '.');
      if (foe.isBeast) events |= completeQuest();
      return events;
    }
    if (foe.isBeast && foe.hp <= BEAST.fleeAt) {
      foes.splice(foes.indexOf(foe), 1);
      log('The beast howls and flees down the far slope!');
      events |= completeQuest();
      return events;
    }
    log('You hit the ' + foe.name + ' (' + foe.hp + ' HP left).');
    player.hp -= foe.dmg;
    log('The ' + foe.name + ' hits you back for ' + foe.dmg + '.');
    if (player.hp <= 0) {
      player.hp = 0;
      events |= die('slain by a ' + foe.name);
    } else {
      events |= EVENT_HIT;
    }
    return events;
  }

  /** The foe next to the player, if any. */
  function adjacentFoe() {
    for (const foe of foes) {
      if (Math.abs(foe.x - player.x) + Math.abs(foe.y - player.y) === 1) return foe;
    }
    return null;
  }

  function foeStep(foe, nx, ny) {
    if (!inBounds(nx, ny) || !walkable(nx, ny, { torch: true, rope: true, boots: true })) return false;
    if (foeAt(nx, ny)) return false;
    if (nx === player.x && ny === player.y) {
      player.hp -= foe.dmg;
      log('The ' + foe.name + ' lunges and hits you for ' + foe.dmg + '.');
      return true;
    }
    foe.x = nx;
    foe.y = ny;
    return true;
  }

  function moveFoes() {
    let events = EVENT_NONE;
    for (const foe of [...foes]) {
      if (foe.calm) {
        foe.calm = false;
        continue;
      }
      const steps = foe.speed;
      for (let step = 0; step < steps; step += 1) {
        let target = null;
        if (foe.lure && foe.lure.turns > 0) {
          target = foe.lure;
        } else {
          const dist = Math.abs(foe.x - player.x) + Math.abs(foe.y - player.y);
          if (dist <= foe.sight) target = player;
        }
        if (target) {
          const dx = target.x - foe.x;
          const dy = target.y - foe.y;
          let moved = false;
          if (Math.abs(dx) >= Math.abs(dy) && dx !== 0) moved = foeStep(foe, foe.x + Math.sign(dx), foe.y);
          if (!moved && dy !== 0) moved = foeStep(foe, foe.x, foe.y + Math.sign(dy));
          if (!moved && dx !== 0) moved = foeStep(foe, foe.x + Math.sign(dx), foe.y);
          if (foe.lure) foe.lure.turns -= 1;
        } else if (random() < 0.3) {
          const [dx, dy] = pick(random, [[1, 0], [-1, 0], [0, 1], [0, -1]]);
          foeStep(foe, foe.x + dx, foe.y + dy);
        }
        if (player.hp <= 0) {
          player.hp = 0;
          events |= die('slain by a ' + foe.name);
          return events;
        }
      }
    }
    return events;
  }

  function afterTurn() {
    if (state.phase === 'won' || state.phase === 'dead') return EVENT_NONE;
    let events = EVENT_NONE;
    state.turns += 1;
    events |= moveFoes();
    return events;
  }

  function pickupCheck() {
    let events = EVENT_NONE;
    const gear = gearAt(player.x, player.y);
    if (gear) {
      player.gear[gear.kind] = true;
      gearItems.splice(gearItems.indexOf(gear), 1);
      log('Picked up: ' + GEAR[gear.kind].name + ' — it ' + GEAR[gear.kind].verb + '.');
      events |= EVENT_PICKUP;
    }
    if (objective && player.x === objective.x && player.y === objective.y && state.phase === 'out') {
      objective = null;
      events |= completeQuest();
    }
    return events;
  }

  /** One player turn: move one step, or bump a foe to attack it. */
  function move(dx, dy) {
    if (state.phase === 'won' || state.phase === 'dead') return EVENT_NONE;
    player.facing = { dx, dy };
    const nx = player.x + dx;
    const ny = player.y + dy;
    const foe = foeAt(nx, ny);
    if (foe) {
      let events = attackFoe(foe);
      events |= afterTurn();
      return events;
    }
    if (!inBounds(nx, ny)) return EVENT_NONE;
    const tile = at(nx, ny);
    if (tile === TILE_WALL) return EVENT_NONE;
    if (tile === TILE_ROCKFALL) {
      log('Rockfall blocks the way — the pass has changed.');
      return EVENT_NONE;
    }
    if (tile === TILE_GLOOM && !player.gear.torch) {
      log('Darkness swallows the way. You need a torch.');
      return EVENT_NONE;
    }
    if (tile === TILE_CHASM && !player.gear.rope) {
      log('A chasm yawns across the path. You need a rope.');
      return EVENT_NONE;
    }
    if (tile === TILE_SCREE && !player.gear.boots) {
      log('Loose scree slides underfoot. Iron boots would grip it.');
      return EVENT_NONE;
    }
    if (player.stamina <= 0) {
      log('Exhausted. Press . to catch your breath.');
      return EVENT_NONE;
    }
    player.x = nx;
    player.y = ny;
    player.stamina = Math.max(0, player.stamina - 1);
    let events = pickupCheck();
    if (state.phase === 'return' && player.x === trailhead.x && player.y === trailhead.y) {
      events |= win();
      return events;
    }
    events |= afterTurn();
    return events;
  }

  /** Wait a turn: foes move, stamina returns. */
  function wait() {
    if (state.phase === 'won' || state.phase === 'dead') return EVENT_NONE;
    player.stamina = Math.min(PLAYER.stamina, player.stamina + 3);
    log('You wait, listening to the mountain.');
    return afterTurn();
  }

  /** Rest a turn: more stamina, a little health, and the foes keep moving. */
  function rest() {
    if (state.phase === 'won' || state.phase === 'dead') return EVENT_NONE;
    player.stamina = Math.min(PLAYER.stamina, player.stamina + 10);
    player.hp = Math.min(PLAYER.hp, player.hp + 1);
    log('You rest a while and catch your breath.');
    return afterTurn();
  }

  /** Frighten the foe beside you with your torch — wolves and bats, never the beast. */
  function useTorch() {
    const foe = adjacentFoe();
    if (!foe) {
      log('Nothing here to scare.');
      return EVENT_NONE;
    }
    if (!player.gear.torch) {
      log('You have no torch.');
      return EVENT_NONE;
    }
    if (foe.isBeast) {
      log('The beast is not afraid of fire.');
      return EVENT_NONE;
    }
    const spot = randomFloorIn(rooms[rollInt(random, 9)]);
    foe.x = spot.x;
    foe.y = spot.y;
    log('You thrust the torch forward — the ' + foe.name + ' flees into the dark!');
    return afterTurn();
  }

  /** Throw a stone past the foe beside you: it chases the noise, away from you. */
  function throwStone() {
    const foe = adjacentFoe();
    if (!foe) {
      log('No foe close enough to lure.');
      return EVENT_NONE;
    }
    if (player.stones <= 0) {
      log('You are out of stones.');
      return EVENT_NONE;
    }
    player.stones -= 1;
    const away = {
      x: Math.max(1, Math.min(MAP.cols - 2, foe.x + (foe.x - player.x) * 3)),
      y: Math.max(1, Math.min(MAP.rows - 2, foe.y + (foe.y - player.y) * 3)),
    };
    foe.lure = { ...away, turns: 3 };
    log('You toss a stone — the ' + foe.name + ' pads off after the noise.');
    return afterTurn();
  }

  /** Step back from the foe beside you; it loses interest for a turn. */
  function retreat() {
    const foe = adjacentFoe();
    if (!foe) {
      log('Nothing to retreat from.');
      return EVENT_NONE;
    }
    const dx = player.x - foe.x;
    const dy = player.y - foe.y;
    const nx = player.x + (dx !== 0 ? Math.sign(dx) : 0);
    const ny = player.y + (dy !== 0 ? Math.sign(dy) : 0);
    if (walkable(nx, ny, player.gear) && !foeAt(nx, ny)) {
      player.x = nx;
      player.y = ny;
      player.stamina = Math.max(0, player.stamina - 1);
    }
    foe.calm = true;
    log('You step back. The ' + foe.name + ' loses interest.');
    return afterTurn();
  }

  /** Fight the foe beside you (the same as bumping into it). */
  function fight() {
    const foe = adjacentFoe();
    if (!foe) {
      log('No foe in reach.');
      return EVENT_NONE;
    }
    let events = attackFoe(foe);
    events |= afterTurn();
    return events;
  }

  /** Describe the tile in the direction the player last faced. */
  function examine() {
    const x = player.x + player.facing.dx;
    const y = player.y + player.facing.dy;
    if (!inBounds(x, y)) {
      log('Beyond the pass, only sky.');
      return;
    }
    const foe = foeAt(x, y);
    if (foe) {
      log('A ' + foe.name + (foe.isBeast ? ' — the mountain beast' : '') + ': ' + foe.hp + ' HP, hits for ' + foe.dmg + '.');
      return;
    }
    const gear = gearAt(x, y);
    if (gear) {
      log(GEAR[gear.kind].name + ' lies here — it ' + GEAR[gear.kind].verb + '.');
      return;
    }
    if (objective && objective.x === x && objective.y === y) {
      log(quest.type === 'curse' ? 'The old shrine, cold as a held breath.' : 'The Sun Relic, warm as a coal.');
      return;
    }
    const descriptions = {
      [TILE_WALL]: 'Cold mountain rock.',
      [TILE_FLOOR]: 'Worn trail stone.',
      [TILE_CHASM]: 'A chasm — a rope would span it.',
      [TILE_SCREE]: 'Loose scree — iron boots would grip it.',
      [TILE_GLOOM]: 'A dark hollow — a torch would light it.',
      [TILE_ROCKFALL]: 'Fresh rockfall — the pass shifted here.',
    };
    log(descriptions[at(x, y)] || 'Stone and wind.');
  }

  function reset() {
    tiles.fill(TILE_WALL);
    rooms.length = 0;
    corridors.clear();
    gearItems.length = 0;
    foes.length = 0;
    objective = null;
    player.hp = PLAYER.hp;
    player.stamina = PLAYER.stamina;
    player.stones = PLAYER.stones;
    player.gear = { torch: false, rope: false, boots: false };
    player.facing = { dx: 1, dy: 0 };
    state.phase = 'out';
    state.turns = 0;
    state.kills = 0;
    state.changed = false;
    state.log = [];
    state.deathCause = '';
    state.deathRegion = 0;
    state.outcome = '';
    generate();
  }

  generate();

  return {
    state, player, quest: () => quest, trailhead: () => trailhead,
    tiles: () => tiles, rooms: () => rooms, foes: () => foes,
    gearItems: () => gearItems, objective: () => objective,
    at, walkable, findPath, adjacentFoe, regionOf,
    move, wait, rest, useTorch, throwStone, retreat, fight, examine, reset, log,
  };
}
