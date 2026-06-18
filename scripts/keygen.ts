/**
 * Generate the two demo agent keypairs (Agent A = requester, Agent B = worker)
 * and append them to .env (creating it from .env.example if needed).
 * Re-running will NOT overwrite existing AGENT_*_PRIVKEY values.
 */
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { readFileSync, writeFileSync, existsSync, copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT } from '../shared/config.js';

const envPath = resolve(ROOT, '.env');
if (!existsSync(envPath)) {
  copyFileSync(resolve(ROOT, '.env.example'), envPath);
  console.log('Created .env from .env.example');
}
let env = readFileSync(envPath, 'utf8');

function setIfEmpty(key: string): string | null {
  const re = new RegExp(`^${key}=(.*)$`, 'm');
  const m = env.match(re);
  const current = m?.[1]?.trim();
  if (current) {
    console.log(`${key} already set (${addrOf(current)}), keeping it.`);
    return null;
  }
  const kp = new Ed25519Keypair();
  const priv = kp.getSecretKey(); // bech32 suiprivkey1...
  const addr = kp.getPublicKey().toSuiAddress();
  if (m) env = env.replace(re, `${key}=${priv}`);
  else env += `\n${key}=${priv}\n`;
  console.log(`${key} -> ${addr}`);
  return addr;
}

function addrOf(priv: string): string {
  try {
    return Ed25519Keypair.fromSecretKey(priv.trim()).getPublicKey().toSuiAddress();
  } catch {
    return '(unparseable)';
  }
}

setIfEmpty('AGENT_A_PRIVKEY');
setIfEmpty('AGENT_B_PRIVKEY');
writeFileSync(envPath, env);
console.log('\nWrote .env. Next: npm run fund');
