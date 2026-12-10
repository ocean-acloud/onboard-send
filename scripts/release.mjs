import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BlobWriter, Uint8ArrayReader, ZipWriter, configure } from '@zip.js/zip.js';

configure({ useWebWorkers: false });

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const outDir = join(root, 'release');
const flowSource = join(root, 'power-automate', 'OnboardSend-flow.zip');

console.log(`Building v${version}...`);
execSync('npm run build', { cwd: root, stdio: 'inherit' });

function listFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

const distDir = join(root, 'dist');
const zipWriter = new ZipWriter(new BlobWriter('application/zip'));
for (const file of listFiles(distDir)) {
  const name = relative(distDir, file).split('\\').join('/');
  await zipWriter.add(name, new Uint8ArrayReader(new Uint8Array(readFileSync(file))));
}
const blob = await zipWriter.close();

mkdirSync(outDir, { recursive: true });
const extZip = join(outDir, `onboard-send-extension-v${version}.zip`);
writeFileSync(extZip, new Uint8Array(await blob.arrayBuffer()));
console.log(`Created ${relative(root, extZip)}`);

if (existsSync(flowSource)) {
  const flowZip = join(outDir, `onboard-send-flow-v${version}.zip`);
  copyFileSync(flowSource, flowZip);
  console.log(`Created ${relative(root, flowZip)}`);
} else {
  console.warn(
    'Flow package not found. Export your flow (Legacy .zip) and save it as power-automate/OnboardSend-flow.zip, then run again.'
  );
}
