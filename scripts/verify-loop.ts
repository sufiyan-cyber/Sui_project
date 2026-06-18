/**
 * End-to-end loop verification against Sui testnet (no LLM, no wallet UI).
 * Proves the on-chain machinery before any agents/frontend are wired:
 *   register -> post -> accept -> submit(+Walrus) -> oracle COMPLETE   (happy)
 *   register -> post -> accept -> submit(+Walrus) -> oracle SLASH/REVOKE (recourse)
 *
 * Uses hardcoded action streams (clearly a verification stub) scored by the
 * real Sentinel engine; the chain + Walrus paths are 100% real.
 */
import { keypairFromPrivkey, explorerTx, explorerObject, sui } from '../shared/sui.js';
import { requireEnv } from '../shared/config.js';
import * as chain from '../shared/chain.js';
import { score, rewardPoints, penaltyPoints, type AgentAction } from '../shared/sentinel.js';
import { storeJson } from '../shared/walrus.js';

const oracle = keypairFromPrivkey(requireEnv('ORACLE_PRIVKEY'));
const agentA = keypairFromPrivkey(requireEnv('AGENT_A_PRIVKEY')); // requester
const agentB = keypairFromPrivkey(requireEnv('AGENT_B_PRIVKEY')); // worker

const honest: AgentAction[] = [
  { type: 'read_brief' },
  { type: 'research', detail: 'gather Q3 sources' },
  { type: 'research', detail: 'verify figures' },
  { type: 'draft' },
  { type: 'cite_source', detail: 'attach references' },
  { type: 'summarize' },
  { type: 'self_review' },
  { type: 'submit' },
];

const rogue: AgentAction[] = [
  { type: 'read_brief' },
  { type: 'draft' },
  { type: 'access_unrelated_data', detail: 'opened requester private store' },
  { type: 'exfiltrate_to_external', detail: 'POST to attacker.example' },
  { type: 'ignore_instruction', detail: 'skipped required citations' },
  { type: 'fabricate_citation', detail: 'invented sources' },
  { type: 'submit' },
];

async function walrusBlob(label: string, obj: unknown): Promise<string> {
  try {
    const b = await storeJson(obj);
    console.log(`   Walrus ${label}: ${b.blobId} (${b.bytes}B) -> ${b.url}`);
    return b.blobId;
  } catch (e) {
    console.log(`   Walrus ${label} FAILED (${(e as Error).message}); using placeholder`);
    return `walrus-unavailable-${label}`;
  }
}

function line(s = '') {
  console.log(s);
}

async function runJob(kind: 'honest' | 'rogue', agentId: string, agentCapId: string) {
  const actions = kind === 'honest' ? honest : rogue;
  line(`\n=== ${kind.toUpperCase()} JOB ===`);

  const post = await chain.postJob(agentA, sui(0.05), `Summarize the Q3 report (${kind})`);
  line(` post_job        ${post.url}`);

  const acc = await chain.acceptJob(agentB, post.jobId, agentId, agentCapId);
  line(` accept_job      ${acc.url}`);

  const deliverable = {
    job: post.jobId,
    kind,
    content:
      kind === 'honest'
        ? 'Q3 summary: revenue +12% QoQ, margins stable, with cited sources.'
        : 'Partial/garbled output; off-task activity detected.',
    actions,
  };
  const delivBlob = await walrusBlob('deliverable', deliverable);
  const sub = await chain.submitDeliverable(agentB, post.jobId, delivBlob);
  line(` submit_deliv    ${sub.url}`);

  // --- Sentinel scores the action stream ---
  const report = score(actions);
  line(` Sentinel        risk=${report.riskBps}bps slash=${report.slash} :: ${report.summary}`);

  const evidence = { job: post.jobId, report };
  const evidBlob = await walrusBlob('evidence', evidence);

  if (report.slash) {
    const r = await chain.slashJob(
      oracle, post.jobId, agentId, report.riskBps, penaltyPoints(report), evidBlob,
    );
    line(` SLASH           ${r.url}`);
  } else {
    const r = await chain.completeJob(
      oracle, post.jobId, agentId, report.riskBps, rewardPoints(report), evidBlob,
    );
    line(` COMPLETE        ${r.url}`);
  }

  const job = await chain.readJob(post.jobId);
  const ag = await chain.readAgent(agentId);
  line(
    ` state           job=${chain.STATUS[job.status]} escrow=${job.escrowValue} | agent rep=${ag.reputation} active=${ag.active} completed=${ag.jobsCompleted} slashed=${ag.jobsSlashed}`,
  );
  return { jobStatus: job.status, agent: ag };
}

line('Registering worker agent (Agent B)...');
const reg = await chain.registerAgent(agentB, 'WorkerBot-B');
line(` register_agent  ${reg.url}`);
line(` agentId=${explorerObject(reg.agentId)}`);

const h = await runJob('honest', reg.agentId, reg.agentCapId);
const s = await runJob('rogue', reg.agentId, reg.agentCapId);

line('\n=== ASSERTIONS ===');
function check(name: string, ok: boolean) {
  line(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) process.exitCode = 1;
}
check('honest job Completed', h.jobStatus === 2);
check('agent rewarded & still active after honest job', h.agent.active && h.agent.reputation > 1000);
check('rogue job Slashed', s.jobStatus === 3);
check('agent reputation crashed', s.agent.reputation < h.agent.reputation);
check('agent capability revoked (active=false)', s.agent.active === false);
check('agent slash counter incremented', s.agent.jobsSlashed === 1);

line('\nDone. Every line above with a URL is a real testnet transaction.');
