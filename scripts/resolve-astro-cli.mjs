import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function resolveAstroCli() {
  const root = fileURLToPath(new URL('../node_modules/astro/', import.meta.url));
  const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const bin = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.astro;

  if (typeof bin !== 'string' || !bin) {
    throw new Error('Astro CLI metadata is missing');
  }

  const executable = path.resolve(root, bin);
  const relative = path.relative(root, executable);

  if (
    !relative ||
    relative === '..' ||
    relative.startsWith('..' + path.sep) ||
    path.isAbsolute(relative) ||
    !existsSync(executable)
  ) {
    throw new Error('Invalid Astro CLI entry point');
  }

  return executable;
}
