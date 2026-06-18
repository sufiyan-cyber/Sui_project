import { SuiClient, getFullnodeUrl } from '@mysten/sui/client';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { NETWORK } from './config.js';

export const client = new SuiClient({ url: getFullnodeUrl(NETWORK) });

/** Build an Ed25519 keypair from a bech32 `suiprivkey1...` string. */
export function keypairFromPrivkey(privkey: string): Ed25519Keypair {
  return Ed25519Keypair.fromSecretKey(privkey.trim());
}

export function explorerTx(digest: string): string {
  return `https://suiscan.xyz/${NETWORK}/tx/${digest}`;
}

export function explorerObject(id: string): string {
  return `https://suiscan.xyz/${NETWORK}/object/${id}`;
}

export const MIST_PER_SUI = 1_000_000_000n;

export function sui(n: number): bigint {
  return BigInt(Math.round(n * 1e9));
}
