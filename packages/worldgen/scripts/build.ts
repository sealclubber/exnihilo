/**
 * Bundles AFMG's generator (`vendor/afmg/`, untouched) with the headless wrapper (`src/entry.ts`) into one
 * module, `dist/afmg.mjs`. AFMG imports through an `@/` alias without file extensions, which Node does not
 * resolve on its own. Two of its modules (`utils/i18n.ts`, `model/icon-sets.ts`) call Vite's
 * `import.meta.glob` to load translations and icons; neither is wanted here, so it is stubbed. A third
 * (`data/name-bases/index.ts`) loads the name bases, which the generator needs: that call is replaced by the map
 * of loaders Vite would have made, and the build fails if it is not found. AFMG's version
 * is read from its source and put in as `AFMG_VERSION`. AFMG's dialog module (`ui/dialog/dialog.ts`) is replaced by
 * a headless stand-in (`src/headless/dialog.ts`): the generator opens a dialog only to repeat a warning it has
 * already logged, and opening one needs a page.
 *
 * Usage: node packages/worldgen/scripts/build.ts   (or `npm run build -w @worldsim/worldgen`)
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const bundlePath = `${root}dist/afmg.mjs`;

/** AFMG's version, read from its `services/versioning.ts`: importing that module brings AFMG's whole interface. */
export function afmgVersion(): string {
  const found = /export const VERSION = "([^"]+)"/.exec(readFileSync(`${root}vendor/afmg/services/versioning.ts`, 'utf8'));
  if (!found?.[1]) throw new Error('packages/worldgen: no `export const VERSION` in vendor/afmg/services/versioning.ts');
  return found[1];
}

/** The message a build fails with when the name bases cannot be wired in. */
const NO_NAME_BASES = 'packages/worldgen: AFMG no longer loads its name bases with import.meta.glob in data/name-bases/index.ts, so the bundle would have no names; see the name-bases plugin in scripts/build.ts';

export async function buildBundle(): Promise<string> {
  let nameBasesWired = false;
  await build({
    entryPoints: [`${root}src/entry.ts`],
    bundle: true,
    platform: 'node',
    format: 'esm',
    alias: { '@': `${root}vendor/afmg` },
    loader: { '.json': 'json' },
    define: { 'import.meta.glob': 'globStub', AFMG_VERSION: JSON.stringify(afmgVersion()) },
    banner: { js: 'const globStub = () => ({});' },
    plugins: [
      {
        // AFMG loads its name bases with Vite's `import.meta.glob`. The bundle has no Vite, so the call in
        // `data/name-bases/index.ts` is replaced, as the file is read, by the map of loaders Vite would have made.
        // The vendored file itself is not edited.
        name: 'name-bases',
        setup(builder) {
          builder.onLoad({ filter: /[\\/]data[\\/]name-bases[\\/]index\.ts$/ }, (args) => {
            const folder = args.path.replace(/index\.ts$/, '');
            const files = readdirSync(folder).filter((file) => file.endsWith('.ts') && file !== 'index.ts' && !file.endsWith('.test.ts')).sort();
            const loaders = `{ ${files.map((file) => `${JSON.stringify(`./${file}`)}: () => import(${JSON.stringify(`./${file}`)})`).join(', ')} }`;
            const source = readFileSync(args.path, 'utf8');
            const call = /import\.meta\.glob<BaseModule>\(\[[^\]]*\]\)/;
            if (!call.test(source) || files.length === 0) throw new Error(NO_NAME_BASES);
            nameBasesWired = true;
            return { contents: source.replace(call, loaders), loader: 'ts' };
          });
        },
      },
      {
        name: 'headless-dialog',
        setup(builder) {
          builder.onResolve({ filter: /(^@|\/vendor\/afmg)\/ui\/dialog\/dialog$/ }, () => ({ path: `${root}src/headless/dialog.ts` }));
        },
      },
    ],
    outfile: bundlePath,
    logLevel: 'warning',
  });
  // The plugin never ran if the file moved or the generator stopped importing it.
  if (!nameBasesWired) throw new Error(NO_NAME_BASES);
  return bundlePath;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) console.log(`Built ${await buildBundle()}`);
