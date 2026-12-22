// Hands BotArena in: copies game/ and screenshots/ to the output folder and writes dossier.json beside them.
// To try it here: MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

/** The limits the grader builds its own copy of the dossier with. */
const LIMITS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const repository = fileURLToPath(new URL('.', import.meta.url));
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(output, { recursive: true });
for (const folder of ['game', 'screenshots']) {
  rmSync(join(output, folder), { recursive: true, force: true });
  cpSync(join(repository, folder), join(output, folder), { recursive: true });
}
const dossier = buildDossier(output, LIMITS);
writeFileSync(join(output, 'dossier.json'), dossier);
console.log(`BotArena: ${readdirSync(join(output, 'game')).length} files, ${readdirSync(join(output, 'screenshots')).length} screenshots, a dossier of ${dossier.length} bytes.`);
