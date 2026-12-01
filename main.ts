// main.ts — the EMBERWOOD hand-in program (make.fun best-survival-game-20261130-2200).
//
// Copies game/ and screenshots/ from this repository into the output
// directory and writes dossier.json there with the vendored dossier library
// (vendor/makefun-game.ts), so the hand-in is exactly what the scorer
// rebuilds from the same files. Node 22, standard library only.
//
// Local run (from the repository root):
//   MAKEFUN_OUTPUT_DIR=out node main.ts
//
// On a dossier refusal it prints every filesystem reason it can find, then
// the library's error message, and exits with code 1.

import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const TEXT_MAX_BYTES = 163840;
const SCREENSHOTS_MAX = 4;
const SCREENSHOT_MAX_BYTES = 262144;
const GAME_MAX_FILES = 993;
const GAME_MAX_BYTES = 50331648;
const GAME_PATH_MAX_BYTES = 1000;

const CAPS: DossierCaps = {
  text_max_bytes: TEXT_MAX_BYTES,
  screenshots: { max: SCREENSHOTS_MAX, max_bytes: SCREENSHOT_MAX_BYTES },
  game_max_files: GAME_MAX_FILES,
  game_max_bytes: GAME_MAX_BYTES,
  game_path_max_bytes: GAME_PATH_MAX_BYTES,
};

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

/** Whether `bytes` open with `magic`. */
function startsWith(bytes: Uint8Array, magic: readonly number[]): boolean {
  return bytes.length >= magic.length && magic.every((b, i) => bytes[i] === b);
}

/** The first 8 bytes of the file at `path`, or null when it cannot be read. */
function firstBytes(path: string): Uint8Array | null {
  let fd = -1;
  try {
    fd = openSync(path, 'r');
    const head = new Uint8Array(8);
    readSync(fd, head, 0, 8, 0);
    return head;
  } catch {
    return null;
  } finally {
    if (fd >= 0) closeSync(fd);
  }
}

/**
 * Every refusal reason the filesystem shows for `dir` as an entry: a missing
 * game directory, a missing or oversize index.html, a missing, empty or
 * oversize screenshots directory, bad screenshot names, screenshots that are
 * neither PNG nor JPEG, too many files or bytes under game/, overlong paths,
 * and links or special files. Reads only directory listings and each
 * screenshot's first 8 bytes.
 */
function diagnose(dir: string): string[] {
  const reasons: string[] = [];
  const gameDir = join(dir, 'game');
  let gameStat = null;
  try {
    gameStat = lstatSync(gameDir);
  } catch {
    gameStat = null;
  }
  if (gameStat === null) {
    reasons.push('game/: no such directory');
  } else if (!gameStat.isDirectory()) {
    reasons.push('game/: not a directory');
  } else {
    let count = 0;
    let totalBytes = 0;
    const stack: string[] = [''];
    while (stack.length > 0) {
      const rel = stack.pop() as string;
      let entries;
      try {
        entries = readdirSync(rel === '' ? gameDir : join(gameDir, rel), { withFileTypes: true });
      } catch (err) {
        reasons.push(`game/${rel === '' ? '' : `${rel}/`}: cannot be read (${(err as Error).message})`);
        continue;
      }
      for (const entry of entries) {
        const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
        if (Buffer.byteLength(path, 'utf8') > GAME_PATH_MAX_BYTES) {
          reasons.push(`game/${path}: a path of ${Buffer.byteLength(path, 'utf8')} bytes, over the ${GAME_PATH_MAX_BYTES} allowed`);
        }
        let st;
        try {
          st = lstatSync(join(gameDir, path));
        } catch {
          reasons.push(`game/${path}: cannot be read`);
          continue;
        }
        count++;
        if (st.isDirectory()) stack.push(path);
        else if (st.isFile()) totalBytes += st.size;
        else reasons.push(`game/${path}: a symbolic link or special file`);
      }
    }
    if (count > GAME_MAX_FILES) {
      reasons.push(`game/: holds ${count} files and directories, over the ${GAME_MAX_FILES} allowed`);
    }
    if (totalBytes > GAME_MAX_BYTES) {
      reasons.push(`game/: its files come to ${totalBytes} bytes, over the ${GAME_MAX_BYTES} allowed`);
    }
    const indexPath = join(gameDir, 'index.html');
    let indexStat = null;
    try {
      indexStat = lstatSync(indexPath);
    } catch {
      indexStat = null;
    }
    if (indexStat === null) reasons.push('game/index.html: no such file');
    else if (!indexStat.isFile()) reasons.push('game/index.html: not a plain file');
    else if (indexStat.size > INDEX_HTML_MAX_BYTES) {
      reasons.push(`game/index.html: ${indexStat.size} bytes, over the ${INDEX_HTML_MAX_BYTES} allowed`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  let shotsStat = null;
  try {
    shotsStat = lstatSync(shotsDir);
  } catch {
    shotsStat = null;
  }
  if (shotsStat === null) {
    reasons.push('screenshots/: no such directory');
  } else if (!shotsStat.isDirectory()) {
    reasons.push('screenshots/: not a directory');
  } else {
    let names: string[] = [];
    try {
      names = readdirSync(shotsDir, { withFileTypes: true })
        .filter((e) => e.isFile() && !e.name.startsWith('.'))
        .map((e) => e.name)
        .sort();
    } catch (err) {
      reasons.push(`screenshots/: cannot be read (${(err as Error).message})`);
    }
    if (names.length === 0) reasons.push('screenshots/: holds no image');
    if (names.length > SCREENSHOTS_MAX) {
      reasons.push(`screenshots/: holds ${names.length} files, over the ${SCREENSHOTS_MAX} allowed`);
    }
    for (const name of names) {
      if (!IMAGE_NAME.test(name)) {
        reasons.push(`screenshots/${name}: a bad screenshot name (letters, digits and . _ -, 1 to 128 characters, not starting with . or -)`);
      }
      const filePath = join(shotsDir, name);
      let size = 0;
      try {
        size = lstatSync(filePath).size;
      } catch {
        continue;
      }
      if (size > SCREENSHOT_MAX_BYTES) {
        reasons.push(`screenshots/${name}: ${size} bytes, over the ${SCREENSHOT_MAX_BYTES} allowed`);
      }
      const head = firstBytes(filePath);
      if (head === null) {
        reasons.push(`screenshots/${name}: cannot be read`);
      } else if (!startsWith(head, PNG_MAGIC) && !startsWith(head, JPEG_MAGIC)) {
        reasons.push(`screenshots/${name}: neither a PNG nor a JPEG`);
      }
    }
  }
  return reasons;
}

function main(): void {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const gameSrc = join(repoRoot, 'game');
  const shotsSrc = join(repoRoot, 'screenshots');
  if (existsSync(gameSrc)) cpSync(gameSrc, join(outDir, 'game'), { recursive: true });
  if (existsSync(shotsSrc)) cpSync(shotsSrc, join(outDir, 'screenshots'), { recursive: true });

  let dossier: Uint8Array;
  try {
    dossier = buildDossier(outDir, CAPS);
  } catch (err) {
    if (err instanceof DossierError) {
      for (const reason of diagnose(repoRoot)) console.error(`refused: ${reason}`);
      console.error(`DossierError: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }

  const dossierPath = join(outDir, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  console.log(`Wrote ${dossierPath} (${dossier.length} bytes).`);
}

main();
