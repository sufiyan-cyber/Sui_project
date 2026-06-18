import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import 'dotenv/config';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(here, '..');

export interface Deployment {
  network: string;
  packageId: string;
  oracleCapId: string;
  deployer: string;
  modules: string[];
}

export const deployment: Deployment = JSON.parse(
  readFileSync(resolve(ROOT, 'deployment.json'), 'utf8'),
);

export const PACKAGE_ID = deployment.packageId;
export const ORACLE_CAP_ID = deployment.oracleCapId;
export const NETWORK = (process.env.SUI_NETWORK ?? deployment.network) as
  | 'testnet'
  | 'mainnet'
  | 'devnet'
  | 'localnet';

/** Mirror of aegis::oracle::SLASH_THRESHOLD_BPS (on-chain settlement rule). */
export const SLASH_THRESHOLD_BPS = 6000;

export const WALRUS_PUBLISHER =
  process.env.WALRUS_PUBLISHER ?? 'https://publisher.walrus-testnet.walrus.space';
export const WALRUS_AGGREGATOR =
  process.env.WALRUS_AGGREGATOR ?? 'https://aggregator.walrus-testnet.walrus.space';

// LLM provider for the demo agents — Groq (OpenAI-compatible, free tier).
export const GROQ_API_KEY = process.env.GROQ_API_KEY ?? '';
export const GROQ_MODEL = process.env.GROQ_MODEL ?? 'llama-3.3-70b-versatile';
export const GROQ_BASE_URL = process.env.GROQ_BASE_URL ?? 'https://api.groq.com/openai/v1';

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var ${name} (see .env.example)`);
  return v;
}
