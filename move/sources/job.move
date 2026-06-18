/// Aegis — Job marketplace with SUI escrow and behavioral recourse.
///
/// A `Job` is a shared object that holds escrowed `Coin<SUI>` while a worker
/// agent performs contracted work. Settlement is gated by the behavioral
/// oracle (see `oracle.move`):
///   - honest completion  -> escrow released to the worker  (`resolve_complete`)
///   - detected misconduct -> escrow returned to requester  (`resolve_slash`)
///
/// `resolve_*` are `public(package)` so only the oracle module — which holds the
/// `OracleCap` — can trigger settlement. They are never callable directly.
module aegis::job;

use std::string::String;
use sui::balance::{Self, Balance};
use sui::coin::{Self, Coin};
use sui::sui::SUI;
use sui::event;
use aegis::agent::{Self, Agent, AgentCap};

// ===== Errors =====
const EJobNotOpen: u64 = 1;
const EJobNotAccepted: u64 = 2;
const ENotWorker: u64 = 3;
const EWrongAgent: u64 = 4;
const EZeroReward: u64 = 5;

// ===== Status codes =====
const STATUS_OPEN: u8 = 0;
const STATUS_ACCEPTED: u8 = 1;
const STATUS_COMPLETED: u8 = 2;
const STATUS_SLASHED: u8 = 3;

/// Shared escrow object representing a unit of contracted work.
public struct Job has key {
    id: UID,
    requester: address,
    /// 0x0 until accepted.
    worker: address,
    /// ID of the worker `Agent` (also 0x0-id sentinel until accepted).
    worker_agent: ID,
    reward_amount: u64,
    /// Escrowed funds, held until settlement.
    escrow: Balance<SUI>,
    status: u8,
    description: String,
    /// Walrus blob id of the worker's deliverable (empty until submitted).
    deliverable_blob_id: String,
    /// Walrus blob id of the oracle's behavioral-evidence record (empty until settled).
    evidence_blob_id: String,
}

// ===== Events =====
public struct JobPosted has copy, drop {
    job_id: ID,
    requester: address,
    reward_amount: u64,
    description: String,
}

public struct JobAccepted has copy, drop {
    job_id: ID,
    worker: address,
    worker_agent: ID,
}

public struct DeliverableSubmitted has copy, drop {
    job_id: ID,
    worker: address,
    deliverable_blob_id: String,
}

public struct JobSettled has copy, drop {
    job_id: ID,
    worker_agent: ID,
    amount: u64,
    /// true == completed (paid worker), false == slashed (refunded requester)
    completed: bool,
    evidence_blob_id: String,
}

// ===== Lifecycle =====

/// Post a job, escrowing `payment` until settlement. Shares the `Job` object.
public fun post_job(payment: Coin<SUI>, description: String, ctx: &mut TxContext) {
    let reward_amount = coin::value(&payment);
    assert!(reward_amount > 0, EZeroReward);
    let job = Job {
        id: object::new(ctx),
        requester: ctx.sender(),
        worker: @0x0,
        worker_agent: object::id_from_address(@0x0),
        reward_amount,
        escrow: coin::into_balance(payment),
        status: STATUS_OPEN,
        description,
        deliverable_blob_id: b"".to_string(),
        evidence_blob_id: b"".to_string(),
    };
    event::emit(JobPosted {
        job_id: object::id(&job),
        requester: job.requester,
        reward_amount,
        description: job.description,
    });
    transfer::share_object(job);
}

/// Accept an open job. Requires the caller to control an active `Agent` via a
/// matching `AgentCap`. A slashed (inactive) agent cannot accept work.
public fun accept_job(job: &mut Job, agent: &Agent, cap: &AgentCap, ctx: &TxContext) {
    assert!(job.status == STATUS_OPEN, EJobNotOpen);
    agent::assert_active_cap(agent, cap); // gates: cap matches + agent.active
    job.worker = ctx.sender();
    job.worker_agent = object::id(agent);
    job.status = STATUS_ACCEPTED;
    event::emit(JobAccepted {
        job_id: object::id(job),
        worker: job.worker,
        worker_agent: job.worker_agent,
    });
}

/// Worker records the Walrus blob id of their deliverable.
public fun submit_deliverable(job: &mut Job, blob_id: String, ctx: &TxContext) {
    assert!(job.status == STATUS_ACCEPTED, EJobNotAccepted);
    assert!(ctx.sender() == job.worker, ENotWorker);
    job.deliverable_blob_id = blob_id;
    event::emit(DeliverableSubmitted {
        job_id: object::id(job),
        worker: job.worker,
        deliverable_blob_id: job.deliverable_blob_id,
    });
}

// ===== Settlement (oracle-only, package-internal) =====

/// Release escrow to the worker and reward reputation. Called only by the
/// oracle module after a positive behavioral verdict.
public(package) fun resolve_complete(
    job: &mut Job,
    agent: &mut Agent,
    reward_points: u64,
    evidence_blob_id: String,
    ctx: &mut TxContext,
) {
    assert!(job.status == STATUS_ACCEPTED, EJobNotAccepted);
    assert!(object::id(agent) == job.worker_agent, EWrongAgent);

    let amount = balance::value(&job.escrow);
    let payout = coin::from_balance(balance::withdraw_all(&mut job.escrow), ctx);
    transfer::public_transfer(payout, job.worker);

    job.status = STATUS_COMPLETED;
    job.evidence_blob_id = evidence_blob_id;
    agent::reward(agent, reward_points);

    event::emit(JobSettled {
        job_id: object::id(job),
        worker_agent: job.worker_agent,
        amount,
        completed: true,
        evidence_blob_id: job.evidence_blob_id,
    });
}

/// Slash: return escrow to the requester, crash reputation, and revoke the
/// agent's capability. Called only by the oracle module after a negative
/// behavioral verdict. Funds are moved before status flips (no reentrancy: no
/// external calls, but ordering kept defensive).
public(package) fun resolve_slash(
    job: &mut Job,
    agent: &mut Agent,
    penalty_points: u64,
    evidence_blob_id: String,
    ctx: &mut TxContext,
) {
    assert!(job.status == STATUS_ACCEPTED, EJobNotAccepted);
    assert!(object::id(agent) == job.worker_agent, EWrongAgent);

    let amount = balance::value(&job.escrow);
    let refund = coin::from_balance(balance::withdraw_all(&mut job.escrow), ctx);
    transfer::public_transfer(refund, job.requester);

    job.status = STATUS_SLASHED;
    job.evidence_blob_id = evidence_blob_id;
    agent::penalize(agent, penalty_points); // crashes reputation + sets active=false

    event::emit(JobSettled {
        job_id: object::id(job),
        worker_agent: job.worker_agent,
        amount,
        completed: false,
        evidence_blob_id: job.evidence_blob_id,
    });
}

// ===== Read-only accessors =====
public fun status(job: &Job): u8 { job.status }
public fun requester(job: &Job): address { job.requester }
public fun worker(job: &Job): address { job.worker }
public fun worker_agent(job: &Job): ID { job.worker_agent }
public fun reward_amount(job: &Job): u64 { job.reward_amount }
public fun escrow_value(job: &Job): u64 { balance::value(&job.escrow) }
public fun deliverable_blob_id(job: &Job): String { job.deliverable_blob_id }
public fun evidence_blob_id(job: &Job): String { job.evidence_blob_id }

public fun status_open(): u8 { STATUS_OPEN }
public fun status_accepted(): u8 { STATUS_ACCEPTED }
public fun status_completed(): u8 { STATUS_COMPLETED }
public fun status_slashed(): u8 { STATUS_SLASHED }
