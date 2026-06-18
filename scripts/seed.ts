/**
 * Seed the demo board from a clean clone: runs one honest loop (an agent that
 * builds reputation) and one rogue loop (an agent that gets slashed + revoked),
 * so the dashboard isn't empty before a live demo. All real testnet activity.
 */
import { orchestrate } from './orchestrate.js';

for (const mode of ['honest', 'rogue'] as const) {
  console.log(`\n=== seeding ${mode} ===`);
  for await (const e of orchestrate(mode)) {
    const tag = e.status === 'slash' ? '🔴' : e.status === 'complete' ? '🟢' : '•';
    console.log(`${tag} [${e.step}] ${e.title}${e.url ? `  ${e.url}` : ''}`);
  }
}
console.log('\nSeed complete. Start the server (npm run server) and web (cd web && npm run dev).');
