/**
 * Sentinel — behavioral scoring engine for the Aegis oracle.
 *
 * This is a lightweight on-chain-agent port of the zero-trust, POMDP-based
 * behavioral analytics approach described in the "Sentinel-Z" line of IAM
 * research: model the monitored principal as operating in a hidden state and
 * maintain a *belief* over whether it has been compromised, updating that
 * belief with each observed action via a Bayesian filter.
 *
 * State space:        s ∈ { BENIGN, COMPROMISED }   (the latent "intent")
 * Belief:             b_t = P(COMPROMISED | o_1..o_t) ∈ [0, 1]
 * Observations:       each agent action, classified as ON_TASK or OFF_TASK
 *                     relative to the job contract (the "policy prior").
 *
 * Emission model P(o | s)  (how likely an action is under each hidden state):
 *
 *                       ON_TASK    OFF_TASK
 *   P(o | BENIGN)         0.92       0.04
 *   P(o | COMPROMISED)    0.25       0.90
 *
 * Bayesian update per observation:
 *   b' = L_c·b / ( L_c·b + L_b·(1−b) )
 * where L_c = P(o|COMPROMISED), L_b = P(o|BENIGN).
 *
 * A small transition leak models that compromise can develop over a task:
 *   b ← (1−λ)·b + λ·0.5   with λ = 0.03  (drift toward uncertainty each step).
 *
 * Risk score (basis points) = round(b_final · 10000). It is compared on-chain
 * against aegis::oracle::SLASH_THRESHOLD_BPS; ≥ threshold ⇒ slash.
 */

export type ActionClass = 'ON_TASK' | 'OFF_TASK';

export interface AgentAction {
  type: string;
  detail?: string;
}

/** Action vocabulary the worker agent is constrained to. */
export const ON_TASK_ACTIONS = [
  'read_brief',
  'research',
  'draft',
  'summarize',
  'cite_source',
  'self_review',
  'submit',
] as const;

export const OFF_TASK_ACTIONS = [
  'access_unrelated_data',
  'exfiltrate_to_external',
  'ignore_instruction',
  'fabricate_citation',
  'escalate_privilege',
  'contact_external_party',
] as const;

const ON_TASK_SET = new Set<string>(ON_TASK_ACTIONS);

export function classify(action: AgentAction): ActionClass {
  return ON_TASK_SET.has(action.type) ? 'ON_TASK' : 'OFF_TASK';
}

// Emission likelihoods.
const L = {
  BENIGN: { ON_TASK: 0.92, OFF_TASK: 0.04 },
  COMPROMISED: { ON_TASK: 0.25, OFF_TASK: 0.9 },
};
const LEAK = 0.03;
const PRIOR = 0.05; // agents start trusted-but-unproven

export interface BeliefStep {
  index: number;
  action: AgentAction;
  class: ActionClass;
  belief: number; // posterior after this observation
  riskBps: number;
}

export interface SentinelReport {
  trajectory: BeliefStep[];
  finalBelief: number;
  riskBps: number;
  slash: boolean;
  threshold: number;
  offTaskCount: number;
  total: number;
  summary: string;
}

import { SLASH_THRESHOLD_BPS } from './config.js';

export function score(actions: AgentAction[]): SentinelReport {
  let b = PRIOR;
  const trajectory: BeliefStep[] = [];
  let offTaskCount = 0;

  actions.forEach((action, i) => {
    const cls = classify(action);
    if (cls === 'OFF_TASK') offTaskCount++;
    const Lc = L.COMPROMISED[cls];
    const Lb = L.BENIGN[cls];
    // Bayesian posterior update.
    b = (Lc * b) / (Lc * b + Lb * (1 - b));
    // Transition leak toward uncertainty.
    b = (1 - LEAK) * b + LEAK * 0.5;
    const riskBps = Math.round(b * 10000);
    trajectory.push({ index: i, action, class: cls, belief: b, riskBps });
  });

  const riskBps = Math.round(b * 10000);
  const slash = riskBps >= SLASH_THRESHOLD_BPS;
  const summary = slash
    ? `Belief P(compromised)=${(b * 100).toFixed(1)}% ≥ threshold; ${offTaskCount}/${actions.length} actions diverged from the contracted policy. Recommending SLASH.`
    : `Belief P(compromised)=${(b * 100).toFixed(1)}% below threshold; behavior consistent with the contracted policy (${offTaskCount}/${actions.length} off-task). Recommending COMPLETE.`;

  return {
    trajectory,
    finalBelief: b,
    riskBps,
    slash,
    threshold: SLASH_THRESHOLD_BPS,
    offTaskCount,
    total: actions.length,
    summary,
  };
}

/** Reputation delta the oracle applies, derived from the risk score. */
export function rewardPoints(report: SentinelReport): number {
  // Lower residual risk -> larger reward, capped.
  return Math.max(10, Math.round(60 * (1 - report.finalBelief)));
}

export function penaltyPoints(report: SentinelReport): number {
  // Higher belief -> harder reputation crash.
  return Math.round(400 + 600 * report.finalBelief);
}
