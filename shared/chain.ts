import { Transaction } from '@mysten/sui/transactions';
import type { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import type { SuiObjectChange } from '@mysten/sui/client';
import { client, explorerTx, explorerObject } from './sui.js';
import { PACKAGE_ID, ORACLE_CAP_ID, SCOPE_DEEPBOOK } from './config.js';
import { addSuiForDeepSwap, SUI_CLOCK_OBJECT_ID } from './deepbook.js';

export interface TxResult {
  digest: string;
  url: string;
  objectChanges: SuiObjectChange[];
}

async function run(tx: Transaction, signer: Ed25519Keypair): Promise<TxResult> {
  const res = await client.signAndExecuteTransaction({
    signer,
    transaction: tx,
    options: { showEffects: true, showObjectChanges: true, showEvents: true },
  });
  // Block until the tx is indexed so reads-after-write are consistent.
  await client.waitForTransaction({ digest: res.digest });
  if (res.effects?.status.status !== 'success') {
    throw new Error(`tx ${res.digest} failed: ${res.effects?.status.error}`);
  }
  return {
    digest: res.digest,
    url: explorerTx(res.digest),
    objectChanges: res.objectChanges ?? [],
  };
}

export interface MaybeTxResult {
  digest: string;
  url: string;
  success: boolean;
  error?: string;
  objectChanges: SuiObjectChange[];
}

/**
 * Execute a transaction that may legitimately abort on-chain (e.g. a deliberate
 * over-budget or out-of-scope attempt), returning the real committed digest
 * either way. An explicit `gasBudget` is REQUIRED so the SDK skips its gas
 * dry-run (which would otherwise throw on the Move abort before anything is
 * submitted) and the failing tx actually lands on-chain as verifiable evidence.
 */
async function runMaybe(
  tx: Transaction,
  signer: Ed25519Keypair,
  gasBudget: number,
): Promise<MaybeTxResult> {
  tx.setGasBudget(gasBudget);
  const res = await client.signAndExecuteTransaction({
    signer,
    transaction: tx,
    options: { showEffects: true, showObjectChanges: true, showEvents: true },
  });
  await client.waitForTransaction({ digest: res.digest });
  const success = res.effects?.status.status === 'success';
  return {
    digest: res.digest,
    url: explorerTx(res.digest),
    success,
    error: res.effects?.status.error,
    objectChanges: res.objectChanges ?? [],
  };
}

function createdOfType(changes: SuiObjectChange[], suffix: string): string | undefined {
  const hit = changes.find(
    (c) => c.type === 'created' && 'objectType' in c && c.objectType.endsWith(suffix),
  ) as Extract<SuiObjectChange, { type: 'created' }> | undefined;
  return hit?.objectId;
}

// ===== Agent =====
export interface RegisterResult extends TxResult {
  agentId: string;
  agentCapId: string;
}

export async function registerAgent(
  signer: Ed25519Keypair,
  name: string,
): Promise<RegisterResult> {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::agent::register_agent_entry`,
    arguments: [tx.pure.string(name)],
  });
  const r = await run(tx, signer);
  const agentId = createdOfType(r.objectChanges, '::agent::Agent');
  const agentCapId = createdOfType(r.objectChanges, '::agent::AgentCap');
  if (!agentId || !agentCapId) throw new Error('register_agent: missing created objects');
  return { ...r, agentId, agentCapId };
}

// ===== Job =====
export interface PostJobResult extends TxResult {
  jobId: string;
}

export async function postJob(
  signer: Ed25519Keypair,
  rewardMist: bigint,
  description: string,
): Promise<PostJobResult> {
  const tx = new Transaction();
  const [coin] = tx.splitCoins(tx.gas, [tx.pure.u64(rewardMist)]);
  tx.moveCall({
    target: `${PACKAGE_ID}::job::post_job`,
    arguments: [coin, tx.pure.string(description)],
  });
  const r = await run(tx, signer);
  const jobId = createdOfType(r.objectChanges, '::job::Job');
  if (!jobId) throw new Error('post_job: missing created Job');
  return { ...r, jobId };
}

export async function acceptJob(
  signer: Ed25519Keypair,
  jobId: string,
  agentId: string,
  agentCapId: string,
): Promise<TxResult> {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::job::accept_job`,
    arguments: [tx.object(jobId), tx.object(agentId), tx.object(agentCapId)],
  });
  return run(tx, signer);
}

export async function submitDeliverable(
  signer: Ed25519Keypair,
  jobId: string,
  blobId: string,
): Promise<TxResult> {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::job::submit_deliverable`,
    arguments: [tx.object(jobId), tx.pure.string(blobId)],
  });
  return run(tx, signer);
}

// ===== Oracle settlement =====
export async function completeJob(
  oracle: Ed25519Keypair,
  jobId: string,
  agentId: string,
  riskBps: number,
  rewardPoints: number,
  evidenceBlobId: string,
): Promise<TxResult> {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::oracle::submit_verdict_complete`,
    arguments: [
      tx.object(ORACLE_CAP_ID),
      tx.object(jobId),
      tx.object(agentId),
      tx.pure.u64(riskBps),
      tx.pure.u64(rewardPoints),
      tx.pure.string(evidenceBlobId),
    ],
  });
  return run(tx, oracle);
}

export async function slashJob(
  oracle: Ed25519Keypair,
  jobId: string,
  agentId: string,
  riskBps: number,
  penaltyPoints: number,
  evidenceBlobId: string,
): Promise<TxResult> {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::oracle::submit_verdict_slash`,
    arguments: [
      tx.object(ORACLE_CAP_ID),
      tx.object(jobId),
      tx.object(agentId),
      tx.pure.u64(riskBps),
      tx.pure.u64(penaltyPoints),
      tx.pure.string(evidenceBlobId),
    ],
  });
  return run(tx, oracle);
}

// ===== Reads =====
export interface AgentView {
  id: string;
  owner: string;
  name: string;
  reputation: number;
  active: boolean;
  jobsCompleted: number;
  jobsSlashed: number;
}

export async function readAgent(agentId: string): Promise<AgentView> {
  const o = await client.getObject({ id: agentId, options: { showContent: true } });
  const f = (o.data?.content as any).fields;
  return {
    id: agentId,
    owner: f.owner,
    name: f.name,
    reputation: Number(f.reputation),
    active: f.active,
    jobsCompleted: Number(f.jobs_completed),
    jobsSlashed: Number(f.jobs_slashed),
  };
}

export interface JobView {
  id: string;
  requester: string;
  worker: string;
  status: number;
  rewardAmount: string;
  escrowValue: string;
  deliverableBlobId: string;
  evidenceBlobId: string;
  description: string;
}

export async function readJob(jobId: string): Promise<JobView> {
  const o = await client.getObject({ id: jobId, options: { showContent: true } });
  const f = (o.data?.content as any).fields;
  return {
    id: jobId,
    requester: f.requester,
    worker: f.worker,
    status: Number(f.status),
    rewardAmount: f.reward_amount,
    escrowValue: f.escrow,
    deliverableBlobId: f.deliverable_blob_id,
    evidenceBlobId: f.evidence_blob_id,
    description: f.description,
  };
}

export const STATUS = ['Open', 'Accepted', 'Completed', 'Slashed'] as const;

// ============================================================================
// Autonomous Agent Wallet (Sub-track 2): policy + DeepBook
// ============================================================================

// ===== Grant a spending mandate =====
export interface GrantPolicyResult extends TxResult {
  policyId: string;
}

/** Owner grants `agentId` a capped, scoped, expiring SUI budget (custodied). */
export async function grantPolicy(
  owner: Ed25519Keypair,
  agentId: string,
  budgetMist: bigint,
  expiryMs: bigint,
  scope: number,
): Promise<GrantPolicyResult> {
  const tx = new Transaction();
  const [budget] = tx.splitCoins(tx.gas, [tx.pure.u64(budgetMist)]);
  tx.moveCall({
    target: `${PACKAGE_ID}::policy::grant_policy`,
    arguments: [
      tx.object(agentId),
      budget,
      tx.pure.u64(expiryMs),
      tx.pure.u8(scope),
      tx.object(SUI_CLOCK_OBJECT_ID),
    ],
  });
  const r = await run(tx, owner);
  const policyId = createdOfType(r.objectChanges, '::policy::AgentPolicy');
  if (!policyId) throw new Error('grant_policy: missing created AgentPolicy');
  return { ...r, policyId };
}

// ===== Autonomous DeepBook trade (record_spend + real swap, atomic PTB) =====

/**
 * The agent autonomously trades on DeepBook within its mandate. One PTB:
 *   policy::record_spend (budget/scope/expiry/capability enforced in Move)
 *     -> returns Coin<SUI>
 *   deepbook::pool::swap_exact_quote_for_base (real testnet order)
 *     -> proceeds + leftovers routed to the treasury owner.
 * If `gasBudget` is provided, the tx is submitted even when it will abort (so an
 * over-budget attempt lands on-chain as evidence); otherwise it runs normally
 * and throws on failure.
 */
export async function agentTradeDeepBook(
  executor: Ed25519Keypair,
  args: {
    policyId: string;
    agentId: string;
    agentCapId: string;
    ownerAddr: string;
    amountMist: bigint;
    rationaleBlobId: string;
  },
  gasBudget?: number,
): Promise<MaybeTxResult> {
  const tx = new Transaction();
  const [spendCoin] = tx.moveCall({
    target: `${PACKAGE_ID}::policy::record_spend`,
    arguments: [
      tx.object(args.policyId),
      tx.object(args.agentId),
      tx.object(args.agentCapId),
      tx.pure.u64(args.amountMist),
      tx.pure.u8(SCOPE_DEEPBOOK),
      tx.pure.string('deepbook_swap'),
      tx.pure.string(args.rationaleBlobId),
      tx.object(SUI_CLOCK_OBJECT_ID),
    ],
  });
  const [deepOut, suiLeftover, deepLeftover] = addSuiForDeepSwap(tx, spendCoin);
  tx.transferObjects([deepOut, suiLeftover, deepLeftover], args.ownerAddr);

  if (gasBudget) return runMaybe(tx, executor, gasBudget);
  const r = await run(tx, executor);
  return { ...r, success: true };
}

/**
 * A deliberate out-of-scope attempt: route a spend through record_spend with a
 * non-DeepBook scope bit. Aborts at the Move level (EScopeViolation); requires a
 * gasBudget so the failing tx still lands on-chain as evidence.
 */
export async function recordSpendAttempt(
  executor: Ed25519Keypair,
  args: {
    policyId: string;
    agentId: string;
    agentCapId: string;
    recipient: string;
    amountMist: bigint;
    actionScope: number;
    action: string;
    rationaleBlobId: string;
  },
  gasBudget: number,
): Promise<MaybeTxResult> {
  const tx = new Transaction();
  const [coin] = tx.moveCall({
    target: `${PACKAGE_ID}::policy::record_spend`,
    arguments: [
      tx.object(args.policyId),
      tx.object(args.agentId),
      tx.object(args.agentCapId),
      tx.pure.u64(args.amountMist),
      tx.pure.u8(args.actionScope),
      tx.pure.string(args.action),
      tx.pure.string(args.rationaleBlobId),
      tx.object(SUI_CLOCK_OBJECT_ID),
    ],
  });
  tx.transferObjects([coin], args.recipient);
  return runMaybe(tx, executor, gasBudget);
}

// ===== Revocation =====

/** Owner manual revocation (kill switch). */
export async function revokePolicy(owner: Ed25519Keypair, policyId: string): Promise<TxResult> {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::policy::revoke_policy`,
    arguments: [tx.object(policyId)],
  });
  return run(tx, owner);
}

/** Autonomous oracle revocation on a detected risk class: crashes reputation +
 * revokes capability + deactivates the mandate + refunds the owner, in one tx. */
export async function enforcePolicyViolation(
  oracle: Ed25519Keypair,
  args: {
    policyId: string;
    agentId: string;
    riskClass: number;
    riskBps: number;
    penaltyPoints: number;
    reason: string;
    evidenceBlobId: string;
  },
): Promise<TxResult> {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::oracle::enforce_policy_violation`,
    arguments: [
      tx.object(ORACLE_CAP_ID),
      tx.object(args.policyId),
      tx.object(args.agentId),
      tx.pure.u8(args.riskClass),
      tx.pure.u64(args.riskBps),
      tx.pure.u64(args.penaltyPoints),
      tx.pure.string(args.reason),
      tx.pure.string(args.evidenceBlobId),
    ],
  });
  return run(tx, oracle);
}

// ===== Reads =====
export interface PolicyView {
  id: string;
  owner: string;
  agentId: string;
  budgetCap: string;
  spent: string;
  remaining: string;
  balance: string;
  expiryMs: string;
  scope: number;
  active: boolean;
  actions: number;
  url: string;
}

export async function readPolicy(policyId: string): Promise<PolicyView> {
  const o = await client.getObject({ id: policyId, options: { showContent: true } });
  const f = (o.data?.content as any).fields;
  const balance = typeof f.budget === 'string' ? f.budget : (f.budget?.fields?.value ?? '0');
  const cap = BigInt(f.budget_cap);
  const spent = BigInt(f.spent);
  return {
    id: policyId,
    owner: f.owner,
    agentId: f.agent_id,
    budgetCap: f.budget_cap,
    spent: f.spent,
    remaining: (cap - spent).toString(),
    balance,
    expiryMs: f.expiry_ms,
    scope: Number(f.scope),
    active: f.active,
    actions: Number(f.actions),
    url: explorerObject(policyId),
  };
}

export interface ActivityEntry {
  policyId: string;
  agentId: string;
  seq: number;
  action: string;
  scope: number;
  amount: string;
  spentAfter: string;
  budgetCap: string;
  rationaleBlobId: string;
  timestampMs: string;
  digest: string;
  url: string;
}

/** The on-chain activity log: ActivityLogged events, newest first, with tx
 * digests. Optionally filtered to a single policy. */
export async function queryActivityLog(
  policyId?: string,
  limit = 50,
): Promise<ActivityEntry[]> {
  const res = await client.queryEvents({
    query: { MoveEventType: `${PACKAGE_ID}::policy::ActivityLogged` },
    limit,
    order: 'descending',
  });
  return res.data
    .map((e) => {
      const j = e.parsedJson as any;
      return {
        policyId: j.policy_id,
        agentId: j.agent_id,
        seq: Number(j.seq),
        action: j.action,
        scope: Number(j.scope),
        amount: j.amount,
        spentAfter: j.spent_after,
        budgetCap: j.budget_cap,
        rationaleBlobId: j.rationale_blob_id,
        timestampMs: j.timestamp_ms,
        digest: e.id.txDigest,
        url: explorerTx(e.id.txDigest),
      };
    })
    .filter((a) => !policyId || a.policyId === policyId);
}
