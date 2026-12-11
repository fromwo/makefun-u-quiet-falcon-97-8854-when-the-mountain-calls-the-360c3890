// Entry point for the "When the Mountain Calls" submission.
//
// It assembles a self-contained output folder: a copy of the playable game,
// a copy of the screenshots, and a dossier.json describing both. The dossier
// is produced by the shared vendor helper, so the scorer can rebuild the
// exact same bytes from the same game/ and screenshots/.
//
// Run with:  node main.ts
// The destination defaults to /output; set MAKEFUN_OUTPUT_DIR to aim
// somewhere else (handy for a local dry run).

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

// The entrypoint's own directory: the grader runs `node /bot/main.ts` from
// the top-level folder /, never from the repository, so the game/ and
// screenshots/ trees must be found beside this file, not beside the
// working directory.
const here = dirname(fileURLToPath(import.meta.url));

// Where the finished bundle goes.
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps the bounty gate hands the dossier builder. They mirror gate.json:
// how much source text the dossier may carry, how many screenshots and how
// large each may be, and how big the game tree itself may grow.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function mirror(sourceDir: string, targetDir: string): void {
  // cpSync with recursive copies a whole directory tree, files included.
  cpSync(sourceDir, targetDir, { recursive: true });
}

function main(): void {
  mkdirSync(outputDir, { recursive: true });

  // The game itself, as-is, under output/game/.
  mirror(join(here, 'game'), join(outputDir, 'game'));

  // Screenshots are optional on disk but present for this entry; only copy
  // them when the folder actually exists so a bare checkout still works.
  if (existsSync(join(here, 'screenshots'))) {
    mirror(join(here, 'screenshots'), join(outputDir, 'screenshots'));
  }

  // The dossier is derived from the copied tree, so it describes exactly
  // what the output folder holds.
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
}

try {
  main();
} catch (err) {
  if (err instanceof DossierError) {
    // A rejected entry: say why, then leave with a failing status.
    console.error(`dossier rejected: ${err.message}`);
    process.exit(1);
  }
  throw err;
}
