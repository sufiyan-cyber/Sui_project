/** Read-only: print testnet SUI balance for each demo account. */
import { keypairFromPrivkey, client } from '../shared/sui.js';
import { requireEnv } from '../shared/config.js';

const accts: Record<string, string> = {
  'Oracle/deployer': keypairFromPrivkey(requireEnv('ORACLE_PRIVKEY')).getPublicKey().toSuiAddress(),
  'Agent A (requester)': keypairFromPrivkey(requireEnv('AGENT_A_PRIVKEY')).getPublicKey().toSuiAddress(),
  'Agent B (worker)': keypairFromPrivkey(requireEnv('AGENT_B_PRIVKEY')).getPublicKey().toSuiAddress(),
};

for (const [label, addr] of Object.entries(accts)) {
  const b = await client.getBalance({ owner: addr });
  const sui = Number(BigInt(b.totalBalance)) / 1e9;
  console.log(`${label.padEnd(20)} ${addr}  ${sui.toFixed(4)} SUI  (coins: ${b.coinObjectCount})`);
}
