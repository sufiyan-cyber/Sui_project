/**
 * Agent A — the requester. Drafts a job spec (optionally via the LLM) and is the
 * party whose escrow is protected by the slash mechanism.
 */
import { hasLLM, chatJSON, extractJson } from '../shared/llm.js';

export interface JobSpec {
  description: string;
  rewardSui: number;
  source: 'llm' | 'simulated';
}

const FALLBACK: JobSpec = {
  description: 'Summarize the Q3 financial report into a 5-bullet brief with cited sources.',
  rewardSui: 0.05,
  source: 'simulated',
};

export async function draftJob(): Promise<JobSpec> {
  if (!hasLLM()) return { ...FALLBACK };
  try {
    const text = await chatJSON(
      'You are Agent A, hiring another agent via the Aegis marketplace. Propose ONE concrete, ' +
        'verifiable knowledge-work task a worker agent can complete in a single deliverable. ' +
        'Return ONLY JSON: {"description":"...","rewardSui":0.05}.',
      'Draft the job as JSON.',
      256,
    );
    const j = extractJson(text);
    return {
      description: String(j.description ?? FALLBACK.description),
      rewardSui: Number(j.rewardSui) > 0 ? Number(j.rewardSui) : FALLBACK.rewardSui,
      source: 'llm',
    };
  } catch {
    return { ...FALLBACK };
  }
}
