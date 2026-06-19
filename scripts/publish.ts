/**
 * Publish (or re-publish) the Aegis Move package to testnet, then rewrite
 * deployment.json with the new package id, OracleCap, and UpgradeCap.
 *
 * Self-contained: it shells out to the Sui CLI only to COMPILE the bytecode
 * (`sui move build --dump-bytecode-as-base64`), then publishes via the TS SDK
 * using the deployer key in .env (ORACLE_PRIVKEY) — so no CLI keystore/config
 * is required. Point at a specific CLI with SUI_BIN (defaults to .suicli/sui.exe).
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Transaction } from '@mysten/sui/transactions';
import type { SuiObjectChange } from '@mysten/sui/client';
import { client, keypairFromPrivkey, explorerTx, explorerObject } from '../shared/sui.js';
import { requireEnv, ROOT, NETWORK } from '../shared/config.js';

const SUI_BIN = process.env.SUI_BIN ?? resolve(ROOT, '.suicli', 'sui.exe');
const MOVE_DIR = resolve(ROOT, 'move');

function build(): { modules: string[]; dependencies: string[] } {
  console.log(`Compiling Move package with ${SUI_BIN} …`);
  const out = execFileSync(
    SUI_BIN,
    ['move', 'build', '--dump-bytecode-as-base64', '--path', MOVE_DIR],
    { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const json = JSON.parse(out);
  return { modules: json.modules, dependencies: json.dependencies };
}

function created(changes: SuiObjectChange[], suffix: string): string | undefined {
  const hit = changes.find(
    (c) => c.type === 'created' && 'objectType' in c && c.objectType.endsWith(suffix),
  ) as Extract<SuiObjectChange, { type: 'created' }> | undefined;
  return hit?.objectId;
}

const deployer = keypairFromPrivkey(requireEnv('ORACLE_PRIVKEY'));
const deployerAddr = deployer.getPublicKey().toSuiAddress();

const bal = Number((await client.getBalance({ owner: deployerAddr })).totalBalance) / 1e9;
console.log(`Deployer ${deployerAddr}  balance ${bal.toFixed(4)} SUI`);

const { modules, dependencies } = build();
console.log(`Built ${modules.length} modules; publishing to ${NETWORK} …`);

const tx = new Transaction();
const [upgradeCap] = tx.publish({ modules, dependencies });
tx.transferObjects([upgradeCap], deployerAddr);

const res = await client.signAndExecuteTransaction({
  signer: deployer,
  transaction: tx,
  options: { showEffects: true, showObjectChanges: true },
});
await client.waitForTransaction({ digest: res.digest });
if (res.effects?.status.status !== 'success') {
  throw new Error(`publish failed: ${res.effects?.status.error}`);
}

const changes = res.objectChanges ?? [];
const published = changes.find((c) => c.type === 'published') as
  | Extract<SuiObjectChange, { type: 'published' }>
  | undefined;
const packageId = published?.packageId;
const oracleCapId = created(changes, '::oracle::OracleCap');
const upgradeCapId = created(changes, '::package::UpgradeCap');
if (!packageId || !oracleCapId || !upgradeCapId) {
  throw new Error(`missing ids: pkg=${packageId} oracleCap=${oracleCapId} upgradeCap=${upgradeCapId}`);
}

const deployment = {
  network: NETWORK,
  packageId,
  oracleCapId,
  upgradeCapId,
  publishDigest: res.digest,
  deployer: deployerAddr,
  modules: ['agent', 'job', 'oracle', 'policy'],
  explorer: {
    package: explorerObject(packageId),
    publishTx: explorerTx(res.digest),
  },
};
writeFileSync(resolve(ROOT, 'deployment.json'), JSON.stringify(deployment, null, 2) + '\n');

console.log('\n=== PUBLISHED ===');
console.log(`packageId   ${packageId}`);
console.log(`oracleCapId ${oracleCapId}`);
console.log(`upgradeCap  ${upgradeCapId}`);
console.log(`publishTx   ${explorerTx(res.digest)}`);
console.log('Wrote deployment.json');
