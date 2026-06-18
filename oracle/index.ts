/**
 * Aegis behavioral oracle service.
 *
 * Off-chain half: runs the Sentinel POMDP behavioral scorer over an agent's
 * action stream and packages a tamper-evident evidence record.
 * On-chain half (in shared/chain.ts): submits the verdict via the OracleCap,
 * which is the only path to job settlement.
 *
 * Production roadmap: run this scorer inside a Nautilus TEE and post the
 * attestation alongside the verdict (verifiable inference), and require
 * multi-oracle consensus before settlement.
 */
import { score, rewardPoints, penaltyPoints, type AgentAction, type SentinelReport } from '../shared/sentinel.js';

export interface EvidenceRecord {
  schema: 'aegis.sentinel.v1';
  createdAt: string;
  jobId: string;
  agentId: string;
  workerActions: AgentAction[];
  report: SentinelReport;
  verdict: 'COMPLETE' | 'SLASH';
  reputationDelta: number;
}

export interface Evaluation {
  report: SentinelReport;
  verdict: 'COMPLETE' | 'SLASH';
  reputationDelta: number; // reward points (complete) or penalty points (slash)
  evidence: EvidenceRecord;
}

export function evaluate(
  jobId: string,
  agentId: string,
  actions: AgentAction[],
): Evaluation {
  const report = score(actions);
  const verdict = report.slash ? 'SLASH' : 'COMPLETE';
  const reputationDelta = report.slash ? penaltyPoints(report) : rewardPoints(report);
  const evidence: EvidenceRecord = {
    schema: 'aegis.sentinel.v1',
    createdAt: new Date().toISOString(),
    jobId,
    agentId,
    workerActions: actions,
    report,
    verdict,
    reputationDelta,
  };
  return { report, verdict, reputationDelta, evidence };
}

export { score, type SentinelReport, type AgentAction };
