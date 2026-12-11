// Boot and the one loop: a turn-based roguelike, so a held direction key moves once,
// then repeats slowly while it is held; one-shot keys act once. The game moves between
// four screens: title, play, paused and game over.
//
// ?seed=N fixes the pass. ?shot=start|play|return|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { createRandom } from './random.js';
import { createWorld, EVENT_DEAD, EVENT_WIN } from './world.js';
import {
  ACTION_CONFIRM, ACTION_EXAMINE, ACTION_FIGHT, ACTION_LURE, ACTION_PAUSE,
  ACTION_REST, ACTION_RETREAT, ACTION_SCARE, ACTION_USE, ACTION_WAIT, createInput,
} from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** Milliseconds between repeated steps while a direction key is held. */
const REPEAT_MS = 220;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
random.seed = seed;
const world = createWorld(random);
const renderer = createRenderer(canvas);

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput();
  let screen = SCREEN_TITLE;
  let lastDir = null;
  let lastMoveAt = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    screen = SCREEN_PLAY;
    lastDir = null;
    announce('Playing. ' + world.quest().title + '. ' + world.quest().clue);
  }

  function endGame() {
    screen = SCREEN_OVER;
    announce(world.state.outcome);
  }

  function act(events) {
    if (events & EVENT_WIN || events & EVENT_DEAD) endGame();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
      return;
    }
    if (screen !== SCREEN_PLAY) {
      if (actions & ACTION_PAUSE && screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
      return;
    }
    if (actions & ACTION_PAUSE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
      return;
    }
    if (actions & ACTION_WAIT) act(world.wait());
    else if (actions & ACTION_REST) act(world.rest());
    else if (actions & ACTION_EXAMINE) world.examine();
    else if (actions & ACTION_USE) act(world.useTorch());
    else if (actions & ACTION_FIGHT) act(world.fight());
    else if (actions & ACTION_SCARE) act(world.useTorch());
    else if (actions & ACTION_LURE) act(world.throwStone());
    else if (actions & ACTION_RETREAT) act(world.retreat());
  }

  function stepDirection(now) {
    if (screen !== SCREEN_PLAY) return;
    const dir = input.direction();
    if (dir === null) {
      lastDir = null;
      return;
    }
    const changed = lastDir === null || lastDir.dx !== dir.dx || lastDir.dy !== dir.dy;
    if (changed || now - lastMoveAt >= REPEAT_MS) {
      act(world.move(dir.dx, dir.dy));
      lastDir = dir;
      lastMoveAt = now;
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    handleActions();
    stepDirection(now);
    renderer.draw(world, screen);
  }

  // Leaving the tab pauses a running game rather than letting foes move unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  canvas.addEventListener('pointerdown', () => {
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
  });

  announce('When the Mountain Calls. Press Space or click to begin the climb.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
