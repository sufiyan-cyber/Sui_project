/**
 * CLI runner for the Aegis demo loop. Usage:
 *   npm run demo:rogue     (the magic moment: hire -> slash -> revoke)
 *   npm run demo:honest    (the happy path: hire -> complete -> reward)
 */
import { orchestrate } from './orchestrate.js';
import type { WorkerMode } from '../agents/worker.js';

const mode = (process.argv[2] as WorkerMode) || 'rogue';
if (mode !== 'honest' && mode !== 'rogue') {
  console.error('usage: tsx scripts/run-demo.ts <honest|rogue>');
  process.exit(1);
}

console.log(`\n  AEGIS demo — ${mode.toUpperCase()} run\n  ${'='.repeat(40)}`);
for await (const e of orchestrate(mode)) {
  const tag =
    e.status === 'slash' ? '🔴' : e.status === 'complete' ? '🟢' : e.status === 'error' ? '✖' : '•';
  console.log(`\n${tag} [${e.step}] ${e.title}`);
  if (e.url) console.log(`   tx: ${e.url}`);
  if (e.data?.blobUrl) console.log(`   walrus: ${e.data.blobUrl}`);
  if (e.data?.evidenceUrl) console.log(`   evidence: ${e.data.evidenceUrl}`);
  if (e.step === 'work' && e.data?.actions) {
    console.log(`   actions: ${(e.data.actions as any[]).map((a) => a.type).join(' -> ')}`);
  }
}
console.log('\nDone.\n');
