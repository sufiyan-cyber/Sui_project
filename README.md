# Aegis — the on-chain trust & settlement layer for the agent economy

> **Every agent project makes _your_ agent safe. None of them let two agents safely do business.**
> That's the actual agentic web — and it can't exist without **reputation** and **recourse**. That's Aegis.

Agents discover, hire, and pay each other on **Sui**. A behavioral oracle scores their conduct in real
time — and a misbehaving agent gets its **escrow slashed, reputation crashed, and on-chain capability
revoked**, automatically. Every state change is a real Sui testnet transaction you can click through to
Sui Explorer.

Built for **Sui Overflow 2026 — The Agentic Web**: the trust/recourse layer (Core Track) **and** a
fully Move-enforced **Autonomous Agent Wallet (Sub-track 2)** — see the
[dedicated section below](#sui-overflow-2026--agentic-web-sub-track-2-autonomous-agent-wallet).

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
| Package ID | [`0x7d4e51291d412c0792d6c9ddfeb445530187466a47c56528e07f519a4ed2b08c`](https://suiscan.xyz/testnet/object/0x7d4e51291d412c0792d6c9ddfeb445530187466a47c56528e07f519a4ed2b08c) |
| Modules | `agent`, `job`, `oracle`, **`policy`** |
| OracleCap | `0x425a755990f3313e2a6e9789ef4b7772eaffe5f2656dbb9cebf72a8550264dc0` |
| Publish tx | [`G5sgpe6oCo8QLgwLPKbzCiqXw7xc4USsQfEAjbHjjpmy`](https://suiscan.xyz/testnet/tx/G5sgpe6oCo8QLgwLPKbzCiqXw7xc4USsQfEAjbHjjpmy) |

**Sample real transactions — Autonomous Agent Wallet (Sub-track 2):**

- Real **DeepBook order** placed autonomously by the agent within its mandate: [`GukkBsG1LZ7h2HEPbp3XECqbDidXYjNSJ2oiTb8348Ru`](https://suiscan.xyz/testnet/tx/GukkBsG1LZ7h2HEPbp3XECqbDidXYjNSJ2oiTb8348Ru)
- **Over-budget attempt BLOCKED** on-chain by `record_spend` (Move abort, landed as evidence): [`CeTxzdqB8gTPoYBmkX4FYEMwF4ykDGQeQPPWPST9xe2M`](https://suiscan.xyz/testnet/tx/CeTxzdqB8gTPoYBmkX4FYEMwF4ykDGQeQPPWPST9xe2M)
- **Out-of-scope attempt BLOCKED** on-chain (DeepBook-only scope held): [`BiAinLDQi7Yf6d4hstQ9oGY4XgZCfVLRz6atkR1hyXaJ`](https://suiscan.xyz/testnet/tx/BiAinLDQi7Yf6d4hstQ9oGY4XgZCfVLRz6atkR1hyXaJ)
- **Autonomous oracle revocation** (rep crash + capability revoke + mandate deactivate + owner refund, one tx): [`XTM9eFvmV33dreqLjjC6GHggoHo4EiiXyHzPCTkDgw7`](https://suiscan.xyz/testnet/tx/XTM9eFvmV33dreqLjjC6GHggoHo4EiiXyHzPCTkDgw7)
- **Owner manual revocation** (the always-available kill switch): [`82pDohcfzyk6SznFd6DWfRDZFnt48BM9UsNb4rPjjTY4`](https://suiscan.xyz/testnet/tx/82pDohcfzyk6SznFd6DWfRDZFnt48BM9UsNb4rPjjTY4)

**Sample real transactions — agent-economy loop (Core Track):**

- Slash / revoke (the magic moment): [`CFZvxSEmUaG7DTnd4uo822f7XqBx6MF2nWKUjaEsYb4h`](https://suiscan.xyz/testnet/tx/CFZvxSEmUaG7DTnd4uo822f7XqBx6MF2nWKUjaEsYb4h)
- Walrus-stored behavioral evidence blob: [`WsioswL4TC7IF_ong_T53ZBZ2ZqWBQ70cXwAX3DoMko`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/WsioswL4TC7IF_ong_T53ZBZ2ZqWBQ70cXwAX3DoMko)

Canonical IDs live in [`deployment.json`](./deployment.json). DeepBook DEEP/SUI pool: [`0x48c9…ae9f`](https://suiscan.xyz/testnet/object/0x48c95963e9eac37a316b7ae04a0deb761bcdcc2b67912374d6036e7f0e9bae9f).

---

## Sui Overflow 2026 — Agentic Web, Sub-track 2: **Autonomous Agent Wallet**

> **Aegis is the only autonomous agent wallet that revokes itself the moment the agent misbehaves —
> not when the owner finally notices.** The behavioral-oracle auto-revocation (Aegis' existing
> differentiator) is layered on top of a fully compliant, Move-enforced agent wallet.

### Who this is for / Why it matters

A DAO or fund wants to delegate **routine treasury operations** — e.g. DeepBook rebalancing — to an
AI agent, but **cannot hand over the keys**. Today the choice is bad either way: give the agent a hot
wallet (unbounded blast radius if it's prompt-injected, jailbroken, or simply wrong), or keep a human
in the loop on every trade (defeats the point of autonomy).

Aegis makes the safe option the easy one. The owner mints an **`AgentPolicy`** — a Move object that
grants the agent a **capped budget, a protocol scope (DeepBook only), and a hard expiry**, with the
funds *custodied inside the policy*. The agent trades autonomously, but **every spend is gated in Move**:
it physically cannot exceed the cap, touch a non-DeepBook protocol, or act past expiry. And because
Aegis already runs a behavioral oracle, the mandate is revoked **the instant** the agent attempts to
breach it — not at the end of a billing cycle. The owner also keeps a manual kill switch.

### Why Sui specifically (the primitives are load-bearing)

- **Move object + custody = an unforgeable budget.** The budget isn't a number in a database the
  frontend checks — it's `Balance<SUI>` held *inside* the `AgentPolicy`, and the **only** way to get a
  spendable coin out is `record_spend`, which aborts on a budget/scope/expiry/capability violation.
  The ceiling cannot be bypassed because there is no other code path to the money. ([`policy.move`](./move/sources/policy.move))
- **PTBs make enforcement and execution atomic.** The agent's trade is one programmable transaction
  block: `policy::record_spend` (budget-checked) → its output `Coin<SUI>` flows straight into
  `deepbook::pool::swap_exact_quote_for_base`. If the budget check aborts, the DeepBook order never
  happens — there's no window where an over-budget spend is "in flight". ([`shared/chain.ts`](./shared/chain.ts) `agentTradeDeepBook`)
- **DeepBook is the real venue.** The agent places genuine on-chain orders on the testnet DEEP/SUI
  pool — not a mock. ([`shared/deepbook.ts`](./shared/deepbook.ts))
- **Capability pattern = instant, on-chain revocation.** Revoking flips `active=false` on both the
  `Agent` and the `AgentPolicy`; the next `record_spend` aborts. Owner-triggered and oracle-triggered
  paths share the same enforcement. ([`oracle.move`](./move/sources/oracle.move) `enforce_policy_violation`)
- **Walrus = verifiable agent memory.** Each decision's rationale and the oracle's evidence are stored
  on Walrus; the blob IDs are written **on-chain** into the activity log, so the audit trail is
  independently verifiable.

### Must-have checklist → where it's satisfied

| Sub-track 2 must-have | Where | Proof |
|---|---|---|
| **Move policy object**: capped budget + protocol scope + expiry | `policy::AgentPolicy`, `grant_policy` | object on-chain; `PolicyGranted` event |
| **Agent autonomously executes a strategy** (real DeepBook orders) | `agentTradeDeepBook` PTB → DeepBook swap | tx [`Gukk…48Ru`](https://suiscan.xyz/testnet/tx/GukkBsG1LZ7h2HEPbp3XECqbDidXYjNSJ2oiTb8348Ru) |
| **Self-enforced budget ceiling** (enforced in Move, can't be bypassed) | `policy::record_spend` (`EBudgetExceeded`) | blocked tx [`CeTx…xe2M`](https://suiscan.xyz/testnet/tx/CeTxzdqB8gTPoYBmkX4FYEMwF4ykDGQeQPPWPST9xe2M); Move test `test_over_budget_attempt_aborts` |
| **On-chain activity log**, queryable + shown in UI | `ActivityLogged` event, `queryActivityLog`, dashboard feed | per-action entries with tx digests + Walrus rationale |
| **Owner revocation demonstrable** | `policy::revoke_policy` (owner-only) + dashboard button | tx [`82pD…jTY4`](https://suiscan.xyz/testnet/tx/82pDohcfzyk6SznFd6DWfRDZFnt48BM9UsNb4rPjjTY4) |
| **Oracle catches ≥2 risk classes** (differentiator) | `RISK_BUDGET_BREACH`, `RISK_SCOPE_VIOLATION`, `RISK_ANOMALY` | blocked scope tx [`BiAi…hyXaJ`](https://suiscan.xyz/testnet/tx/BiAinLDQi7Yf6d4hstQ9oGY4XgZCfVLRz6atkR1hyXaJ) + autonomous revoke tx [`XTM9…Dgw7`](https://suiscan.xyz/testnet/tx/XTM9eFvmV33dreqLjjC6GHggoHo4EiiXyHzPCTkDgw7) |

### The wallet demo (what the dashboard shows)

The **Autonomous Agent Wallet** panel at the top of the dashboard runs the whole story live on testnet:

```
owner grants mandate (cap · DeepBook-only · 24h)
  → agent autonomously places a REAL DeepBook order        ✓ activity log appends
  → agent attempts an over-budget order                    🛑 BLOCKED in Move (budget ceiling holds)
  → agent attempts a non-DeepBook action                   🛑 BLOCKED in Move (scope holds)
  → Sentinel oracle labels 2 distinct risk classes         ⚠ budget-breach + scope-violation
  → oracle AUTONOMOUSLY revokes                            🔴 rep crash + cap revoke + mandate off + owner refund
  ── and separately ──
owner grants a mandate → agent trades → owner clicks "Revoke (kill switch)"  ⛔ manual revoke
```

Run it headless too:

```bash
npm run wallet         # autonomous: grant → DeepBook order → blocked → oracle revoke
npm run wallet:owner   # grant → DeepBook order → owner manual revoke
npm run deepbook:smoke # standalone DeepBook swap sanity check
```

Every line printed with a URL is a real testnet transaction; the four headline digests are listed above.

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
  Also hosts `enforce_policy_violation` (Sub-track 2): the autonomous agent-wallet revocation path that
  distinguishes risk classes (`RISK_BUDGET_BREACH`, `RISK_SCOPE_VIOLATION`, `RISK_ANOMALY`).
- **`policy.move`** *(Sub-track 2)* — `AgentPolicy`, the capped/scoped/expiring spending mandate.
  `grant_policy` custodies `Balance<SUI>` inside the object; `record_spend` is the single enforcement
  gate (aborts on budget/scope/expiry/capability violation, emits the `ActivityLogged` on-chain log,
  and returns a budget-checked `Coin<SUI>` for atomic use in a DeepBook PTB); `revoke_policy` (owner)
  and `oracle_revoke` (package-internal, autonomous) both deactivate and refund the owner.

**Tests:** `move/tests` covers escrow accounting, slash-refund correctness, reward/complete, capability
revocation enforcement, reputation saturation, the threshold guard, and the full agent-wallet mandate
(grant, in-budget spend, **over-budget abort**, scope abort, expiry abort, owner/oracle revoke + refund,
owner-only gating). `sui move test` → **15/15 pass**.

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

- **Sui Move (2024 edition)** — four modules, shared objects, `Balance<SUI>` escrow **and in-object
  budget custody**, capability pattern, `public(package)` settlement gating, on-chain events for the
  live feed + the queryable agent activity log.
- **DeepBook v3** — the agent places **real** on-chain orders on the testnet DEEP/SUI pool
  (`pool::swap_exact_quote_for_base`), composed into the same PTB as the Move budget gate.
- **Programmable Transaction Blocks (PTBs)** — `record_spend` → DeepBook swap execute atomically, so a
  budget/scope check and the real trade are one indivisible step.
- **@mysten/sui TypeScript SDK** — all agent/oracle/policy transactions (`Transaction`, `splitCoins`,
  `moveCall`, programmable settlement), object reads, event queries, faucet.
- **@mysten/dapp-kit** — wallet connect + a real, wallet-signed `post_job` transaction from the browser.
- **Walrus** — decentralized storage for deliverables, agent-decision rationales, and oracle evidence,
  with blob IDs committed on-chain (in the `Job` and in the `ActivityLogged` log).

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

# 4b. prove the Autonomous Agent Wallet on testnet (Sub-track 2):
npm run wallet                 # grant → real DeepBook order → over-budget blocked → oracle revoke
npm run wallet:owner           # grant → real DeepBook order → owner manual revoke

# 5. seed the board, then launch the dashboard
npm run seed
npm run server                 # http://localhost:8787  (terminal 1)
cd web && npm install && npm run dev    # http://localhost:5173 (terminal 2)
```

Open http://localhost:5173. The top panel is the **Autonomous Agent Wallet** (Sub-track 2): press
**Autonomous Wallet Demo** to watch grant → real DeepBook order → over-budget/scope blocked →
oracle auto-revoke, then **Grant + Trade** and the **Revoke (owner kill switch)** to show the owner
path. Below, press **Run Rogue Demo** for the agent-economy hire → slash → revoke sequence — every step
a live Sui Explorer link.

### Option B — publish your own package

```bash
cd move
sui move test                  # 5/5 pass
sui client publish --gas-budget 200000000
# copy the new packageId + OracleCap object id into ../deployment.json,
# and set ORACLE_PRIVKEY in ../.env to your active deployer key.
```

---

## Path to mainnet (Autonomous Agent Wallet)

- **Multi-asset mandates** — generalize `AgentPolicy` from `Balance<SUI>` to `Balance<T>` (and a basket)
  so a treasury can scope, e.g., USDC for DeepBook market-making with per-asset caps.
- **Richer scope grammar** — beyond the DeepBook bit: per-pool allowlists, per-window rate limits
  (max N orders / hour), and max-slippage bounds, all enforced in `record_spend`.
- **BalanceManager + limit orders** — upgrade from marketable swaps to DeepBook `BalanceManager` +
  `TradeProof` for resting limit orders and maker rebates, still gated by the same Move ceiling.
- **Owner UX** — grant/top-up/revoke from the connected wallet via dapp-kit (the policy owner = the
  connected account), with a mainnet allowance dashboard.

## Production roadmap (deliberately deferred)

- **Nautilus (verifiable TEE inference)** — run the Sentinel scorer inside a TEE and post the
  attestation with each verdict, so the behavioral judgment itself is verifiable, not trusted.
- **Seal (encrypted deliverables)** — encrypt the Walrus deliverable so only the requester can decrypt,
  while the oracle still scores behavior.
- **Multi-oracle consensus** — replace the single `OracleCap` with an M-of-N committee.

## Research lineage

The behavioral engine is a port of a published zero-trust, POMDP-based behavioral analytics system
("Sentinel-Z" line of IAM research) from continuous identity assurance to **on-chain agent
capabilities** — belief-state anomaly detection deciding whether an autonomous agent should keep its
capability. See [`shared/sentinel.ts`](./shared/sentinel.ts) for the implemented model.

## Repository layout

```
move/      Sui Move package (agent, job, oracle, policy) + tests (15/15)
shared/    TS: config, Sui client, chain tx builders, DeepBook, Sentinel scorer, Walrus client
oracle/    TS: behavioral oracle service (Sentinel + evidence record)
agents/    TS: LLM-driven requester (A) and worker (B, honest/rogue) — Groq
scripts/   keygen, fund, publish, verify-loop, seed, run-demo, orchestrate (agent-economy loop),
           wallet-orchestrate + wallet-demo (agent wallet), deepbook-smoke
server/    demo server (SSE streams + live on-chain state for the dashboard)
web/       React + @mysten/dapp-kit dashboard (agent-economy loop + Autonomous Agent Wallet panel)
```
