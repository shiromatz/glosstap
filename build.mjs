import { build } from 'esbuild';
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { catalogs } from './src/i18n/messages.ts';

const outdir = 'dist/chrome';
await mkdir(outdir, { recursive: true });
await cp('manifests/chrome', outdir, { recursive: true });
// Chrome's native locale names differ from the BCP 47 tags used by the UI.
const nativeLocales = { 'zh-Hans': 'zh_CN', 'zh-Hant': 'zh_TW', 'pt-BR': 'pt_BR', 'pt-PT': 'pt_PT' };
// Some Chrome builds look up Norwegian Bokmål by "nb" instead of "no".
for (const [tag, { description, enable }] of Object.entries({ ...catalogs, nb: catalogs.no })) {
  const dir = outdir + '/_locales/' + (nativeLocales[tag] ?? tag);
  await mkdir(dir, { recursive: true });
  const metadata = { description: { message: description }, enable: { message: enable } };
  await writeFile(dir + '/messages.json', JSON.stringify(metadata, null, 2) + '\n');
}
for (const file of ['options.html', 'options.css']) {
  await cp('src/settings/' + file, outdir + '/' + file);
}
await build({
  entryPoints: ['src/browser/worker.ts', 'src/browser/content.ts', 'src/browser/options.ts'],
  outdir,
  bundle: true,
  format: 'iife',
  charset: 'utf8',
  target: 'chrome128',
  legalComments: 'none',
});
