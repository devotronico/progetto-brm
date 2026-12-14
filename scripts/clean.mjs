// Riporta il monorepo allo stato di un clone appena fatto, prima di
// `pnpm install`: rimuove dipendenze, artefatti di build e cache.
//
// Vincolo: deve funzionare anche DOPO che node_modules è sparito, quindi usa
// solo API native di Node — nessuna dipendenza esterna.
//
// Uso: node scripts/clean.mjs [--dry-run] [--keep-lock] [--keep-store]
//                             [--deps] [--build]

import { access, readdir, readFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

// Gruppo "deps": tutto ciò che ricrea `pnpm install`.
const DEPS_DIRS = new Set(['node_modules']);
const DEPS_PATHS = ['.husky/_']; // rigenerato dallo script `prepare`

// Gruppo "build": output e cache di vite, turbo e tsc. Le cache di vite e
// vitest stanno dentro node_modules (gruppo "deps"). Gli screenshot in
// `.shots` non sono artefatti: non si toccano mai.
const BUILD_DIRS = new Set(['.turbo', 'dist']);
const isBuildFile = (name) => name.endsWith('.tsbuildinfo');

const LOCK_PATHS = ['pnpm-lock.yaml'];

// Directory mai attraversate: `.git` non si tocca e scendere dentro
// node_modules troverebbe migliaia di `dist`/`.turbo` delle dipendenze.
const NEVER_WALK = new Set(['.git', 'node_modules']);

const HELP = `
Reset del monorepo allo stato pre-\`pnpm install\`.

  node scripts/clean.mjs [opzioni]

Senza opzioni cancella: node_modules, .husky/_, .turbo, dist, *.tsbuildinfo,
pnpm-lock.yaml ed esegue \`pnpm store prune\`.

Opzioni:
  -n, --dry-run   Elenca i percorsi senza cancellare nulla
      --keep-lock Conserva pnpm-lock.yaml
      --keep-store Non esegue \`pnpm store prune\`
      --deps      Solo dipendenze (node_modules, .husky/_)
      --build     Solo artefatti di build (.turbo, dist, *.tsbuildinfo)
  -h, --help      Mostra questo messaggio
`;

const KNOWN_FLAGS = new Set(['-n', '--dry-run', '--keep-lock', '--keep-store', '--deps', '--build', '-h', '--help']);

const args = process.argv.slice(2);
const unknown = args.filter((arg) => !KNOWN_FLAGS.has(arg));
if (unknown.length > 0) {
  console.error(`Opzione non riconosciuta: ${unknown.join(', ')}`);
  console.error(HELP);
  process.exit(1);
}
if (args.includes('-h') || args.includes('--help')) {
  console.log(HELP);
  process.exit(0);
}

const dryRun = args.includes('-n') || args.includes('--dry-run');
const onlyDeps = args.includes('--deps');
const onlyBuild = args.includes('--build');
const restricted = onlyDeps || onlyBuild;

const wantDeps = restricted ? onlyDeps : true;
const wantBuild = restricted ? onlyBuild : true;
// Lockfile e store globale non vengono toccati quando si chiede esplicitamente
// solo uno dei due gruppi.
const wantLock = !restricted && !args.includes('--keep-lock');
const wantStore = !restricted && !args.includes('--keep-store');

const rel = (target) => path.relative(ROOT, target).replaceAll('\\', '/');

async function exists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

// Evita di cancellare l'intero repo se lo script viene spostato o lanciato da
// una copia fuori posto.
async function assertMonorepoRoot() {
  let name;
  try {
    const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
    name = pkg.name;
  } catch {
    name = undefined;
  }
  if (name !== 'progetto-brm' || !(await exists(path.join(ROOT, 'pnpm-workspace.yaml')))) {
    console.error(`Root del monorepo non riconosciuta: ${ROOT}`);
    console.error('Interrotto senza cancellare nulla.');
    process.exit(1);
  }
}

const isTargetDir = (name) => (wantDeps && DEPS_DIRS.has(name)) || (wantBuild && BUILD_DIRS.has(name));

async function collect(dir) {
  const found = [];
  const entries = await readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const full = path.join(dir, entry.name);

    // I symlink non vengono mai seguiti: i workspace @repo/* sono junction
    // verso packages/*, seguirle vorrebbe dire cancellare i sorgenti.
    if (entry.isSymbolicLink()) continue;

    if (entry.isDirectory()) {
      // Target trovato: si aggiunge alla lista e non si scende oltre.
      if (isTargetDir(entry.name)) {
        found.push(full);
        continue;
      }
      if (NEVER_WALK.has(entry.name)) continue;
      found.push(...(await collect(full)));
      continue;
    }

    if (wantBuild && isBuildFile(entry.name)) found.push(full);
  }

  return found;
}

async function remove(target) {
  const full = path.resolve(target);
  if (full === ROOT || !full.startsWith(ROOT + path.sep)) {
    throw new Error('percorso fuori dalla root del monorepo');
  }
  await rm(full, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 200,
  });
}

// Lancia pnpm senza passare da cmd.exe quando possibile: `npm_execpath` punta
// al CLI js della versione pinnata in `packageManager`. Su Windows lo shim
// pnpm.cmd restituisce exit code 1 quando il prune cancella file (vedi sotto),
// mentre invocando direttamente il CLI l'exit code è affidabile.
function runPnpm(args, quiet = false) {
  const cli = process.env.npm_execpath;
  const options = {
    cwd: ROOT,
    stdio: quiet ? 'pipe' : 'inherit',
    encoding: 'utf8',
  };
  if (cli && /\.[cm]?js$/i.test(cli)) {
    return spawnSync(process.execPath, [cli, ...args], options);
  }
  // Fallback (script lanciato con `node scripts/clean.mjs`): stringa unica e
  // non array di argomenti, per non incappare in DEP0190.
  return spawnSync(`pnpm ${args.join(' ')}`, { ...options, shell: true });
}

function pruneStore() {
  if (dryRun) {
    console.log('\n`pnpm store prune` saltato (dry-run).');
    return;
  }
  console.log('\nEseguo `pnpm store prune`…');

  let res = runPnpm(['store', 'prune']);
  if (res.status !== 0) {
    // pnpm su Windows: se il prune ha davvero file da rimuovere e passa dallo
    // shim pnpm.cmd, esce 1 stampando "Impossibile trovare il percorso
    // specificato" — il lavoro però è stato fatto. Un secondo giro (che non
    // trova più nulla da rimuovere) lo conferma.
    res = runPnpm(['store', 'prune'], true);
  }
  const ok = res.status === 0;
  restorePinnedPnpm();
  if (!ok) {
    // Il repo è comunque pulito: si segnala senza far fallire il comando.
    console.warn(
      'Attenzione: `pnpm store prune` non è andato a buon fine, lo store ' +
        'globale potrebbe non essere stato ripulito. Il monorepo è comunque ' +
        'pulito.',
    );
  }
}

// Lo store contiene anche la copia di pnpm pinnata in `packageManager`, che non
// è referenziata da nessun progetto: il prune la cancella mentre è in esecuzione
// e il processo pnpm chiamante muore subito dopo con "Impossibile trovare il
// percorso specificato" ed exit code 1. Riscaricarla subito evita l'errore.
// Qui serve lo shim `pnpm` e non `npm_execpath`, che ora punta a file rimossi.
function restorePinnedPnpm() {
  console.log('Store ripulito. Ripristino la copia di pnpm rimossa dal prune…');
  const res = spawnSync('pnpm --version', {
    shell: true,
    cwd: ROOT,
    stdio: 'pipe',
    encoding: 'utf8',
  });
  if (res.status === 0) {
    console.log(`pnpm ${(res.stdout || '').trim()} pronto.`);
  } else {
    console.warn('Non sono riuscito a ripristinare pnpm: il prossimo comando pnpm lo riscaricherà da solo.');
  }
}

async function main() {
  await assertMonorepoRoot();
  const startedAt = Date.now();

  const targets = await collect(ROOT);
  if (wantDeps) {
    for (const p of DEPS_PATHS) {
      const full = path.join(ROOT, p);
      if (await exists(full)) targets.push(full);
    }
  }
  if (wantLock) {
    for (const p of LOCK_PATHS) {
      const full = path.join(ROOT, p);
      if (await exists(full)) targets.push(full);
    }
  }
  targets.sort();

  if (targets.length === 0) {
    console.log('Niente da cancellare: il monorepo è già pulito.');
  } else {
    console.log(dryRun ? `Verrebbero rimossi ${targets.length} percorsi:` : `Rimuovo ${targets.length} percorsi:`);
    for (const target of targets) console.log(`  ${rel(target)}`);
  }

  const errors = [];
  if (!dryRun) {
    await Promise.all(
      targets.map(async (target) => {
        try {
          await remove(target);
        } catch (err) {
          errors.push({ target, message: err.message });
        }
      }),
    );
  }

  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
  if (dryRun) {
    console.log(`\nDry-run: nessun file cancellato (${elapsed}s).`);
  } else {
    const done = targets.length - errors.length;
    console.log(`\n${done}/${targets.length} percorsi rimossi in ${elapsed}s.`);
  }

  if (errors.length > 0) {
    console.error('\nRimozioni fallite:');
    for (const { target, message } of errors) {
      console.error(`  ${rel(target)} — ${message}`);
    }
    console.error('Chiudi dev server ed editor che tengono aperti quei file, poi riprova.');
    process.exitCode = 1;
  }

  if (wantStore) pruneStore();

  if (!dryRun && !restricted) {
    console.log('\nProssimo passo: `pnpm install`.');
  }
}

await main();
