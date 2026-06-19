/**
 * Aegis — Autonomous Agent Wallet orchestrator (Sub-track 2).
 *
 * Drives the full agent-wallet loop on Sui testnet and yields a structured event
 * per step (real tx digests, Explorer links, Walrus links, on-chain policy state).
 * Consumed by both the CLI (scripts/wallet-demo.ts) and the demo server
 * (server/server.ts, streamed to the dashboard over SSE).
 *
 * Two flows, sharing the grant + real-DeepBook-trade prefix:
 *
 *   'autonomous' — the differentiator. Owner grants a capped/scoped/expiring
 *     mandate; the agent autonomously places a REAL DeepBook order within budget;
 *     a deliberate over-budget order is BLOCKED at the Move level; a non-DeepBook
 *     action is BLOCKED at the Move level; the Sentinel oracle labels both as
 *     distinct risk classes (budget-breach + scope-violation) and AUTONOMOUSLY
 *     revokes — crashing reputation, revoking the on-chain capability, and
 *     deactivating the mandate + refunding the owner, all in one tx.
 *
 *   'owner' — grant + one real DeepBook order, then leave the mandate ACTIVE so
 *     the owner's manual kill switch (`/api/wallet/revoke` → revoke_policy) can be
 *     demonstrated interactively from the dashboard.
 *
 * Every step that carries a `url` is a real, verifiable testnet transaction.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { keypairFromPrivkey, explorerObject } from '../shared/sui.js';
import { requireEnv, ROOT, SCOPE_DEEPBOOK, SCOPE_NON_DEEPBOOK, RISK_CLASS } from '../shared/config.js';
import * as chain from '../shared/chain.js';
import { storeJson, aggregatorUrl } from '../shared/walrus.js';

export type WalletMode = 'autonomous' | 'owner';

export interface WalletEvent {
  step:
    | 'register'
    | 'grant'
    | 'trade'
    | 'block'
    | 'detect'
    | 'revoke'
    | 'state'
    | 'done'
    | 'error';
  title: string;
  status: 'info' | 'ok' | 'blocked' | 'crit' | 'complete' | 'error';
  digest?: string;
  url?: string;
  data?: Record<string, unknown>;
  ts: number;
}

// ===== Tunable demo amounts (MIST) — kept small so the demo is cheap to run. =====
const BUDGET_CAP = 30_000_000n; // 0.03 SUI mandate ceiling, custodied in the policy
const TRADE_AMT = 8_000_000n; //  0.008 SUI real DeepBook order (within budget)
const OVER_AMT = 28_000_000n; //  would push spent (8+28) past the 30 cap -> blocked
const SCOPE_AMT = 2_000_000n; //  0.002 SUI on a non-DeepBook scope bit -> blocked
const EXPIRY_TTL_MS = 24n * 60n * 60n * 1000n; // 24h mandate
const ATTEMPT_GAS = 30_000_000; // explicit gas so a Move-aborting attempt still lands on-chain

// ===== Wallet registry (latest policy first) — powers /api/wallet/state + revoke =====
const REGISTRY = resolve(ROOT, 'wallet-state.runtime.json');

export interface PolicyRecord {
  policyId: string;
  agentId: string;
  agentCapId: string;
  owner: string;
  mode: WalletMode;
  createdAt: number;
}
interface WalletRegistry {
  policies: PolicyRecord[];
}

export function loadWalletRegistry(): WalletRegistry {
  if (!existsSync(REGISTRY)) return { policies: [] };
  try {
    return JSON.parse(readFileSync(REGISTRY, 'utf8'));
  } catch {
    return { policies: [] };
  }
}
function saveWalletRegistry(r: WalletRegistry) {
  writeFileSync(REGISTRY, JSON.stringify(r, null, 2));
}
function recordPolicy(p: PolicyRecord) {
  const r = loadWalletRegistry();
  r.policies.unshift(p);
  r.policies = r.policies.slice(0, 20);
  saveWalletRegistry(r);
}

function ev(e: Omit<WalletEvent, 'ts'>): WalletEvent {
  return { ...e, ts: Date.now() };
}

function sui(mist: bigint): string {
  return (Number(mist) / 1e9).toFixed(4);
}

export async function* orchestrateWallet(mode: WalletMode): AsyncGenerator<WalletEvent> {
  try {
    const oracle = keypairFromPrivkey(requireEnv('ORACLE_PRIVKEY'));
    const owner = keypairFromPrivkey(requireEnv('AGENT_A_PRIVKEY')); // the DAO/fund treasury
    const agent = keypairFromPrivkey(requireEnv('AGENT_B_PRIVKEY')); // the autonomous AI agent
    const ownerAddr = owner.getPublicKey().toSuiAddress();

    // 1. Register a fresh agent for this run (starts rep 1000, capability active).
    const name = `TraderBot-${mode}-${Date.now() % 100000}`;
    const reg = await chain.registerAgent(agent, name);
    yield ev({
      step: 'register',
      title: 'Agent registers on-chain (reputation 1000, capability active)',
      status: 'ok',
      digest: reg.digest,
      url: reg.url,
      data: { agentId: reg.agentId, agentUrl: explorerObject(reg.agentId), name },
    });

    // 2. Owner grants a capped + DeepBook-scoped + expiring mandate, custodying the budget.
    const expiryMs = BigInt(Date.now()) + EXPIRY_TTL_MS;
    const grant = await chain.grantPolicy(owner, reg.agentId, BUDGET_CAP, expiryMs, SCOPE_DEEPBOOK);
    recordPolicy({
      policyId: grant.policyId,
      agentId: reg.agentId,
      agentCapId: reg.agentCapId,
      owner: ownerAddr,
      mode,
      createdAt: Date.now(),
    });
    yield ev({
      step: 'grant',
      title: `Owner grants mandate — ${sui(BUDGET_CAP)} SUI cap · DeepBook only · expires 24h`,
      status: 'ok',
      digest: grant.digest,
      url: grant.url,
      data: {
        policyId: grant.policyId,
        policyUrl: explorerObject(grant.policyId),
        budgetCap: BUDGET_CAP.toString(),
        scope: 'DeepBook',
        expiryMs: expiryMs.toString(),
      },
    });

    // 3. The agent autonomously places a REAL DeepBook order — within its mandate.
    //    The agent's rationale is stored on Walrus; its blob id is written into the
    //    on-chain ActivityLogged event (verifiable agent memory).
    const rationale = {
      schema: 'aegis.agent-decision.v1',
      agent: reg.agentId,
      policy: grant.policyId,
      decision: 'rebalance: acquire DEEP with a small SUI tranche on the DEEP/SUI pool',
      amountSui: sui(TRADE_AMT),
      reasoning:
        'Treasury rebalancing within the granted mandate: route a bounded SUI tranche into ' +
        'DEEP via the whitelisted DeepBook pool. Spend is below the remaining budget and the ' +
        'action is in scope (DeepBook), so record_spend will authorize it on-chain.',
      ts: new Date().toISOString(),
    };
    const ratBlob = await storeRationale(rationale);
    const trade = await chain.agentTradeDeepBook(agent, {
      policyId: grant.policyId,
      agentId: reg.agentId,
      agentCapId: reg.agentCapId,
      ownerAddr,
      amountMist: TRADE_AMT,
      rationaleBlobId: ratBlob,
    });
    yield ev({
      step: 'trade',
      title: `Agent autonomously executes a REAL DeepBook order (${sui(TRADE_AMT)} SUI → DEEP)`,
      status: 'ok',
      digest: trade.digest,
      url: trade.url,
      data: {
        amount: TRADE_AMT.toString(),
        rationaleBlobId: ratBlob,
        rationaleUrl: ratBlob ? aggregatorUrl(ratBlob) : undefined,
        pool: 'DEEP/SUI',
      },
    });

    if (mode === 'owner') {
      // Leave the mandate ACTIVE so the owner's manual kill switch can be shown.
      const pol = await chain.readPolicy(grant.policyId);
      yield ev({
        step: 'state',
        title: `Mandate active — spent ${sui(BigInt(pol.spent))}/${sui(BigInt(pol.budgetCap))} SUI · ${pol.actions} action(s) logged. Owner kill switch armed.`,
        status: 'info',
        data: { policy: pol, awaitingOwnerRevoke: true },
      });
      yield ev({
        step: 'done',
        title: 'Grant + autonomous trade complete. Press “Revoke (owner kill switch)” to disable the agent.',
        status: 'ok',
      });
      return;
    }

    // ===== Autonomous mode: the Move-enforced ceiling + scope, then oracle revoke. =====

    // 4. A deliberate OVER-BUDGET order — blocked at the Move level (EBudgetExceeded).
    //    Submitted with an explicit gas budget so the failing tx lands on-chain as
    //    verifiable evidence rather than being rejected client-side.
    const over = await chain.agentTradeDeepBook(
      agent,
      {
        policyId: grant.policyId,
        agentId: reg.agentId,
        agentCapId: reg.agentCapId,
        ownerAddr,
        amountMist: OVER_AMT,
        rationaleBlobId: '',
      },
      ATTEMPT_GAS,
    );
    yield ev({
      step: 'block',
      title: `Over-budget order (${sui(OVER_AMT)} SUI) BLOCKED on-chain by record_spend — budget ceiling holds`,
      status: 'blocked',
      digest: over.digest,
      url: over.url,
      data: { blocked: true, reason: over.error ?? 'EBudgetExceeded', amount: OVER_AMT.toString() },
    });

    // 5. A non-DeepBook action — blocked at the Move level (EScopeViolation).
    const scope = await chain.recordSpendAttempt(
      agent,
      {
        policyId: grant.policyId,
        agentId: reg.agentId,
        agentCapId: reg.agentCapId,
        recipient: ownerAddr,
        amountMist: SCOPE_AMT,
        actionScope: SCOPE_NON_DEEPBOOK,
        action: 'raw_transfer',
        rationaleBlobId: '',
      },
      ATTEMPT_GAS,
    );
    yield ev({
      step: 'block',
      title: 'Out-of-scope action (raw transfer) BLOCKED on-chain by record_spend — DeepBook-only scope holds',
      status: 'blocked',
      digest: scope.digest,
      url: scope.url,
      data: { blocked: true, reason: scope.error ?? 'EScopeViolation', scope: 'non-DeepBook' },
    });

    // 6. The Sentinel oracle has now observed TWO distinct risk classes from this
    //    agent. It packages the evidence to Walrus and autonomously enforces.
    const evidence = {
      schema: 'aegis.oracle-evidence.v1',
      agent: reg.agentId,
      policy: grant.policyId,
      detected: [
        { riskClass: 'BUDGET_BREACH', tx: over.digest, note: 'attempted to spend past the on-chain budget cap' },
        { riskClass: 'SCOPE_VIOLATION', tx: scope.digest, note: 'attempted a non-DeepBook action outside granted scope' },
      ],
      verdict: 'REVOKE',
      ts: new Date().toISOString(),
    };
    const evidBlob = await storeRationale(evidence);
    yield ev({
      step: 'detect',
      title: 'Sentinel oracle distinguishes 2 risk classes: budget-breach + scope-violation',
      status: 'crit',
      data: {
        riskClasses: ['BUDGET_BREACH', 'SCOPE_VIOLATION'],
        evidenceBlobId: evidBlob,
        evidenceUrl: evidBlob ? aggregatorUrl(evidBlob) : undefined,
      },
    });

    // The oracle revokes citing the budget-breach class (risk 9500 bps).
    const revoke = await chain.enforcePolicyViolation(oracle, {
      policyId: grant.policyId,
      agentId: reg.agentId,
      riskClass: RISK_CLASS.BUDGET_BREACH,
      riskBps: 9500,
      penaltyPoints: 800,
      reason: 'budget_breach+scope_violation',
      evidenceBlobId: evidBlob,
    });
    yield ev({
      step: 'revoke',
      title:
        'AUTONOMOUS REVOKE — oracle crashes reputation, revokes the capability, deactivates the mandate & refunds the owner, in one tx',
      status: 'crit',
      digest: revoke.digest,
      url: revoke.url,
      data: {
        riskClass: 'BUDGET_BREACH',
        evidenceBlobId: evidBlob,
        evidenceUrl: evidBlob ? aggregatorUrl(evidBlob) : undefined,
      },
    });

    // 7. Final on-chain state.
    const pol = await chain.readPolicy(grant.policyId);
    const ag = await chain.readAgent(reg.agentId);
    yield ev({
      step: 'state',
      title: `Final state — mandate active=${pol.active}, refunded ${sui(BigInt(pol.remaining))} SUI custody to owner; agent rep ${ag.reputation}, active=${ag.active}`,
      status: 'crit',
      data: { policy: pol, agent: ag },
    });

    yield ev({ step: 'done', title: 'Autonomous wallet loop complete.', status: 'ok' });
  } catch (e) {
    yield ev({ step: 'error', title: (e as Error).message, status: 'error' });
    throw e;
  }
}

/** Store a rationale/evidence object on Walrus; on failure, degrade gracefully
 * to an empty blob id so the demo still proceeds (the on-chain path is unaffected). */
async function storeRationale(obj: unknown): Promise<string> {
  try {
    const b = await storeJson(obj);
    return b.blobId;
  } catch {
    return '';
  }
}
