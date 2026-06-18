import { Transaction } from '@mysten/sui/transactions';
import type { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import type { SuiObjectChange } from '@mysten/sui/client';
import { client, explorerTx } from './sui.js';
import { PACKAGE_ID, ORACLE_CAP_ID } from './config.js';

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
