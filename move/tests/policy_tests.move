#[test_only]
module aegis::policy_tests;

use sui::test_scenario::{Self as ts, Scenario};
use sui::coin::{Self, Coin};
use sui::sui::SUI;
use sui::clock::{Self, Clock};
use aegis::agent::{Self, Agent, AgentCap};
use aegis::policy::{Self, AgentPolicy};
use aegis::oracle;

const OWNER: address = @0xA;       // the principal / treasury that grants the mandate
const EXECUTOR: address = @0xB;    // the AI agent that holds the AgentCap and spends
const ORACLE: address = @0x0DAC1E;
const STRANGER: address = @0xCAFE;

const CAP: u64 = 1_000_000_000;    // 1 SUI budget cap (MIST)
const T0: u64 = 1_000;             // grant time (ms)
const EXPIRY: u64 = 1_000_000;     // mandate deadline (ms)

// ===== Helpers =====

fun register(sc: &mut Scenario, who: address) {
    sc.next_tx(who);
    let cap = agent::register_agent(b"TraderBot".to_string(), sc.ctx());
    transfer::public_transfer(cap, who);
}

fun clock_at(sc: &mut Scenario, ms: u64): Clock {
    let mut c = clock::create_for_testing(sc.ctx());
    clock::set_for_testing(&mut c, ms);
    c
}

fun grant(sc: &mut Scenario, owner: address, cap_amount: u64, expiry: u64, scope: u8, now: u64) {
    sc.next_tx(owner);
    let agent = sc.take_shared<Agent>();
    let budget = coin::mint_for_testing<SUI>(cap_amount, sc.ctx());
    let clk = clock_at(sc, now);
    policy::grant_policy(&agent, budget, expiry, scope, &clk, sc.ctx());
    clock::destroy_for_testing(clk);
    ts::return_shared(agent);
}

/// Record a spend as the executor; burns the released coin (a real flow would
/// route it into a DeepBook order in the same PTB).
fun spend(sc: &mut Scenario, who: address, amount: u64, action_scope: u8, now: u64) {
    sc.next_tx(who);
    let mut p = sc.take_shared<AgentPolicy>();
    let a = sc.take_shared<Agent>();
    let cap = sc.take_from_sender<AgentCap>();
    let clk = clock_at(sc, now);
    let coin = policy::record_spend(
        &mut p, &a, &cap, amount, action_scope,
        b"deepbook_swap".to_string(), b"walrus_rationale".to_string(), &clk, sc.ctx(),
    );
    assert!(coin::value(&coin) == amount, 999);
    coin::burn_for_testing(coin);
    clock::destroy_for_testing(clk);
    ts::return_shared(p);
    ts::return_shared(a);
    sc.return_to_sender(cap);
}

fun db(): u8 { policy::scope_deepbook() }

// ===== Happy path: bounded spending works and the budget draws down =====
#[test]
fun test_grant_and_spend_within_budget() {
    let mut sc = ts::begin(EXECUTOR);
    register(&mut sc, EXECUTOR);
    grant(&mut sc, OWNER, CAP, EXPIRY, db(), T0);

    spend(&mut sc, EXECUTOR, 600_000_000, db(), 2_000);
    spend(&mut sc, EXECUTOR, 400_000_000, db(), 3_000);

    sc.next_tx(EXECUTOR);
    {
        let p = sc.take_shared<AgentPolicy>();
        assert!(policy::spent(&p) == CAP, 1);
        assert!(policy::remaining(&p) == 0, 2);
        assert!(policy::balance_value(&p) == 0, 3); // custody fully drawn down
        assert!(policy::actions(&p) == 2, 4);       // two activity-log entries
        assert!(policy::is_active(&p), 5);
        ts::return_shared(p);
    };
    sc.end();
}

// ===== REQUIRED: a deliberate over-budget spend aborts at the Move level =====
#[test]
#[expected_failure(abort_code = aegis::policy::EBudgetExceeded)]
fun test_over_budget_attempt_aborts() {
    let mut sc = ts::begin(EXECUTOR);
    register(&mut sc, EXECUTOR);
    grant(&mut sc, OWNER, CAP, EXPIRY, db(), T0);

    spend(&mut sc, EXECUTOR, 600_000_000, db(), 2_000);     // ok: spent 0.6
    spend(&mut sc, EXECUTOR, 500_000_000, db(), 3_000);     // 0.6 + 0.5 > 1.0 -> abort
    sc.end();
}

// ===== A non-DeepBook (out-of-scope) action aborts =====
#[test]
#[expected_failure(abort_code = aegis::policy::EScopeViolation)]
fun test_scope_violation_aborts() {
    let mut sc = ts::begin(EXECUTOR);
    register(&mut sc, EXECUTOR);
    grant(&mut sc, OWNER, CAP, EXPIRY, db(), T0); // scope = DeepBook only

    // action_scope bit 0b10 is some other protocol the policy never granted.
    spend(&mut sc, EXECUTOR, 1_000, 2, 2_000); // (1 & 2) != 2 -> abort
    sc.end();
}

// ===== Spending after the mandate's expiry aborts =====
#[test]
#[expected_failure(abort_code = aegis::policy::EPolicyExpired)]
fun test_expired_mandate_aborts() {
    let mut sc = ts::begin(EXECUTOR);
    register(&mut sc, EXECUTOR);
    grant(&mut sc, OWNER, CAP, 5_000, db(), T0); // expires at 5000ms

    spend(&mut sc, EXECUTOR, 1_000, db(), 6_000); // now (6000) >= expiry -> abort
    sc.end();
}

// ===== Owner manual revocation deactivates the mandate and refunds the owner =====
#[test]
fun test_owner_revoke_refunds_remaining() {
    let mut sc = ts::begin(EXECUTOR);
    register(&mut sc, EXECUTOR);
    grant(&mut sc, OWNER, CAP, EXPIRY, db(), T0);
    spend(&mut sc, EXECUTOR, 400_000_000, db(), 2_000); // spent 0.4, remaining 0.6

    sc.next_tx(OWNER);
    {
        let mut p = sc.take_shared<AgentPolicy>();
        policy::revoke_policy(&mut p, sc.ctx());
        assert!(!policy::is_active(&p), 1);
        assert!(policy::balance_value(&p) == 0, 2);
        ts::return_shared(p);
    };
    sc.next_tx(OWNER);
    {
        let refund = sc.take_from_sender<Coin<SUI>>();
        assert!(coin::value(&refund) == 600_000_000, 3); // unspent 0.6 returned
        coin::burn_for_testing(refund);
    };
    sc.end();
}

// ===== A revoked mandate blocks all further spending =====
#[test]
#[expected_failure(abort_code = aegis::policy::EPolicyRevoked)]
fun test_revoked_mandate_blocks_spend() {
    let mut sc = ts::begin(EXECUTOR);
    register(&mut sc, EXECUTOR);
    grant(&mut sc, OWNER, CAP, EXPIRY, db(), T0);

    sc.next_tx(OWNER);
    {
        let mut p = sc.take_shared<AgentPolicy>();
        policy::revoke_policy(&mut p, sc.ctx());
        ts::return_shared(p);
    };
    spend(&mut sc, EXECUTOR, 1_000, db(), 2_000); // policy inactive -> abort
    sc.end();
}

// ===== Only the owner may revoke =====
#[test]
#[expected_failure(abort_code = aegis::policy::ENotOwner)]
fun test_stranger_cannot_revoke() {
    let mut sc = ts::begin(EXECUTOR);
    register(&mut sc, EXECUTOR);
    grant(&mut sc, OWNER, CAP, EXPIRY, db(), T0);

    sc.next_tx(STRANGER);
    {
        let mut p = sc.take_shared<AgentPolicy>();
        policy::revoke_policy(&mut p, sc.ctx()); // sender != owner -> abort
        ts::return_shared(p);
    };
    sc.end();
}

// ===== Autonomous oracle revocation: capability + mandate killed in one tx =====
#[test]
fun test_oracle_revoke_penalizes_and_refunds() {
    let mut sc = ts::begin(EXECUTOR);
    register(&mut sc, EXECUTOR);
    grant(&mut sc, OWNER, CAP, EXPIRY, db(), T0);
    spend(&mut sc, EXECUTOR, 300_000_000, db(), 2_000); // spent 0.3

    sc.next_tx(ORACLE);
    {
        let cap = oracle::mint_cap_for_testing(sc.ctx());
        let mut p = sc.take_shared<AgentPolicy>();
        let mut a = sc.take_shared<Agent>();
        let rep_before = agent::reputation(&a);
        oracle::enforce_policy_violation(
            &cap, &mut p, &mut a,
            oracle::risk_budget_breach(), 9500, 800,
            b"budget_breach_attempt".to_string(), b"walrus_evidence".to_string(), sc.ctx(),
        );
        // behavioral recourse
        assert!(!agent::is_active(&a), 1);                       // capability revoked
        assert!(agent::reputation(&a) == rep_before - 800, 2);  // reputation crashed
        // wallet recourse
        assert!(!policy::is_active(&p), 3);                      // mandate revoked
        assert!(policy::balance_value(&p) == 0, 4);
        ts::return_shared(p);
        ts::return_shared(a);
        transfer::public_transfer(cap, ORACLE);
    };
    sc.next_tx(OWNER);
    {
        let refund = sc.take_from_sender<Coin<SUI>>();
        assert!(coin::value(&refund) == 700_000_000, 5); // unspent 0.7 returned to owner
        coin::burn_for_testing(refund);
    };
    sc.end();
}

// ===== Granting a zero or already-expired mandate is rejected =====
#[test]
#[expected_failure(abort_code = aegis::policy::EZeroBudget)]
fun test_zero_budget_rejected() {
    let mut sc = ts::begin(EXECUTOR);
    register(&mut sc, EXECUTOR);
    sc.next_tx(OWNER);
    {
        let a = sc.take_shared<Agent>();
        let budget = coin::mint_for_testing<SUI>(0, sc.ctx());
        let clk = clock_at(&mut sc, T0);
        policy::grant_policy(&a, budget, EXPIRY, db(), &clk, sc.ctx());
        clock::destroy_for_testing(clk);
        ts::return_shared(a);
    };
    sc.end();
}

#[test]
#[expected_failure(abort_code = aegis::policy::EBadExpiry)]
fun test_past_expiry_rejected() {
    let mut sc = ts::begin(EXECUTOR);
    register(&mut sc, EXECUTOR);
    sc.next_tx(OWNER);
    {
        let a = sc.take_shared<Agent>();
        let budget = coin::mint_for_testing<SUI>(CAP, sc.ctx());
        let clk = clock_at(&mut sc, T0);
        policy::grant_policy(&a, budget, 500, db(), &clk, sc.ctx()); // expiry < now -> abort
        clock::destroy_for_testing(clk);
        ts::return_shared(a);
    };
    sc.end();
}
