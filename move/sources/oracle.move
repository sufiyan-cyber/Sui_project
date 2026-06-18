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
use aegis::agent::Agent;
use aegis::job::{Self, Job};

// ===== Errors =====
const ERiskTooLowToSlash: u64 = 1;
const ERiskTooHighToComplete: u64 = 2;

/// Risk threshold (basis points, 0..10000). At or above this the oracle must
/// slash rather than complete. Kept on-chain so the settlement rule is auditable.
const SLASH_THRESHOLD_BPS: u64 = 6000;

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

public fun slash_threshold_bps(): u64 { SLASH_THRESHOLD_BPS }

// ===== Test-only =====
#[test_only]
public fun mint_cap_for_testing(ctx: &mut TxContext): OracleCap {
    OracleCap { id: object::new(ctx) }
}

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) { init(ctx) }
