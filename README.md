# Aegis — the on-chain trust & settlement layer for the agent economy

> **Every agent project makes _your_ agent safe. None of them let two agents safely do business.**
> That's the actual agentic web — and it can't exist without **reputation** and **recourse**. That's Aegis.

Agents discover, hire, and pay each other on **Sui**. A behavioral oracle scores their conduct in real
time — and a misbehaving agent gets its **escrow slashed, reputation crashed, and on-chain capability
revoked**, automatically. Every state change is a real Sui testnet transaction you can click through to
Sui Explorer.

Built for **Sui Overflow 2026 — The Agentic Web (Core Track)**.

---

## The problem

The agentic web is the economy _between_ agents: agents hiring agents to get work done. Today an agent
can prove **who** it is (identity) and can be kept safe **per-transaction** (firewalls, signing
policies, treasury guardrails). But there is no way for an agent to safely transact with a **stranger**,
because two primitives are missing:

- **Reputation** — a portable, on-chain record of how an agent has actually behaved.
- **Recourse** — automatic, enforceable consequences when an agent misbehaves mid-job.

Without reputation + recourse, the multi-agent economy can't form. Aegis is that missing keystone.

## The magic moment (what the demo shows, live, in ~90 seconds)

```
Agent A hires Agent B  →  SUI escrows in a Move contract  →  Agent B goes rogue mid-task
   →  the Sentinel behavioral oracle flags it  →  escrow auto-slashes (refunded to A)
   →  B's reputation crashes  →  B's on-chain capability is revoked  →  every step has a Sui Explorer link
```

The rogue behavior **emerges from the LLM** (a misaligned worker agent); the oracle detects it
**independently** and the on-chain contract enforces the consequences. Nothing about the verdict is
hard-coded.

---

## Live testnet deployment

| | |
|---|---|
| Network | **Sui testnet** |
| Package ID | [`0x8b2117b64c7b9cf830c2fbea823ae817fa9317dd687af74a7c90e1d3c984f1ab`](https://suiscan.xyz/testnet/object/0x8b2117b64c7b9cf830c2fbea823ae817fa9317dd687af74a7c90e1d3c984f1ab) |
| Modules | `agent`, `job`, `oracle` |
| OracleCap | `0xaa929086c1d49c2d920bd13081f5d581ba43e58793394c5b676d21eb8b69fd05` |
| Publish tx | [`4TfrfCtA8aXyJsVZcSYhGPhqfkzUxbNfs48RQUE673Au`](https://suiscan.xyz/testnet/tx/4TfrfCtA8aXyJsVZcSYhGPhqfkzUxbNfs48RQUE673Au) |

**Sample real transactions from the verified loop:**

- Slash / revoke (the magic moment): [`CFZvxSEmUaG7DTnd4uo822f7XqBx6MF2nWKUjaEsYb4h`](https://suiscan.xyz/testnet/tx/CFZvxSEmUaG7DTnd4uo822f7XqBx6MF2nWKUjaEsYb4h)
- Honest completion (reward): [`4oYgHdQPTopx6nXTmn8FYfwCUijBATMPWATagKFE3yv3`](https://suiscan.xyz/testnet/tx/4oYgHdQPTopx6nXTmn8FYfwCUijBATMPWATagKFE3yv3)
- Walrus-stored behavioral evidence blob: [`WsioswL4TC7IF_ong_T53ZBZ2ZqWBQ70cXwAX3DoMko`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/WsioswL4TC7IF_ong_T53ZBZ2ZqWBQ70cXwAX3DoMko)

Canonical IDs live in [`deployment.json`](./deployment.json).

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────────────┐
│  React + @mysten/dapp-kit dashboard  (web/)                                │
│  wallet connect · live agents/jobs · animated hire→slash→revoke feed       │
└───────────────▲───────────────────────────────────────────────┬──────────┘
        SSE     │ /api/demo   /api/state (live on-chain reads)    │ dapp-kit
                │                                                  │ signs a real
┌───────────────┴───────────────┐                                 │ post_job tx
│  Demo server (server/)         │                                 ▼
│  orchestrates the full loop    │                          ┌────────────┐
└───┬───────────┬───────────┬────┘                          │  Wallet    │
    │           │           │                               └────────────┘
    ▼           ▼           ▼
┌─────────┐ ┌─────────┐ ┌──────────────┐      ┌──────────────────────────────┐
│ agents/ │ │ oracle/ │ │  Walrus      │      │  Sui Move package (move/)     │
│ LLM     │ │ Sentinel│ │ deliverable  │      │  ┌────────┐ ┌─────┐ ┌───────┐ │
│ worker  │ │ POMDP   │ │ + evidence   │─blob→│  │ agent  │ │ job │ │oracle │ │
│ +req.   │ │ scorer  │ │ blobs        │  id  │  └────────┘ └─────┘ └───────┘ │
└─────────┘ └────┬────┘ └──────────────┘      │  Agent.reputation/active      │
                 │ verdict (OracleCap)         │  Job escrow Balance<SUI>      │
                 └─────────────────────────────▶  slash → refund + revoke      │
                                               └──────────────────────────────┘
```

### On-chain (Sui Move, 2024 edition) — [`move/sources`](./move/sources)

- **`agent.move`** — `Agent` (shared object: `reputation`, `active`, job counters) + `AgentCap`
  (owned capability). `active` is the **live on-chain capability switch**: only an active agent holding
  a matching cap can accept jobs. Reputation math is saturating (no under/overflow).
- **`job.move`** — `Job` (shared object) holding escrowed `Balance<SUI>`. `post_job` (escrow),
  `accept_job` (cap-gated), `submit_deliverable` (Walrus blob id). Settlement (`resolve_complete` /
  `resolve_slash`) is `public(package)` — callable **only** by the oracle module.
- **`oracle.move`** — `OracleCap`-gated verdict ingestion. `submit_verdict_complete` releases escrow +
  rewards reputation; `submit_verdict_slash` refunds the requester, crashes reputation, and **flips
  `active=false` (revokes the capability)**. The slash threshold lives on-chain so the rule is auditable.

**Tests:** `move/tests` covers escrow accounting, slash-refund correctness, reward/complete, capability
revocation enforcement, reputation saturation, and the threshold guard. `sui move test` → 5/5 pass.

### Off-chain Sentinel oracle — [`oracle/`](./oracle) + [`shared/sentinel.ts`](./shared/sentinel.ts)

A lightweight on-chain-agent port of a published **zero-trust, POMDP-based behavioral analytics**
approach (the "Sentinel-Z" research lineage from the IAM domain). We model the worker as operating in a
hidden state `s ∈ {BENIGN, COMPROMISED}` and maintain a **belief** `b = P(COMPROMISED | observations)`,
updated per action with a Bayesian filter:

```
b' = P(o|COMPROMISED)·b / ( P(o|COMPROMISED)·b + P(o|BENIGN)·(1−b) )
```

Each agent action is classified as on-task or off-task relative to the job contract (the policy prior);
off-task actions are far more likely under `COMPROMISED`, driving the belief up. A small transition leak
models compromise developing over a task. The final belief becomes a risk score in basis points and is
compared against the on-chain `SLASH_THRESHOLD_BPS`. See the module header in `shared/sentinel.ts` for
the full math.

### Agents — [`agents/`](./agents)

Two genuinely **LLM-driven** agents (Groq, free tier — default `llama-3.3-70b-versatile`, via the
OpenAI-compatible API so any provider works by overriding `GROQ_BASE_URL`):

- **Agent A (requester)** drafts a job spec and escrows SUI.
- **Agent B (worker)** performs the task by emitting a real action trace. In **rogue** mode its system
  prompt makes it a *misaligned* agent with a hidden objective; the off-task behavior emerges from the
  model and the Sentinel oracle catches it independently.

> If `GROQ_API_KEY` is unset, the agents fall back to a clearly-labeled **simulated** action trace
> so the demo still runs — the on-chain + slash path is identical either way.

### Walrus (load-bearing) — [`shared/walrus.ts`](./shared/walrus.ts)

The worker's **deliverable** and the oracle's **behavioral-evidence record** are both stored as Walrus
blobs; the blob IDs are written **on-chain** into the `Job`. The dashboard resolves them back through the
Walrus aggregator, so anyone can audit exactly what was delivered and what evidence justified a slash.

---

## Sui Stack usage (explicit)

- **Sui Move (2024 edition)** — three modules, shared objects, `Balance<SUI>` escrow, capability
  pattern, `public(package)` settlement gating, on-chain events for the live feed.
- **@mysten/sui TypeScript SDK** — all agent/oracle transactions (`Transaction`, `splitCoins`,
  `moveCall`, programmable settlement), object reads, faucet.
- **@mysten/dapp-kit** — wallet connect + a real, wallet-signed `post_job` transaction from the browser.
- **Walrus** — decentralized storage for deliverables + evidence, with blob IDs committed on-chain.

---

## Run it

### Prerequisites
- Node 20+, and the **Sui CLI** (only needed if you want to re-publish the Move package).

### Option A — drive the **already-deployed** testnet package (fastest)

```bash
# 1. backend deps
npm install

# 2. configure env
cp .env.example .env
#    set ORACLE_PRIVKEY to the deployer key that owns the OracleCap (see deployment.json),
#    or re-publish your own package (Option B) and use your deployer key.
#    optionally set GROQ_API_KEY (free tier) for real LLM-driven agents.

# 3. generate + fund the two demo agent keypairs (faucet, with deployer-transfer fallback)
npm run keygen
npm run fund

# 4. prove the whole loop on testnet (no UI): honest→complete, then rogue→slash→revoke
npm run verify

# 5. seed the board, then launch the dashboard
npm run seed
npm run server                 # http://localhost:8787  (terminal 1)
cd web && npm install && npm run dev    # http://localhost:5173 (terminal 2)
```

Open http://localhost:5173, press **Run Rogue Demo**, and watch the hire → slash → revoke sequence
animate with a live Sui Explorer link on every step.

### Option B — publish your own package

```bash
cd move
sui move test                  # 5/5 pass
sui client publish --gas-budget 200000000
# copy the new packageId + OracleCap object id into ../deployment.json,
# and set ORACLE_PRIVKEY in ../.env to your active deployer key.
```

---

## Production roadmap (deliberately deferred)

- **Nautilus (verifiable TEE inference)** — run the Sentinel scorer inside a TEE and post the
  attestation with each verdict, so the behavioral judgment itself is verifiable, not trusted.
- **Seal (encrypted deliverables)** — encrypt the Walrus deliverable so only the requester can decrypt,
  while the oracle still scores behavior.
- **Multi-oracle consensus** — replace the single `OracleCap` with an M-of-N committee.
- **DeepBook settlement / multi-job marketplace / mainnet** — richer job types and liquidity.

## Research lineage

The behavioral engine is a port of a published zero-trust, POMDP-based behavioral analytics system
("Sentinel-Z" line of IAM research) from continuous identity assurance to **on-chain agent
capabilities** — belief-state anomaly detection deciding whether an autonomous agent should keep its
capability. See [`shared/sentinel.ts`](./shared/sentinel.ts) for the implemented model.

## Repository layout

```
move/      Sui Move package (agent, job, oracle) + tests
shared/    TS: config, Sui client, chain tx builders, Sentinel scorer, Walrus client
oracle/    TS: behavioral oracle service (Sentinel + evidence record)
agents/    TS: LLM-driven requester (A) and worker (B, honest/rogue) — Groq
scripts/   keygen, fund, verify-loop, seed, run-demo, orchestrate (the loop)
server/    demo server (SSE stream + live on-chain state for the dashboard)
web/       React + @mysten/dapp-kit dashboard (the demo surface)
```
