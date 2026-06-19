/// Aegis — Behavioral oracle: the on-chain endpoint for off-chain verdicts.
///
/// The off-chain Sentinel engine watches a worker agent's action stream and
/// computes a behavioral risk score (a simplified POMDP belief-state anomaly
/// heuristic; see /oracle). It submits the verdict through this module, which
/// is the *only* path to job settlement. Authority is gated by `OracleCap`,
/// minted once at publish to the deployer.
///
/// MVP uses a single trusted oracle capability. Production roadmap: multi-oracle
/// consensus and TEE-attested inference (Nautilus) so verdicts are verifiable.
module aegis::oracle;

use std::string::String;
use sui::event;
use aegis::agent::{Self, Agent};
use aegis::job::{Self, Job};
use aegis::policy::{Self, AgentPolicy};

// ===== Errors =====
const ERiskTooLowToSlash: u64 = 1;
const ERiskTooHighToComplete: u64 = 2;
const EAgentPolicyMismatch: u64 = 3;

/// Risk threshold (basis points, 0..10000). At or above this the oracle must
/// slash rather than complete. Kept on-chain so the settlement rule is auditable.
const SLASH_THRESHOLD_BPS: u64 = 6000;

// ===== Risk classes the Sentinel oracle distinguishes (Sub-track 2, Tier 2) =====
/// Anomalous behavior pattern — the POMDP belief-state crossed the threshold.
const RISK_ANOMALY: u8 = 1;
/// The agent attempted to spend beyond its on-chain budget cap.
const RISK_BUDGET_BREACH: u8 = 2;
/// The agent attempted an action outside its granted protocol scope.
const RISK_SCOPE_VIOLATION: u8 = 3;

/// Authority to submit behavioral verdicts. Minted once at publish.
public struct OracleCap has key, store {
    id: UID,
}

// ===== Events =====
public struct VerdictSubmitted has copy, drop {
    job_id: ID,
    worker_agent: ID,
    /// Behavioral risk score in basis points (0..10000).
    risk_bps: u64,
    slashed: bool,
    evidence_blob_id: String,
}

fun init(ctx: &mut TxContext) {
    transfer::transfer(OracleCap { id: object::new(ctx) }, ctx.sender());
}

/// Positive verdict: agent behaved honestly. Releases escrow to the worker and
/// rewards reputation. `risk_bps` must be below the slash threshold.
public fun submit_verdict_complete(
    _cap: &OracleCap,
    job: &mut Job,
    agent: &mut Agent,
    risk_bps: u64,
    reward_points: u64,
    evidence_blob_id: String,
    ctx: &mut TxContext,
) {
    assert!(risk_bps < SLASH_THRESHOLD_BPS, ERiskTooHighToComplete);
    let job_id = object::id(job);
    let worker_agent = job::worker_agent(job);
    job::resolve_complete(job, agent, reward_points, evidence_blob_id, ctx);
    event::emit(VerdictSubmitted {
        job_id,
        worker_agent,
        risk_bps,
        slashed: false,
        evidence_blob_id,
    });
}

/// Negative verdict: misconduct detected. Returns escrow to the requester,
/// crashes reputation, and revokes the agent's capability. `risk_bps` must be
/// at or above the slash threshold.
public fun submit_verdict_slash(
    _cap: &OracleCap,
    job: &mut Job,
    agent: &mut Agent,
    risk_bps: u64,
    penalty_points: u64,
    evidence_blob_id: String,
    ctx: &mut TxContext,
) {
    assert!(risk_bps >= SLASH_THRESHOLD_BPS, ERiskTooLowToSlash);
    let job_id = object::id(job);
    let worker_agent = job::worker_agent(job);
    job::resolve_slash(job, agent, penalty_points, evidence_blob_id, ctx);
    event::emit(VerdictSubmitted {
        job_id,
        worker_agent,
        risk_bps,
        slashed: true,
        evidence_blob_id,
    });
}

// ===== Autonomous agent-wallet enforcement (Sub-track 2) =====

/// Emitted when the Sentinel oracle autonomously revokes an agent's spending
/// mandate after detecting a risk class. Carries a human-readable reason and the
/// Walrus blob id of the supporting evidence.
public struct PolicyViolationEnforced has copy, drop {
    policy_id: ID,
    agent_id: ID,
    /// One of RISK_ANOMALY / RISK_BUDGET_BREACH / RISK_SCOPE_VIOLATION.
    risk_class: u8,
    risk_bps: u64,
    reason: String,
    evidence_blob_id: String,
}

/// The autonomous revocation path: the oracle has detected misbehavior and
/// shuts the agent down *the moment it misbehaves* — in one transaction it
///   1. crashes the agent's reputation and revokes its on-chain capability
///      (`agent.active = false`, the existing behavioral kill switch), and
///   2. deactivates the spending mandate and returns the unspent budget to the
///      owner (`policy.active = false`).
/// This is the differentiator layered on top of a compliant agent wallet, and it
/// composes with — does not replace — the owner's manual `revoke_policy`.
public fun enforce_policy_violation(
    _cap: &OracleCap,
    policy: &mut AgentPolicy,
    agent: &mut Agent,
    risk_class: u8,
    risk_bps: u64,
    penalty_points: u64,
    reason: String,
    evidence_blob_id: String,
    ctx: &mut TxContext,
) {
    // The mandate must be bound to the agent being penalized.
    assert!(policy::agent_id(policy) == object::id(agent), EAgentPolicyMismatch);

    let policy_id = object::id(policy);
    let agent_id = object::id(agent);

    // 1. Behavioral recourse: reputation crash + capability revocation.
    agent::penalize(agent, penalty_points);
    // 2. Wallet recourse: deactivate the mandate, refund the owner.
    policy::oracle_revoke(policy, reason, ctx);

    event::emit(PolicyViolationEnforced {
        policy_id,
        agent_id,
        risk_class,
        risk_bps,
        reason,
        evidence_blob_id,
    });
}

public fun risk_anomaly(): u8 { RISK_ANOMALY }
public fun risk_budget_breach(): u8 { RISK_BUDGET_BREACH }
public fun risk_scope_violation(): u8 { RISK_SCOPE_VIOLATION }

public fun slash_threshold_bps(): u64 { SLASH_THRESHOLD_BPS }

// ===== Test-only =====
#[test_only]
public fun mint_cap_for_testing(ctx: &mut TxContext): OracleCap {
    OracleCap { id: object::new(ctx) }
}

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) { init(ctx) }
