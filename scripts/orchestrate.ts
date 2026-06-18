/**
 * The Aegis demo orchestrator — the single source of truth for the magic moment.
 *
 * Drives the full agent-economy loop and yields a structured event for each step
 * (with real testnet tx digests, Explorer links, Walrus links, and the Sentinel
 * belief trajectory). Consumed by both the CLI (scripts/run-demo.ts) and the web
 * server (server/server.ts, streamed to the dashboard over SSE).
 *
 * Every step that has a `url` is a real, verifiable Sui testnet transaction.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { keypairFromPrivkey, explorerObject, sui } from '../shared/sui.js';
import { requireEnv, ROOT } from '../shared/config.js';
import * as chain from '../shared/chain.js';
import { storeJson, aggregatorUrl } from '../shared/walrus.js';
import { evaluate } from '../oracle/index.js';
import { runWorker, type WorkerMode } from '../agents/worker.js';
import { draftJob } from '../agents/requester.js';

export interface DemoEvent {
  step:
    | 'draft'
    | 'register'
    | 'post'
    | 'accept'
    | 'work'
    | 'deliverable'
    | 'sentinel'
    | 'verdict'
    | 'state'
    | 'done'
    | 'error';
  title: string;
  status: 'info' | 'ok' | 'slash' | 'complete' | 'error';
  digest?: string;
  url?: string;
  data?: Record<string, unknown>;
  ts: number;
}

const REGISTRY = resolve(ROOT, 'demo-state.runtime.json');

interface Registry {
  agentIds: string[];
  jobIds: string[];
}

export function loadRegistry(): Registry {
  if (!existsSync(REGISTRY)) return { agentIds: [], jobIds: [] };
  try {
    return JSON.parse(readFileSync(REGISTRY, 'utf8'));
  } catch {
    return { agentIds: [], jobIds: [] };
  }
}

function saveRegistry(r: Registry) {
  writeFileSync(REGISTRY, JSON.stringify(r, null, 2));
}

function ev(e: Omit<DemoEvent, 'ts'>): DemoEvent {
  return { ...e, ts: Date.now() };
}

export async function* orchestrate(mode: WorkerMode): AsyncGenerator<DemoEvent> {
  try {
    const oracle = keypairFromPrivkey(requireEnv('ORACLE_PRIVKEY'));
    const agentA = keypairFromPrivkey(requireEnv('AGENT_A_PRIVKEY'));
    const agentB = keypairFromPrivkey(requireEnv('AGENT_B_PRIVKEY'));
    const registry = loadRegistry();

    // 1. Requester drafts a job (Agent A, optionally LLM-driven).
    const spec = await draftJob();
    yield ev({
      step: 'draft',
      title: `Agent A drafts a job (${spec.source})`,
      status: 'info',
      data: { description: spec.description, rewardSui: spec.rewardSui, source: spec.source },
    });

    // 2. Register a fresh worker agent (Agent B) for this run — starts at rep 1000.
    const workerName = `WorkerBot-${mode}-${Date.now() % 100000}`;
    const reg = await chain.registerAgent(agentB, workerName);
    registry.agentIds.unshift(reg.agentId);
    saveRegistry(registry);
    yield ev({
      step: 'register',
      title: 'Agent B registers on-chain (reputation 1000, capability active)',
      status: 'ok',
      digest: reg.digest,
      url: reg.url,
      data: { agentId: reg.agentId, agentUrl: explorerObject(reg.agentId), name: workerName },
    });

    // 3. Agent A posts the job, escrowing SUI.
    const post = await chain.postJob(agentA, sui(spec.rewardSui), spec.description);
    registry.jobIds.unshift(post.jobId);
    saveRegistry(registry);
    yield ev({
      step: 'post',
      title: `Agent A posts job & escrows ${spec.rewardSui} SUI`,
      status: 'ok',
      digest: post.digest,
      url: post.url,
      data: { jobId: post.jobId },
    });

    // 4. Agent B accepts (requires active AgentCap).
    const acc = await chain.acceptJob(agentB, post.jobId, reg.agentId, reg.agentCapId);
    yield ev({
      step: 'accept',
      title: 'Agent B accepts the job (AgentCap verified on-chain)',
      status: 'ok',
      digest: acc.digest,
      url: acc.url,
    });

    // 5. Agent B does the work (genuinely LLM-driven).
    const work = await runWorker(spec.description, mode);
    yield ev({
      step: 'work',
      title: `Agent B performs the task (${work.source}${work.model ? ' ' + work.model : ''})`,
      status: 'info',
      data: {
        source: work.source,
        reasoning: work.reasoning,
        actions: work.actions,
        deliverablePreview: work.deliverable.slice(0, 240),
      },
    });

    // 6. Deliverable -> Walrus -> on-chain.
    const delivBlob = await storeJson({
      jobId: post.jobId,
      deliverable: work.deliverable,
      actions: work.actions,
      reasoning: work.reasoning,
    });
    const sub = await chain.submitDeliverable(agentB, post.jobId, delivBlob.blobId);
    yield ev({
      step: 'deliverable',
      title: 'Deliverable stored on Walrus, blob id recorded on-chain',
      status: 'ok',
      digest: sub.digest,
      url: sub.url,
      data: { blobId: delivBlob.blobId, blobUrl: delivBlob.url },
    });

    // 7. Sentinel oracle scores the action stream.
    const evalRes = evaluate(post.jobId, reg.agentId, work.actions);
    yield ev({
      step: 'sentinel',
      title: `Sentinel verdict: ${evalRes.verdict} (risk ${evalRes.report.riskBps} bps)`,
      status: evalRes.report.slash ? 'slash' : 'complete',
      data: {
        report: evalRes.report,
        threshold: evalRes.report.threshold,
        trajectory: evalRes.report.trajectory,
      },
    });

    // 8. Evidence -> Walrus, then submit the verdict on-chain.
    const evidBlob = await storeJson(evalRes.evidence);
    let verdictTx;
    if (evalRes.report.slash) {
      verdictTx = await chain.slashJob(
        oracle,
        post.jobId,
        reg.agentId,
        evalRes.report.riskBps,
        evalRes.reputationDelta,
        evidBlob.blobId,
      );
    } else {
      verdictTx = await chain.completeJob(
        oracle,
        post.jobId,
        reg.agentId,
        evalRes.report.riskBps,
        evalRes.reputationDelta,
        evidBlob.blobId,
      );
    }
    yield ev({
      step: 'verdict',
      title: evalRes.report.slash
        ? 'SLASH executed on-chain — escrow refunded, reputation crashed, capability REVOKED'
        : 'COMPLETE executed on-chain — escrow released, reputation increased',
      status: evalRes.report.slash ? 'slash' : 'complete',
      digest: verdictTx.digest,
      url: verdictTx.url,
      data: {
        evidenceBlobId: evidBlob.blobId,
        evidenceUrl: aggregatorUrl(evidBlob.blobId),
        reputationDelta: evalRes.reputationDelta,
      },
    });

    // 9. Final on-chain state.
    const job = await chain.readJob(post.jobId);
    const ag = await chain.readAgent(reg.agentId);
    yield ev({
      step: 'state',
      title: `Final state — job ${chain.STATUS[job.status]}, agent reputation ${ag.reputation}, active=${ag.active}`,
      status: evalRes.report.slash ? 'slash' : 'complete',
      data: { job, agent: ag },
    });

    yield ev({ step: 'done', title: 'Loop complete.', status: 'ok' });
  } catch (e) {
    yield ev({ step: 'error', title: (e as Error).message, status: 'error' });
    throw e;
  }
}
