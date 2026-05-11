/**
 * Stack / framework detection.
 *
 * Feature:
 * Reads package.json (when present) and produces a small list of stack
 * labels (React, Next.js, Vue, Express, etc.) that the UI shows in the
 * project header.
 *
 * Notes:
 * - Detection is deliberately conservative — only labels we can prove from
 *   declared dependencies or marker files. Better to miss a label than
 *   mislabel the project.
 */

import * as fs from 'fs';
import * as path from 'path';

interface PackageJson {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const readPackageJson = (root: string): PackageJson | null => {
  try {
    const raw = fs.readFileSync(path.join(root, 'package.json'), 'utf-8');
    return JSON.parse(raw) as PackageJson;
  } catch {
    return null;
  }
};

const allDeps = (pkg: PackageJson): Record<string, string> => ({
  ...(pkg.dependencies || {}),
  ...(pkg.devDependencies || {}),
  ...(pkg.peerDependencies || {}),
});

interface StackRule {
  label: string;
  match: (deps: Record<string, string>) => boolean;
}

const STACK_RULES: StackRule[] = [
  { label: 'Next.js', match: (d) => 'next' in d },
  { label: 'React', match: (d) => 'react' in d },
  { label: 'Vue', match: (d) => 'vue' in d },
  { label: 'Svelte', match: (d) => 'svelte' in d },
  { label: 'Angular', match: (d) => '@angular/core' in d },
  { label: 'Express', match: (d) => 'express' in d },
  { label: 'Fastify', match: (d) => 'fastify' in d },
  { label: 'Hono', match: (d) => 'hono' in d },
  { label: 'NestJS', match: (d) => '@nestjs/core' in d },
  { label: 'tRPC', match: (d) => Object.keys(d).some((k) => k.startsWith('@trpc/')) },
  { label: 'Prisma', match: (d) => '@prisma/client' in d || 'prisma' in d },
  { label: 'Drizzle', match: (d) => 'drizzle-orm' in d },
  { label: 'TypeORM', match: (d) => 'typeorm' in d },
  { label: 'Vite', match: (d) => 'vite' in d },
  { label: 'Vitest', match: (d) => 'vitest' in d },
  { label: 'Jest', match: (d) => 'jest' in d },
  { label: 'Tailwind', match: (d) => 'tailwindcss' in d },
];

export const detectStack = (root: string): string[] => {
  const pkg = readPackageJson(root);
  const labels = new Set<string>();

  if (pkg) {
    const deps = allDeps(pkg);
    for (const rule of STACK_RULES) {
      if (rule.match(deps)) {
        labels.add(rule.label);
      }
    }
    // Language inference from declared deps
    if ('typescript' in deps) {
      labels.add('TypeScript');
    }
  }

  // Marker files
  if (fs.existsSync(path.join(root, 'tsconfig.json'))) {
    labels.add('TypeScript');
  }
  if (fs.existsSync(path.join(root, 'next.config.js')) || fs.existsSync(path.join(root, 'next.config.ts'))) {
    labels.add('Next.js');
  }
  if (fs.existsSync(path.join(root, 'pyproject.toml')) || fs.existsSync(path.join(root, 'requirements.txt'))) {
    labels.add('Python');
  }
  if (fs.existsSync(path.join(root, 'go.mod'))) {
    labels.add('Go');
  }
  if (fs.existsSync(path.join(root, 'Cargo.toml'))) {
    labels.add('Rust');
  }

  return Array.from(labels).sort();
};

export const detectProjectName = (root: string): string => {
  const pkg = readPackageJson(root);
  if (pkg && typeof pkg.name === 'string' && pkg.name.length > 0) {
    return pkg.name;
  }
  return path.basename(path.resolve(root));
};
