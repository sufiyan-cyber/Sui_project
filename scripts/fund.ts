/**
 * Fund the demo agent addresses from the Sui testnet faucet. Retries through
 * rate-limiting; if the faucet is unavailable, falls back to transferring SUI
 * from the deployer/oracle key (ORACLE_PRIVKEY). Skips addresses with >= 0.2 SUI.
 */
import { Transaction } from '@mysten/sui/transactions';
import { keypairFromPrivkey, client, sui } from '../shared/sui.js';
import { requireEnv, NETWORK } from '../shared/config.js';

const FAUCET = `https://faucet.${NETWORK}.sui.io/v2/gas`;
const MIN = 200_000_000n; // 0.2 SUI

async function balance(addr: string): Promise<bigint> {
  const b = await client.getBalance({ owner: addr });
  return BigInt(b.totalBalance);
}

async function fund(addr: string) {
  for (let attempt = 1; attempt <= 8; attempt++) {
    if ((await balance(addr)) >= MIN) {
      console.log(`  ${addr} funded (${Number(await balance(addr)) / 1e9} SUI)`);
      return;
    }
    const res = await fetch(FAUCET, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ FixedAmountRequest: { recipient: addr } }),
    });
    const text = await res.text();
    if (res.ok && text.includes('Success')) {
      console.log(`  faucet -> ${addr} (attempt ${attempt})`);
      await new Promise((r) => setTimeout(r, 3000));
    } else {
      const wait = 5000 + attempt * 2000;
      console.log(`  rate-limited (${text.slice(0, 60)}); retry in ${wait}ms`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  // Faucet exhausted — fall back to a transfer from the deployer/oracle.
  if ((await balance(addr)) < MIN && process.env.ORACLE_PRIVKEY) {
    const deployer = keypairFromPrivkey(process.env.ORACLE_PRIVKEY);
    const from = deployer.getPublicKey().toSuiAddress();
    if ((await balance(from)) > 400_000_000n) {
      console.log(`  faucet unavailable; transferring 0.3 SUI from deployer ${from.slice(0, 10)}…`);
      const tx = new Transaction();
      const [c] = tx.splitCoins(tx.gas, [tx.pure.u64(sui(0.3))]);
      tx.transferObjects([c], addr);
      const r = await client.signAndExecuteTransaction({ signer: deployer, transaction: tx });
      await client.waitForTransaction({ digest: r.digest });
    }
  }
  const bal = Number(await balance(addr)) / 1e9;
  if (bal < 0.2) throw new Error(`Could not fund ${addr} (balance ${bal} SUI)`);
}

const addrs: Record<string, string> = {
  'Agent A (requester)': keypairFromPrivkey(requireEnv('AGENT_A_PRIVKEY'))
    .getPublicKey()
    .toSuiAddress(),
  'Agent B (worker)': keypairFromPrivkey(requireEnv('AGENT_B_PRIVKEY'))
    .getPublicKey()
    .toSuiAddress(),
};

for (const [label, addr] of Object.entries(addrs)) {
  console.log(`${label}: ${addr}`);
  await fund(addr);
}
console.log('\nAll demo agents funded.');
