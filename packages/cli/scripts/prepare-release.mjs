// Collects what npm should receive in .release: the built CLI and a manifest without the
// workspace's own fields. `pnpm pack` cannot do this: it keeps "private", the scripts and the
// dependency on the unpublished core package. test/packaging.test.ts checks the result.

import * as fs from 'node:fs/promises';
import * as path from 'node:path';

const packageDirectory = path.resolve(import.meta.dirname, '..');
const releaseDirectory = path.join(packageDirectory, '.release');

const WORKSPACE_FIELDS = ['private', 'scripts', 'devDependencies'];
const RELEASE_FILES = ['dist/index.js', 'README.md', 'LICENSE'];

const manifest = JSON.parse(await fs.readFile(path.join(packageDirectory, 'package.json'), 'utf8'));
for (const field of WORKSPACE_FIELDS) {
    delete manifest[field];
}

await fs.rm(releaseDirectory, { recursive: true, force: true });
await fs.mkdir(path.join(releaseDirectory, 'dist'), { recursive: true });
for (const file of RELEASE_FILES) {
    await fs.copyFile(path.join(packageDirectory, file), path.join(releaseDirectory, file));
}
await fs.writeFile(
    path.join(releaseDirectory, 'package.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
);

process.stdout.write(`Prepared npm release package at ${releaseDirectory}\n`);
