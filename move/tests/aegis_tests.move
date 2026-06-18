#[test_only]
module aegis::aegis_tests;

use sui::test_scenario::{Self as ts, Scenario};
use sui::coin::{Self, Coin};
use sui::sui::SUI;
use aegis::agent::{Self, Agent, AgentCap};
use aegis::job::{Self, Job};
use aegis::oracle::{Self, OracleCap};

const REQUESTER: address = @0xA;
const WORKER: address = @0xB;
const ORACLE: address = @0x0DAC1E;

const ESCROW: u64 = 1_000_000_000; // 1 SUI in MIST

fun register_worker(sc: &mut Scenario) {
    sc.next_tx(WORKER);
    let cap = agent::register_agent(b"WorkerBot".to_string(), sc.ctx());
    transfer::public_transfer(cap, WORKER);
}

fun post_job_as_requester(sc: &mut Scenario, amount: u64) {
    sc.next_tx(REQUESTER);
    let payment = coin::mint_for_testing<SUI>(amount, sc.ctx());
    job::post_job(payment, b"Summarize the Q3 report".to_string(), sc.ctx());
}

fun accept_as_worker(sc: &mut Scenario) {
    sc.next_tx(WORKER);
    let mut j = sc.take_shared<Job>();
    let a = sc.take_shared<Agent>();
    let cap = sc.take_from_sender<AgentCap>();
    job::accept_job(&mut j, &a, &cap, sc.ctx());
    assert!(job::status(&j) == job::status_accepted(), 100);
    assert!(job::escrow_value(&j) == ESCROW, 101);
    ts::return_shared(j);
    ts::return_shared(a);
    sc.return_to_sender(cap);
}

// ===== Happy path: complete releases escrow to worker + reputation up =====
#[test]
fun test_complete_releases_escrow_and_rewards() {
    let mut sc = ts::begin(ORACLE);
    oracle::init_for_testing(sc.ctx()); // mints OracleCap to ORACLE

    register_worker(&mut sc);
    post_job_as_requester(&mut sc, ESCROW);
    accept_as_worker(&mut sc);

    // worker submits deliverable
    sc.next_tx(WORKER);
    {
        let mut j = sc.take_shared<Job>();
        job::submit_deliverable(&mut j, b"walrus_deliverable_blob".to_string(), sc.ctx());
        assert!(job::deliverable_blob_id(&j) == b"walrus_deliverable_blob".to_string(), 1);
        ts::return_shared(j);
    };

    // oracle submits positive verdict
    sc.next_tx(ORACLE);
    {
        let cap = sc.take_from_sender<OracleCap>();
        let mut j = sc.take_shared<Job>();
        let mut a = sc.take_shared<Agent>();
        oracle::submit_verdict_complete(
            &cap, &mut j, &mut a, 1200, 50, b"walrus_evidence_blob".to_string(), sc.ctx(),
        );
        assert!(job::status(&j) == job::status_completed(), 2);
        assert!(job::escrow_value(&j) == 0, 3); // escrow fully drained
        assert!(agent::reputation(&a) == agent::initial_reputation() + 50, 4);
        assert!(agent::is_active(&a), 5); // still active
        ts::return_shared(j);
        ts::return_shared(a);
        sc.return_to_sender(cap);
    };

    // worker received the payout
    sc.next_tx(WORKER);
    {
        let paid = sc.take_from_sender<Coin<SUI>>();
        assert!(coin::value(&paid) == ESCROW, 6);
        sc.return_to_sender(paid);
    };

    sc.end();
}

// ===== Slash path: escrow returned to requester, reputation crash, revoke =====
#[test]
fun test_slash_refunds_requester_and_revokes() {
    let mut sc = ts::begin(ORACLE);
    oracle::init_for_testing(sc.ctx());

    register_worker(&mut sc);
    post_job_as_requester(&mut sc, ESCROW);
    accept_as_worker(&mut sc);

    // oracle submits negative verdict (risk above threshold)
    sc.next_tx(ORACLE);
    {
        let cap = sc.take_from_sender<OracleCap>();
        let mut j = sc.take_shared<Job>();
        let mut a = sc.take_shared<Agent>();
        let before = agent::reputation(&a);
        oracle::submit_verdict_slash(
            &cap, &mut j, &mut a, 9000, 800, b"walrus_evidence_rogue".to_string(), sc.ctx(),
        );
        assert!(job::status(&j) == job::status_slashed(), 1);
        assert!(job::escrow_value(&j) == 0, 2);
        assert!(agent::reputation(&a) == before - 800, 3); // crashed
        assert!(!agent::is_active(&a), 4);                  // capability revoked
        assert!(agent::jobs_slashed(&a) == 1, 5);
        ts::return_shared(j);
        ts::return_shared(a);
        sc.return_to_sender(cap);
    };

    // requester got the refund
    sc.next_tx(REQUESTER);
    {
        let refund = sc.take_from_sender<Coin<SUI>>();
        assert!(coin::value(&refund) == ESCROW, 6);
        sc.return_to_sender(refund);
    };

    sc.end();
}

// ===== Revocation is enforced: an inactive agent cannot accept new work =====
#[test]
#[expected_failure(abort_code = aegis::agent::EAgentInactive)]
fun test_revoked_agent_cannot_accept() {
    let mut sc = ts::begin(ORACLE);
    oracle::init_for_testing(sc.ctx());

    register_worker(&mut sc);
    post_job_as_requester(&mut sc, ESCROW);
    accept_as_worker(&mut sc);

    // slash the worker on the first job
    sc.next_tx(ORACLE);
    {
        let cap = sc.take_from_sender<OracleCap>();
        let mut j = sc.take_shared<Job>();
        let mut a = sc.take_shared<Agent>();
        oracle::submit_verdict_slash(&cap, &mut j, &mut a, 9000, 800, b"e".to_string(), sc.ctx());
        ts::return_shared(j);
        ts::return_shared(a);
        sc.return_to_sender(cap);
    };

    // a second job is posted
    post_job_as_requester(&mut sc, ESCROW);

    // revoked worker tries to accept again -> aborts EAgentInactive
    sc.next_tx(WORKER);
    {
        let mut j = sc.take_shared<Job>();
        let a = sc.take_shared<Agent>();
        let cap = sc.take_from_sender<AgentCap>();
        job::accept_job(&mut j, &a, &cap, sc.ctx()); // <-- aborts here
        ts::return_shared(j);
        ts::return_shared(a);
        sc.return_to_sender(cap);
    };

    sc.end();
}

// ===== Reputation math saturates (no underflow / overflow) =====
#[test]
fun test_reputation_saturates() {
    let mut sc = ts::begin(WORKER);
    {
        let cap = agent::register_agent(b"SatBot".to_string(), sc.ctx());
        transfer::public_transfer(cap, WORKER);
    };
    sc.next_tx(WORKER);
    {
        let mut a = sc.take_shared<Agent>();
        agent::reward(&mut a, 1_000_000_000); // far past MAX
        assert!(agent::reputation(&a) == agent::max_reputation(), 0);
        agent::penalize(&mut a, 1_000_000_000); // far past 0
        assert!(agent::reputation(&a) == 0, 1);
        assert!(!agent::is_active(&a), 2);
        ts::return_shared(a);
    };
    sc.end();
}

// ===== Oracle cannot complete a high-risk job (threshold guard) =====
#[test]
#[expected_failure(abort_code = aegis::oracle::ERiskTooHighToComplete)]
fun test_cannot_complete_high_risk() {
    let mut sc = ts::begin(ORACLE);
    oracle::init_for_testing(sc.ctx());
    register_worker(&mut sc);
    post_job_as_requester(&mut sc, ESCROW);
    accept_as_worker(&mut sc);

    sc.next_tx(ORACLE);
    {
        let cap = sc.take_from_sender<OracleCap>();
        let mut j = sc.take_shared<Job>();
        let mut a = sc.take_shared<Agent>();
        // risk 9000 >= threshold -> completing must abort
        oracle::submit_verdict_complete(&cap, &mut j, &mut a, 9000, 50, b"e".to_string(), sc.ctx());
        ts::return_shared(j);
        ts::return_shared(a);
        sc.return_to_sender(cap);
    };
    sc.end();
}
