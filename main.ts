// Entrypoint for SKYBOUND: ARCHIPELAGO RESCUE (make.fun best-flight-game-20261126-0057).
// Runs under Node 22 with standard library only: packages static game/ assets and
// screenshots/ into the grader output directory and emits deterministic dossier.json.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const ROOT_DIR = resolve(fileURLToPath(new URL('.', import.meta.url)));
const OUTPUT_DIR = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyDirectoryRequired(src: string, dest: string, label: string): void {
  if (!existsSync(src) || !statSync(src).isDirectory()) {
    throw new Error(`Missing required ${label} directory at ${src}`);
  }
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true, dereference: false });
}

function copyScreenshots(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  if (!existsSync(src) || !statSync(src).isDirectory()) return;
  const entries = readdirSync(src).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const name of entries) {
    if (name.startsWith('.')) continue;
    const fullPath = join(src, name);
    if (!statSync(fullPath).isFile()) continue;
    cpSync(fullPath, join(dest, name));
  }
}

function packageSubmission(): void {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  copyDirectoryRequired(join(ROOT_DIR, 'game'), join(OUTPUT_DIR, 'game'), 'game/');
  copyScreenshots(join(ROOT_DIR, 'screenshots'), join(OUTPUT_DIR, 'screenshots'));

  const dossierBytes = buildDossier(OUTPUT_DIR, GATE_CAPS);
  writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossierBytes);
}

packageSubmission();
