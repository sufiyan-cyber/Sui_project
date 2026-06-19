/**
 * CLI runner for the Autonomous Agent Wallet demo (Sub-track 2). Usage:
 *   npm run wallet           (autonomous: grant -> real DeepBook order ->
 *                             over-budget blocked -> scope blocked -> oracle revoke)
 *   npm run wallet:owner     (grant + real DeepBook order, then owner manual revoke)
 *
 * Prints the four required sample tx digests for the README.
 */
import { orchestrateWallet, loadWalletRegistry, type WalletMode } from './wallet-orchestrate.js';
import * as chain from '../shared/chain.js';
import { keypairFromPrivkey } from '../shared/sui.js';
import { requireEnv } from '../shared/config.js';

const mode = (process.argv[2] as WalletMode) || 'autonomous';
if (mode !== 'autonomous' && mode !== 'owner') {
  console.error('usage: tsx scripts/wallet-demo.ts <autonomous|owner>');
  process.exit(1);
}

console.log(`\n  AEGIS — Autonomous Agent Wallet · ${mode.toUpperCase()} run\n  ${'='.repeat(48)}`);

const digests: Record<string, string> = {};
for await (const e of orchestrateWallet(mode)) {
  const tag =
    e.status === 'crit' ? '🔴' : e.status === 'blocked' ? '🛑' : e.status === 'error' ? '✖' : '•';
  console.log(`\n${tag} [${e.step}] ${e.title}`);
  if (e.url) console.log(`   tx: ${e.url}`);
  if (e.data?.rationaleUrl) console.log(`   rationale (Walrus): ${e.data.rationaleUrl}`);
  if (e.data?.evidenceUrl) console.log(`   evidence (Walrus):  ${e.data.evidenceUrl}`);
  if (e.step === 'trade' && e.digest) digests['real DeepBook order'] = e.url!;
  if (e.step === 'block' && e.digest && !digests['blocked over-budget']) digests['blocked over-budget'] = e.url!;
  if (e.step === 'revoke' && e.digest) digests['autonomous revocation'] = e.url!;
}

// In owner mode, perform the owner's manual revoke to capture that digest too.
if (mode === 'owner') {
  const reg = loadWalletRegistry();
  const latest = reg.policies.find((p) => p.mode === 'owner');
  if (latest) {
    const owner = keypairFromPrivkey(requireEnv('AGENT_A_PRIVKEY'));
    const r = await chain.revokePolicy(owner, latest.policyId);
    console.log(`\n🟠 [revoke] Owner manual revoke (kill switch)`);
    console.log(`   tx: ${r.url}`);
    digests['owner manual revocation'] = r.url;
  }
}

console.log('\n=== SAMPLE TX DIGESTS ===');
for (const [k, v] of Object.entries(digests)) console.log(`  ${k.padEnd(24)} ${v}`);
console.log('\nDone.\n');
