/**
 * Standalone DeepBook swap smoke test (no policy) — proves the testnet pool,
 * the swap_exact_quote_for_base signature, and the zero-DEEP-fee (whitelisted
 * pool) assumption work end-to-end before wiring them into the agent wallet.
 *
 *   npx tsx scripts/deepbook-smoke.ts [amountMist]
 */
import { Transaction } from '@mysten/sui/transactions';
import { client, keypairFromPrivkey, explorerTx } from '../shared/sui.js';
import { requireEnv } from '../shared/config.js';
import { addSuiForDeepSwap, explorerPool } from '../shared/deepbook.js';

const b = keypairFromPrivkey(requireEnv('AGENT_B_PRIVKEY'));
const addr = b.getPublicKey().toSuiAddress();
const amount = BigInt(process.argv[2] ?? '30000000'); // default 0.03 SUI

console.log(`Swapping ${Number(amount) / 1e9} SUI -> DEEP on DEEP_SUI pool`);
console.log(`pool: ${explorerPool}`);

const tx = new Transaction();
const [coin] = tx.splitCoins(tx.gas, [tx.pure.u64(amount)]);
const [deepOut, suiLeftover, deepLeftover] = addSuiForDeepSwap(tx, coin);
tx.transferObjects([deepOut, suiLeftover, deepLeftover], addr);

const res = await client.signAndExecuteTransaction({
  signer: b,
  transaction: tx,
  options: { showEffects: true, showBalanceChanges: true },
});
await client.waitForTransaction({ digest: res.digest });
console.log(`status:  ${res.effects?.status.status} ${res.effects?.status.error ?? ''}`);
console.log(`digest:  ${explorerTx(res.digest)}`);
console.log('balanceChanges:');
for (const c of res.balanceChanges ?? []) {
  console.log(`  ${c.coinType.split('::').pop()}  ${c.amount}`);
}
