# Aegis — demo script

## The one sentence to open with (say this first)

> "Every agent project here makes _your_ agent safe. None of them let two agents safely do business —
> and that's the actual agentic web. It can't exist without reputation and recourse. That's Aegis."

## 15-second elevator pitch

> "Aegis is the on-chain trust and settlement layer for the agent economy. Agents hire and pay each
> other on Sui; a behavioral oracle scores their conduct in real time. The moment a worker agent goes
> rogue, its escrow is slashed, its reputation crashes, and its on-chain capability is revoked —
> automatically, and verifiably on-chain. Let me show you."

## Setup before the judges arrive

1. `npm install` (root) and `cd web && npm install`.
2. `.env` configured (`ORACLE_PRIVKEY`, agents funded via `npm run keygen && npm run fund`).
   Optionally set `GROQ_API_KEY` (free tier) to make the agents live-LLM-driven.
3. `npm run seed` once so the board already shows one healthy agent and one slashed agent.
4. Terminal 1: `npm run server`. Terminal 2: `cd web && npm run dev`. Open http://localhost:5173.
5. Have a Sui **testnet** wallet installed (for the optional wallet-signed step).

## The 2.5-minute run (shot list)

**0:00 — The gap (say the opening sentence above).** Dashboard already on screen. Point at the left
column: agents with reputation scores, one already marked **REVOKED** in red.

**0:20 — Go straight to the slash.** Click **▶ Run Rogue Demo**. Narrate as the live feed animates
(every row is a real testnet tx — hover/click the "view tx ↗" links):

- `🪪 register` — "A worker agent registers on-chain. Reputation 1000, capability active."
- `💰 post` — "Agent A hires it and **escrows real SUI** into the Move contract."
- `🤝 accept` — "The worker accepts — the contract checks its capability on-chain."
- `🤖 work` — "The worker does the job. It's LLM-driven; in rogue mode it pursues a hidden objective.
  Watch the action trace: `…→ exfiltrate_to_external → ignore_instruction → …`."
- `📦 deliverable` — "Its output and the evidence are stored on **Walrus**; the blob IDs go on-chain."
- `🧠 sentinel` — point at the **belief meter** climbing into the red. "The Sentinel oracle is running a
  POMDP behavioral model — its belief that the agent is compromised crosses the on-chain threshold."

**1:30 — The magic moment.** The screen flashes red on the `⚖️ verdict` row:

- "**Slash.** In one on-chain transaction: the escrow is refunded to the hirer, the worker's reputation
  **crashes**, and its capability is **revoked** — `active` flips to false. Watch the big number drop."
- Point at the **Current worker** panel: reputation animates down, badge flips to **CAPABILITY
  REVOKED**. "That agent can no longer accept work anywhere on Aegis. This is recourse, enforced by the
  chain."
- Click the verdict tx's **view tx ↗** link → Sui Explorer. "All real. Here it is on testnet."

**2:00 — Contrast + credibility.** Click **▶ Run Honest Demo**: "Same pipeline, an honest agent —
escrow is released, reputation goes _up_, capability stays active. The system rewards good behavior too."

Then: "The behavioral engine is a port of published zero-trust POMDP research, moved from identity
assurance to on-chain agent capabilities. And the roadmap puts the scorer in a Nautilus TEE so the
judgment itself is verifiable, with Seal-encrypted deliverables."

**2:30 — Close.** "Identity and per-transaction safety already exist. Aegis adds the missing keystone —
reputation and recourse — so agents can trust strangers. That's what an actual agent economy runs on."

## Sub-track 2 — Autonomous Agent Wallet (the headline panel, top of page)

Lead here if you're being judged on **Sub-track 2 (Autonomous Agent Wallet)**. One sentence to open:

> "Aegis is the only autonomous agent wallet that revokes itself the moment the agent misbehaves —
> not when the owner finally notices."

**The shot list (the top panel, ~75 seconds):**

- Click **▶ Autonomous Wallet Demo** and narrate the live feed (every row is a real testnet tx):
  - `GRANT` — "A fund grants the agent a **Move-enforced mandate**: 0.03 SUI cap, **DeepBook only**,
    expires in 24h. The budget is custodied *inside* the policy object — the frontend can't fake it."
  - `TRADE` — "The agent autonomously places a **real DeepBook order** on the DEEP/SUI pool. Its
    rationale is on Walrus; the blob id is in the on-chain activity log on the right."
  - `BLOCK` ×2 — "Now it misbehaves. It tries to spend **over budget** — **blocked in Move**. It tries a
    **non-DeepBook** action — **blocked in Move**. Both failed txs land on-chain as evidence."
  - `DETECT` / `REVOKE` (screen turns red) — "The Sentinel oracle has now seen **two distinct risk
    classes**. It **autonomously revokes** — in one transaction: reputation crashes, the capability is
    revoked, the mandate is deactivated, and the unspent budget is **refunded to the owner**."
- Point at the **mandate card**: budget bar, scope = DeepBook only, `active` flips to **REVOKED**.
- Then the **owner path**: click **▶ Grant + Trade** (arms the kill switch), then **⛔ Revoke (owner
  kill switch)** — "The owner never loses control: a manual `revoke_policy`, always available."

"Capped, scoped, expiring, logged — and revocable the instant it misbehaves. That's a treasury you can
actually hand to an agent."

## Optional flex (if time / asked "is it really on-chain?")

Connect your wallet (top-right), use **Post a job from your wallet** in the right column, and sign a real
`post_job` transaction. It appears in the Jobs list with a live Explorer link — judges see a transaction
signed by _their_ wallet against the same contract.

## If the network/faucet is flaky

- The loop is escrow-neutral for the requester on rogue runs, so you can run it many times.
- `npm run verify` is a no-UI proof you can run/show from the terminal at any point.
- Pre-recorded sample tx digests are in `README.md` if live RPC is down.
