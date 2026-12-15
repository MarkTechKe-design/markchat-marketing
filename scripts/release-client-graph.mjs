// Opt-in release evidence only. No source maps or graph files in deployed assets.
import { appendFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
export function releaseClientGraph(destination) {
  if (!isAbsolute(destination)) throw Error('Absolute release evidence path required');
  return {
    name: 'markchat-release-client-graph',
    apply: 'build',
    generateBundle(_options, bundle) {
      const environment = this.environment?.name || 'unknown';
      const chunks = Object.values(bundle).filter(item => item.type === 'chunk').map(chunk => ({
        file: chunk.fileName,
        modules: Object.keys(chunk.modules).sort(),
      }));
      appendFileSync(destination, JSON.stringify({environment, chunks}) + '\n', {mode: 0o600});
    },
  };
}
