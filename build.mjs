import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { catalogs } from './src/i18n/messages.ts';
import metadata from './package.json' with { type: 'json' };
import manifest from './manifests/chrome/manifest.json' with { type: 'json' };

const outdir = 'dist/chrome';
const files = {};
const json = value => strToU8(JSON.stringify(value, null, 2) + '\n');
files['manifest.json'] = json({ ...manifest, version: metadata.version });
for (const name of Object.values(manifest.icons)) files[name] = await readFile('manifests/chrome/' + name);

// Keep all UI languages, but generate manifest messages only for Chrome locales.
const nativeLocales = { 'zh-Hans': 'zh_CN', 'zh-Hant': 'zh_TW', 'pt-BR': 'pt_BR', 'pt-PT': 'pt_PT' };
for (const [tag, { description, enable }] of Object.entries(catalogs)) {
  if (tag === 'ur') continue;
  const name = tag === 'ja' ? 'GlossTap – 英文読解アシスタント' :
    tag === 'en' ? 'GlossTap – English Reading Assistant' : 'GlossTap';
  files['_locales/' + (nativeLocales[tag] ?? tag) + '/messages.json'] = json({
    name: { message: name }, description: { message: description }, enable: { message: enable },
  });
}
for (const file of ['options.html', 'options.css']) files[file] = await readFile('src/settings/' + file);
for (const file of ['privacy.html', 'privacy.ja.html', 'support.html', 'support.ja.html', 'guide.css']) {
  files[file] = await readFile('docs/' + file);
}
const { outputFiles } = await build({
  entryPoints: ['src/browser/worker.ts', 'src/browser/content.ts', 'src/browser/options.ts'],
  // Unpacked extensions can load fresh options while Chrome still runs a previous worker.
  define: { GLOSSTAP_BUILD: JSON.stringify(crypto.randomUUID()) },
  outdir, write: false, bundle: true, format: 'iife', charset: 'utf8', target: 'chrome128', legalComments: 'none',
});
for (const file of outputFiles) files[basename(file.path)] = file.contents;
for (const [file, data] of Object.entries(files)) {
  const path = join(outdir, file);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
}
// Never include stale or unrelated files left in a development directory.
if (process.argv.includes('--zip')) {
  const path = 'dist/glosstap-' + metadata.version + '.zip';
  await writeFile(path, zipSync(files));
  console.log(path);
}
