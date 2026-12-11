// The screenshot scenes behind ?shot=start|play|return|end. Each one plays the real
// rules forward from a fresh world, steered by a simple autopilot (breadth-first paths
// to the next piece of gear, then the quest goal, then the trailhead; it fights a foe
// that stands in its way), so the frame is what a short game really looks like and the
// same seed always gives the same frame.
import { EVENT_DEAD, EVENT_WIN } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const MAX_TURNS = 600;

/** The next uncollected piece of gear, nearest first, or null when all are carried. */
function nextGear(world) {
  const items = world.gearItems();
  let best = null;
  let bestLen = Infinity;
  for (const item of items) {
    if (world.player.gear[item.kind]) continue;
    const path = world.findPath(world.player, item, world.player.gear, true);
    if (path.length > 0 && path.length < bestLen) {
      best = item;
      bestLen = path.length;
    }
  }
  return best;
}

/** Where the autopilot is heading: gear first, then the quest goal, then home. */
function autopilotTarget(world) {
  const gear = nextGear(world);
  if (gear) return gear;
  if (world.state.phase === 'out') {
    const objective = world.objective();
    if (objective) return objective;
    const beast = world.foes().find((f) => f.isBeast);
    if (beast) return beast;
  }
  return world.trailhead();
}

/** One step toward `target` that most shortens the distance, even through a foe
 * (moving onto a foe attacks it) — the fallback when no clear path exists. */
function greedyStep(world, target) {
  const px = world.player.x;
  const py = world.player.y;
  let best = null;
  let bestDist = Math.abs(target.x - px) + Math.abs(target.y - py);
  for (const [dx, dy] of DIRS) {
    const nx = px + dx;
    const ny = py + dy;
    const dist = Math.abs(target.x - nx) + Math.abs(target.y - ny);
    if (dist >= bestDist) continue;
    const foeThere = world.foes().some((f) => f.x === nx && f.y === ny);
    if (world.walkable(nx, ny, world.player.gear) || foeThere) {
      best = { dx, dy };
      bestDist = dist;
    }
  }
  if (!best) return false;
  world.move(best.dx, best.dy);
  return true;
}

/** One autopilot step: rest when winded, fight a foe in the way, else follow the path. */
function autopilotStep(world) {
  if (world.player.stamina <= 10) {
    world.rest();
    return;
  }
  const foe = world.adjacentFoe();
  if (foe) {
    world.fight();
    return;
  }
  const target = autopilotTarget(world);
  const path = world.findPath(world.player, target, world.player.gear, true);
  if (path.length > 0) {
    const step = path[0];
    world.move(step.x - world.player.x, step.y - world.player.y);
    return;
  }
  if (greedyStep(world, target)) return;
  for (const [dx, dy] of DIRS) {
    const nx = world.player.x + dx;
    const ny = world.player.y + dy;
    if (world.walkable(nx, ny, world.player.gear)) {
      world.move(dx, dy);
      return;
    }
  }
  world.wait();
}

/** The nearest foe, by path length. */
function nearestFoe(world) {
  let best = null;
  let bestLen = Infinity;
  for (const foe of world.foes()) {
    const path = world.findPath(world.player, foe, world.player.gear, true);
    if (path.length > 0 && path.length < bestLen) {
      best = foe;
      bestLen = path.length;
    }
  }
  return best;
}

/** One reckless step: hunt the nearest foe and never rest, as a hurried player does.
 * It still picks up gear on the way — without a torch it could never leave the first
 * region to find a foe at all. */
function recklessStep(world) {
  if (world.player.stamina <= 2) {
    world.rest();
    return;
  }
  const foe = world.adjacentFoe();
  if (foe) {
    world.fight();
    return;
  }
  const gear = nextGear(world);
  if (gear) {
    const path = world.findPath(world.player, gear, world.player.gear, true);
    if (path.length > 0) {
      const step = path[0];
      world.move(step.x - world.player.x, step.y - world.player.y);
      return;
    }
  }
  const target = nearestFoe(world);
  if (target) {
    const path = world.findPath(world.player, target, world.player.gear, true);
    if (path.length > 0) {
      const step = path[0];
      world.move(step.x - world.player.x, step.y - world.player.y);
      return;
    }
    if (greedyStep(world, target)) return;
  }
  for (const [dx, dy] of DIRS) {
    const nx = world.player.x + dx;
    const ny = world.player.y + dy;
    if (world.walkable(nx, ny, world.player.gear)) {
      world.move(dx, dy);
      return;
    }
  }
  world.wait();
}

function gearCount(world) {
  const gear = world.player.gear;
  return (gear.torch ? 1 : 0) + (gear.rope ? 1 : 0) + (gear.boots ? 1 : 0);
}

/**
 * Set `world` to the named scene (start, play, return or end; any other name is start)
 * and return the screen to draw over it.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'return' && name !== 'end') {
    return { screen: SCREEN_TITLE };
  }
  if (name === 'play') {
    for (let turn = 0; turn < MAX_TURNS; turn += 1) {
      autopilotStep(world);
      if (world.adjacentFoe() && gearCount(world) >= 1) break;
      if (world.state.phase === 'dead' || world.state.phase === 'won') break;
    }
    return { screen: world.state.phase === 'dead' ? SCREEN_OVER : SCREEN_PLAY };
  }
  if (name === 'return') {
    let returnTurns = 0;
    for (let turn = 0; turn < MAX_TURNS; turn += 1) {
      autopilotStep(world);
      if (world.state.phase === 'return') {
        returnTurns += 1;
        if (returnTurns >= 8) break;
      }
      if (world.state.phase === 'dead' || world.state.phase === 'won') break;
    }
    return { screen: world.state.phase === 'dead' ? SCREEN_OVER : SCREEN_PLAY };
  }
  // end: the reckless run, until death (or the turn cap, which the node check proves
  // is never reached for the staged seed).
  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    recklessStep(world);
    if (world.state.phase === 'dead') break;
    if (world.state.phase === 'won') break;
  }
  return { screen: SCREEN_OVER };
}
