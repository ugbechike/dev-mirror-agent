import * as crypto from 'crypto';
import * as path from 'path';
import type { ScannedFile } from '../project-scanner/scan-files.js';
import type { Duplicate } from './schema.js';

interface CandidateFile {
  file: ScannedFile;
  moduleId: string;
  normalized: string;
  normalizedLines: string[];
  exportNames: string[];
}

const GENERIC_STEMS = new Set(['index', 'types', 'constants', 'config', 'utils', 'helpers']);
const MIN_SIGNIFICANT_LINES = 5;
const MIN_NORMALIZED_CHARS = 120;
const NEAR_CLONE_THRESHOLD = 0.9;

const stripComments = (source: string): string =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');

const normalizeLine = (line: string): string =>
  line
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[;]+$/g, '')
    .replace(/\bexport\s+default\s+/g, '')
    .replace(/\bexport\s+/g, '');

const isImportLine = (line: string): boolean =>
  /^import\s/.test(line) || /^export\s+\{[^}]*\}\s+from\s+/.test(line) || /^export\s+\*\s+from\s+/.test(line);

const isBarrelFile = (lines: string[]): boolean =>
  lines.length > 0 && lines.every((line) => /^export\s+(\*|\{)/.test(line));

const isTypeOnlyLine = (line: string): boolean =>
  /^export\s+type\s/.test(line)
  || /^type\s+[A-Za-z_$]/.test(line)
  || /^export\s+interface\s/.test(line)
  || /^interface\s+[A-Za-z_$]/.test(line)
  || /^import\s+type\s/.test(line);

const shouldIgnoreFile = (file: ScannedFile): boolean => {
  const rel = file.relPath.toLowerCase();
  if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(rel)) {
    return true;
  }
  const stem = path.posix.basename(rel, path.posix.extname(rel));
  if (GENERIC_STEMS.has(stem) && file.exports.length === 0) {
    return true;
  }
  if (!file.content) {
    return true;
  }

  const meaningfulLines = stripComments(file.content)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => line !== "'use client';" && line !== '"use client";' && line !== "'use server';" && line !== '"use server";');

  if (meaningfulLines.length < MIN_SIGNIFICANT_LINES) {
    return true;
  }

  if (isBarrelFile(meaningfulLines)) {
    return true;
  }

  const typeOnlyLines = meaningfulLines.filter((line) => isTypeOnlyLine(line) || isImportLine(line));
  if (typeOnlyLines.length === meaningfulLines.length) {
    return true;
  }

  return false;
};

const normalizeFile = (content: string): string[] => {
  return stripComments(content)
    .split('\n')
    .map(normalizeLine)
    .filter(Boolean)
    .filter((line) => !isImportLine(line))
    .filter((line) => line !== '{' && line !== '}' && line !== ');');
};

const buildCandidates = (
  files: ScannedFile[],
  fileToModule: Map<string, string>,
): CandidateFile[] => {
  const candidates: CandidateFile[] = [];

  for (const file of files) {
    if (shouldIgnoreFile(file) || !file.content) {
      continue;
    }
    const moduleId = fileToModule.get(file.relPath);
    if (!moduleId) {
      continue;
    }
    const normalizedLines = normalizeFile(file.content);
    const normalized = normalizedLines.join('\n');
    if (normalizedLines.length < MIN_SIGNIFICANT_LINES || normalized.length < MIN_NORMALIZED_CHARS) {
      continue;
    }
    candidates.push({
      file,
      moduleId,
      normalized,
      normalizedLines,
      exportNames: file.exports.map((name) => name.toLowerCase()).filter((name) => name.length >= 4),
    });
  }

  return candidates;
};

const hashNormalized = (normalized: string): string =>
  crypto.createHash('sha1').update(normalized).digest('hex');

const sharedSignature = (candidates: CandidateFile[]): string => {
  const sharedExports = candidates.reduce<string[]>((acc, candidate, index) => {
    if (index === 0) {
      return [...candidate.exportNames];
    }
    return acc.filter((name) => candidate.exportNames.includes(name));
  }, []);
  if (sharedExports.length > 0) {
    return sharedExports[0] || 'shared implementation';
  }
  const stem = path.posix.basename(candidates[0]?.file.relPath || '', path.posix.extname(candidates[0]?.file.relPath || ''));
  return GENERIC_STEMS.has(stem.toLowerCase()) ? 'shared implementation' : stem;
};

const buildExactDuplicate = (group: CandidateFile[]): Duplicate => {
  const files = group.map((candidate) => candidate.file.relPath).sort();
  const signature = sharedSignature(group);
  return {
    id: `dup:clone:${hashNormalized(group[0]?.normalized || '')}`,
    signature,
    files,
    kind: 'clone',
    confidence: 0.99,
    basis: 'normalized-body-match',
    explanation: `These files have identical implementation bodies after stripping imports, comments, and formatting noise.`,
    suggestion: `Extract the shared implementation into one module and keep each caller as a thin wrapper only if the separation is intentional.`,
  };
};

const multiset = (lines: string[]): Map<string, number> => {
  const out = new Map<string, number>();
  for (const line of lines) {
    out.set(line, (out.get(line) || 0) + 1);
  }
  return out;
};

const overlapRatio = (a: string[], b: string[]): number => {
  const aSet = multiset(a);
  const bSet = multiset(b);
  let overlap = 0;
  for (const [line, countA] of aSet.entries()) {
    const countB = bSet.get(line) || 0;
    overlap += Math.min(countA, countB);
  }
  return overlap / Math.max(a.length, b.length);
};

const comparableLength = (a: CandidateFile, b: CandidateFile): boolean => {
  const maxLines = Math.max(a.normalizedLines.length, b.normalizedLines.length);
  const minLines = Math.min(a.normalizedLines.length, b.normalizedLines.length);
  return minLines / maxLines >= 0.85;
};

const buildNearCloneDuplicate = (left: CandidateFile, right: CandidateFile, confidence: number): Duplicate => {
  const sharedExports = left.exportNames.filter((name) => right.exportNames.includes(name));
  const signature = sharedExports[0] || sharedSignature([left, right]);
  return {
    id: `dup:near:${left.file.relPath}:${right.file.relPath}`,
    signature,
    files: [left.file.relPath, right.file.relPath].sort(),
    kind: 'near_clone',
    confidence,
    basis: 'high-line-similarity',
    explanation: `These files share ${Math.round(confidence * 100)}% of their normalized implementation lines, which strongly suggests parallel logic that can drift.`,
    suggestion: `Compare the two implementations side by side and extract the common behavior if both modules are meant to do the same work.`,
  };
};

export const snippetForDuplicateReview = (file: ScannedFile, maxChars = 1400): string => {
  if (!file.content) {
    return '';
  }
  const normalized = normalizeFile(file.content).join('\n');
  return normalized.slice(0, maxChars);
};

export const detectDuplicates = (
  files: ScannedFile[],
  fileToModule: Map<string, string>,
): Duplicate[] => {
  const candidates = buildCandidates(files, fileToModule);
  const exactGroups = new Map<string, CandidateFile[]>();

  for (const candidate of candidates) {
    const hash = hashNormalized(candidate.normalized);
    const list = exactGroups.get(hash) || [];
    list.push(candidate);
    exactGroups.set(hash, list);
  }

  const duplicates: Duplicate[] = [];
  const exactFileSet = new Set<string>();

  for (const group of exactGroups.values()) {
    const distinctModules = new Set(group.map((candidate) => candidate.moduleId));
    if (group.length < 2 || distinctModules.size < 2) {
      continue;
    }
    duplicates.push(buildExactDuplicate(group));
    for (const candidate of group) {
      exactFileSet.add(candidate.file.relPath);
    }
  }

  for (let i = 0; i < candidates.length; i += 1) {
    const left = candidates[i];
    if (!left || exactFileSet.has(left.file.relPath)) {
      continue;
    }
    for (let j = i + 1; j < candidates.length; j += 1) {
      const right = candidates[j];
      if (!right || exactFileSet.has(right.file.relPath)) {
        continue;
      }
      if (left.moduleId === right.moduleId) {
        continue;
      }
      if (!comparableLength(left, right)) {
        continue;
      }
      const similarity = overlapRatio(left.normalizedLines, right.normalizedLines);
      if (similarity >= NEAR_CLONE_THRESHOLD) {
        duplicates.push(buildNearCloneDuplicate(left, right, Number(similarity.toFixed(2))));
      }
    }
  }

  duplicates.sort((a, b) => {
    if (b.confidence !== a.confidence) {
      return b.confidence - a.confidence;
    }
    if (b.files.length !== a.files.length) {
      return b.files.length - a.files.length;
    }
    return a.id.localeCompare(b.id);
  });

  return duplicates;
};
