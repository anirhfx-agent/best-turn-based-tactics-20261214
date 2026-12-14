// Bannerfall Tactics — entry hand-in.
// Copies game/ and screenshots/ (and dossier.md) into MAKEFUN_OUTPUT_DIR
// (default /output, where the grader mounts it), then writes dossier.json
// with make.fun's kit helper so the scorer's rebuild matches byte-for-byte.
// The repository is mounted read-only in the grader; nothing is written to it.
import { buildDossier } from './vendor/makefun-game.ts';
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

for (const required of ['game/index.html', 'game/style.css', 'game/game.js', 'screenshots', 'dossier.md']) {
  if (!existsSync(join(ROOT, required))) {
    throw new Error('missing required entry file: ' + required);
  }
}

mkdirSync(outputDir, { recursive: true });
cpSync(join(ROOT, 'game'), join(outputDir, 'game'), { recursive: true });
cpSync(join(ROOT, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
cpSync(join(ROOT, 'dossier.md'), join(outputDir, 'dossier.md'));

writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
}));

console.log('bannerfall tactics: hand-in written to ' + outputDir);
