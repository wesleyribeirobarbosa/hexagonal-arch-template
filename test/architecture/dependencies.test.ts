import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The hexagon's one rule, checked on every test run: dependencies point inward.
 * domain      -> nothing outside domain
 * application -> domain and application only
 * Nothing in the core imports a framework, a driver or an adapter.
 */

const root = join(import.meta.dirname, '../../src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') ? [path] : [];
  });
}

function imports(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(/(?:import|export)[^'"]*from\s+['"]([^'"]+)['"]/g)].map((m) => m[1] as string);
}

function layerOf(file: string, specifier: string): string {
  if (!specifier.startsWith('.')) return `package:${specifier}`;
  const target = relative(root, join(file, '..', specifier));
  return target.split(/[\\/]/)[0] ?? '';
}

const allowed: Record<string, readonly string[]> = {
  domain: ['domain'],
  application: ['domain', 'application'],
};

describe('architecture', () => {
  for (const [layer, may] of Object.entries(allowed)) {
    it(`${layer} depends only on ${may.join(' and ')}`, () => {
      const violations = files(join(root, layer)).flatMap((file) =>
        imports(file)
          .filter((spec) => !may.includes(layerOf(file, spec)))
          .map((spec) => `${relative(root, file)} -> ${spec}`),
      );
      expect(violations).toEqual([]);
    });
  }
});
