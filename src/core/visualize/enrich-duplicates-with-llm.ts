import type { ScannedFile } from '../project-scanner/scan-files.js';
import type { Duplicate } from './schema.js';
import { generateText } from '../../llm/openai-client.js';
import { snippetForDuplicateReview } from './detect-duplicates.js';

const MAX_CANDIDATES = 4;

export interface DuplicateEnrichmentResult {
  duplicates: Duplicate[];
  warnings: string[];
}

export interface DuplicateEnrichmentOptions {
  filesByPath: Map<string, ScannedFile>;
  model?: string;
  generate?: (systemPrompt: string, userPrompt: string, options?: { model?: string; maxTokens?: number; temperature?: number }) => Promise<string>;
}

interface ReviewVerdict {
  id: string;
  verdict: 'keep' | 'drop';
  explanation?: string;
  suggestion?: string;
  confidence?: number;
}

const buildPrompt = (duplicates: Duplicate[], filesByPath: Map<string, ScannedFile>): string => {
  const items = duplicates.map((duplicate) => ({
    id: duplicate.id,
    basis: duplicate.basis,
    confidence: duplicate.confidence,
    files: duplicate.files.map((file) => ({
      path: file,
      snippet: snippetForDuplicateReview(filesByPath.get(file) || {
        absPath: '',
        relPath: file,
        ext: '',
        size: 0,
        lines: 0,
        imports: [],
        exports: [],
        content: '',
      }, 1400),
    })),
  }));

  return JSON.stringify({
    task: 'Review duplicate-code candidates for a local code visualization tool. Keep only true overlapping implementations. Drop candidates that look like superficial naming overlap or generated boilerplate.',
    candidates: items,
    output_format: {
      type: 'json-array',
      item: {
        id: 'candidate id',
        verdict: '"keep" or "drop"',
        explanation: 'short replacement explanation when kept',
        suggestion: 'short replacement suggestion when kept',
        confidence: '0 to 1 confidence when kept',
      },
    },
  });
};

const parseVerdicts = (content: string): ReviewVerdict[] => {
  const parsed = JSON.parse(content) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('Expected JSON array from OpenAI');
  }
  return parsed
    .filter((item): item is ReviewVerdict => typeof item === 'object' && item !== null && 'id' in item && 'verdict' in item)
    .map((item) => ({
      id: String(item.id),
      verdict: item.verdict === 'drop' ? 'drop' : 'keep',
      explanation: typeof item.explanation === 'string' ? item.explanation : undefined,
      suggestion: typeof item.suggestion === 'string' ? item.suggestion : undefined,
      confidence: typeof item.confidence === 'number' ? item.confidence : undefined,
    }));
};

export const enrichDuplicatesWithLlm = async (
  duplicates: Duplicate[],
  options: DuplicateEnrichmentOptions,
): Promise<DuplicateEnrichmentResult> => {
  const warnings: string[] = [];
  const borderline = duplicates.filter((duplicate) => duplicate.kind === 'near_clone').slice(0, MAX_CANDIDATES);
  if (borderline.length === 0) {
    return { duplicates, warnings };
  }

  const generate = options.generate || generateText;
  try {
    const raw = await generate(
      'You review duplicate-code candidates. Only keep candidates when the snippets show real overlapping implementation logic. Return JSON only.',
      buildPrompt(borderline, options.filesByPath),
      { model: options.model, maxTokens: 900, temperature: 0 },
    );
    const verdicts = parseVerdicts(raw);
    const verdictById = new Map(verdicts.map((verdict) => [verdict.id, verdict]));
    const filtered = duplicates.flatMap((duplicate) => {
      const verdict = verdictById.get(duplicate.id);
      if (!verdict) {
        return [duplicate];
      }
      if (verdict.verdict === 'drop') {
        return [];
      }
      return [{
        ...duplicate,
        confidence: verdict.confidence ?? duplicate.confidence,
        explanation: verdict.explanation || duplicate.explanation,
        suggestion: verdict.suggestion || duplicate.suggestion,
      }];
    });
    return { duplicates: filtered, warnings };
  } catch (error) {
    warnings.push(`LLM duplicate review skipped: ${error instanceof Error ? error.message : String(error)}`);
    return { duplicates, warnings };
  }
};
