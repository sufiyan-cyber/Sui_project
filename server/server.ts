/**
 * Aegis demo server. Bridges the browser dashboard to the on-chain loop:
 *   GET  /api/config            -> deployment + demo addresses
 *   GET  /api/state             -> live on-chain views of tracked agents & jobs
 *   GET  /api/demo?mode=rogue   -> Server-Sent Events stream of the demo loop
 *
 * The browser also talks to Sui directly via dapp-kit; this server exists only
 * because the demo agents + oracle need server-held keypairs, an LLM, and Walrus.
 * Every settlement it triggers is a real testnet transaction.
 */
import { createServer } from 'node:http';
import { keypairFromPrivkey, explorerObject } from '../shared/sui.js';
import { deployment, requireEnv, NETWORK, WALRUS_AGGREGATOR } from '../shared/config.js';
import * as chain from '../shared/chain.js';
import { orchestrate, loadRegistry } from '../scripts/orchestrate.js';
import {
  orchestrateWallet,
  loadWalletRegistry,
  type WalletMode,
} from '../scripts/wallet-orchestrate.js';
import type { WorkerMode } from '../agents/worker.js';

const PORT = Number(process.env.PORT ?? 8787);

function addr(env: string): string {
  return keypairFromPrivkey(requireEnv(env)).getPublicKey().toSuiAddress();
}

const CONFIG = {
  network: NETWORK,
  packageId: deployment.packageId,
  oracleCapId: deployment.oracleCapId,
  walrusAggregator: WALRUS_AGGREGATOR,
  explorerBase: `https://suiscan.xyz/${NETWORK}`,
  addresses: {
    oracle: addr('ORACLE_PRIVKEY'),
    requester: addr('AGENT_A_PRIVKEY'),
    worker: addr('AGENT_B_PRIVKEY'),
  },
};

function cors(res: import('node:http').ServerResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

async function getState() {
  const { agentIds, jobIds } = loadRegistry();
  const agents = await Promise.all(
    agentIds.slice(0, 12).map(async (id) => {
      try {
        const a = await chain.readAgent(id);
        return { ...a, url: explorerObject(id) };
      } catch {
        return null;
      }
    }),
  );
  const jobs = await Promise.all(
    jobIds.slice(0, 12).map(async (id) => {
      try {
        const j = await chain.readJob(id);
        return { ...j, statusLabel: chain.STATUS[j.status], url: explorerObject(id) };
      } catch {
        return null;
      }
    }),
  );
  return { agents: agents.filter(Boolean), jobs: jobs.filter(Boolean) };
}

// ===== Autonomous Agent Wallet (Sub-track 2) =====

/** Latest mandate (policy) + the on-chain activity log feed for the dashboard. */
async function getWalletState() {
  const { policies } = loadWalletRegistry();
  const latest = policies[0] ?? null;
  let policy = null;
  if (latest) {
    try {
      policy = await chain.readPolicy(latest.policyId);
    } catch {
      policy = null;
    }
  }
  let activity: Awaited<ReturnType<typeof chain.queryActivityLog>> = [];
  try {
    activity = await chain.queryActivityLog(undefined, 25);
  } catch {
    activity = [];
  }
  return { policy, activity, policyCount: policies.length };
}

/** Owner manual kill switch: revoke the most recent ACTIVE mandate as its owner. */
async function ownerRevokeLatest() {
  const { policies } = loadWalletRegistry();
  for (const p of policies) {
    try {
      const view = await chain.readPolicy(p.policyId);
      if (view.active) {
        const owner = keypairFromPrivkey(requireEnv('AGENT_A_PRIVKEY'));
        const r = await chain.revokePolicy(owner, p.policyId);
        return { ok: true, policyId: p.policyId, digest: r.digest, url: r.url };
      }
    } catch {
      /* skip unreadable */
    }
  }
  return { ok: false, error: 'no active mandate to revoke' };
}

const server = createServer(async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

  try {
    if (url.pathname === '/api/config') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(CONFIG));
      return;
    }

    if (url.pathname === '/api/state') {
      const state = await getState();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(state));
      return;
    }

    if (url.pathname === '/api/demo') {
      const mode = (url.searchParams.get('mode') as WorkerMode) || 'rogue';
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      try {
        for await (const e of orchestrate(mode)) {
          res.write(`data: ${JSON.stringify(e)}\n\n`);
        }
      } catch (err) {
        res.write(`data: ${JSON.stringify({ step: 'error', status: 'error', title: (err as Error).message, ts: Date.now() })}\n\n`);
      }
      res.write('event: end\ndata: {}\n\n');
      res.end();
      return;
    }

    // ===== Autonomous Agent Wallet routes (Sub-track 2) =====
    if (url.pathname === '/api/wallet/state') {
      const state = await getWalletState();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(state));
      return;
    }

    if (url.pathname === '/api/wallet/revoke') {
      const r = await ownerRevokeLatest();
      res.writeHead(r.ok ? 200 : 409, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(r));
      return;
    }

    if (url.pathname === '/api/wallet/demo') {
      const mode = (url.searchParams.get('mode') as WalletMode) || 'autonomous';
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      try {
        for await (const e of orchestrateWallet(mode)) {
          res.write(`data: ${JSON.stringify(e)}\n\n`);
        }
      } catch (err) {
        res.write(
          `data: ${JSON.stringify({ step: 'error', status: 'error', title: (err as Error).message, ts: Date.now() })}\n\n`,
        );
      }
      res.write('event: end\ndata: {}\n\n');
      res.end();
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found' }));
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: (err as Error).message }));
  }
});

server.listen(PORT, () => {
  console.log(`Aegis demo server on http://localhost:${PORT}`);
  console.log(`  oracle:    ${CONFIG.addresses.oracle}`);
  console.log(`  requester: ${CONFIG.addresses.requester}`);
  console.log(`  worker:    ${CONFIG.addresses.worker}`);
});
