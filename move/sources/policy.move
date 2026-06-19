/// Aegis — Autonomous Agent Wallet: the capped, scoped, expiring, revocable
/// spending mandate an owner grants to an AI agent.
///
/// `AgentPolicy` is the Move object at the heart of Sub-track 2 (Autonomous
/// Agent Wallet). An owner (e.g. a DAO/fund treasury) mints one to delegate a
/// *bounded* spending authority to an agent it does not fully trust:
///
///   - `budget_cap`  — the most the agent may ever spend (enforced on-chain).
///   - `scope`       — a bitflag set restricting *which protocols* the agent may
///                     touch (here: DeepBook only).
///   - `expiry_ms`   — a hard wall-clock deadline after which the mandate is dead.
///   - `budget`      — the actual funds, *custodied inside the policy*. The agent
///                     can only obtain spendable coins through `record_spend`,
///                     which is the single enforcement gate. There is no other
///                     path to the money, so the ceiling cannot be bypassed.
///
/// Every spend routes through `record_spend`, which aborts on a budget breach,
/// a scope violation, an expired or owner-revoked mandate, or a missing/stale
/// agent capability — and emits an `ActivityLogged` event (the on-chain,
/// queryable activity log). Revocation has two paths that compose with the
/// existing behavioral system:
///   - `revoke_policy`  — owner-triggered, manual.
///   - `oracle_revoke`  — triggered autonomously by the Sentinel oracle the
///                        instant it detects misbehavior (see `oracle.move`).
/// Both immediately deactivate the mandate and return the unspent budget to the
/// owner.
module aegis::policy;

use std::string::String;
use sui::balance::{Self, Balance};
use sui::coin::{Self, Coin};
use sui::sui::SUI;
use sui::clock::Clock;
use sui::event;
use aegis::agent::{Self, Agent, AgentCap};

// ===== Errors =====
const ENotOwner: u64 = 1;
const EPolicyRevoked: u64 = 2;
const EPolicyExpired: u64 = 3;
const EScopeViolation: u64 = 4;
const EBudgetExceeded: u64 = 5;
const EWrongAgent: u64 = 6;
const EZeroBudget: u64 = 7;
const EBadExpiry: u64 = 8;

// ===== Scope bitflags =====
/// The agent may place orders on DeepBook. Other bits are reserved for future
/// protocol scopes (transfers, lending, …) so a single policy can express a
/// precise capability surface. An action passes the scope check only if *all*
/// of its required bits are present in the policy's `scope`.
const SCOPE_DEEPBOOK: u8 = 1; // 0b0000_0001

/// Shared object: an owner's bounded spending mandate for one agent.
public struct AgentPolicy has key {
    id: UID,
    /// The principal who granted the mandate. Only this address may
    /// `revoke_policy`, and unspent funds always return here.
    owner: address,
    /// The `Agent` this mandate is bound to. `record_spend` requires a matching,
    /// active `AgentCap`, so only that agent can spend.
    agent_id: ID,
    /// Hard ceiling on cumulative spend (in MIST). Enforced on-chain.
    budget_cap: u64,
    /// Running total already spent. Invariant: `spent <= budget_cap`.
    spent: u64,
    /// Wall-clock deadline (ms since epoch). Spends abort at/after this.
    expiry_ms: u64,
    /// Allowed-protocol bitflags (see SCOPE_*).
    scope: u8,
    /// Live mandate switch. `false` == revoked (owner or oracle).
    active: bool,
    /// Custodied trading funds. Only `record_spend` (gated) releases coins.
    budget: Balance<SUI>,
    /// Number of recorded actions == sequence length of the activity log.
    actions: u64,
}

// ===== Events (the on-chain activity log) =====

public struct PolicyGranted has copy, drop {
    policy_id: ID,
    owner: address,
    agent_id: ID,
    budget_cap: u64,
    expiry_ms: u64,
    scope: u8,
}

/// Emitted on every agent action. Queryable by `MoveEventType` and filterable by
/// `policy_id`; the query result carries the tx digest. This is the activity log.
public struct ActivityLogged has copy, drop {
    policy_id: ID,
    agent_id: ID,
    /// 1-based action sequence number within this policy.
    seq: u64,
    /// Human/machine action label, e.g. "deepbook_swap".
    action: String,
    /// Scope bit(s) this action exercised.
    scope: u8,
    /// Amount drawn from the budget for this action (MIST).
    amount: u64,
    /// Cumulative spent after this action.
    spent_after: u64,
    budget_cap: u64,
    /// Walrus blob id of the agent's decision rationale (may be empty).
    rationale_blob_id: String,
    timestamp_ms: u64,
}

public struct PolicyRevoked has copy, drop {
    policy_id: ID,
    agent_id: ID,
    /// true == owner manual revoke; false == autonomous oracle revoke.
    by_owner: bool,
    reason: String,
    spent: u64,
    budget_cap: u64,
    /// Unspent budget returned to the owner.
    refunded: u64,
}

// ===== Grant =====

/// Owner grants a bounded spending mandate to `agent`, custodying `budget` and
/// returning the unspent remainder on revocation/expiry. `budget_cap` is set to
/// the funded amount, so the on-chain ceiling and the custodied funds match.
/// `expiry_ms` is an absolute wall-clock deadline (use `clock.timestamp_ms()`
/// plus the desired TTL off-chain).
public fun grant_policy(
    agent: &Agent,
    budget: Coin<SUI>,
    expiry_ms: u64,
    scope: u8,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let budget_cap = coin::value(&budget);
    assert!(budget_cap > 0, EZeroBudget);
    assert!(expiry_ms > clock.timestamp_ms(), EBadExpiry);

    let policy = AgentPolicy {
        id: object::new(ctx),
        owner: ctx.sender(),
        agent_id: object::id(agent),
        budget_cap,
        spent: 0,
        expiry_ms,
        scope,
        active: true,
        budget: coin::into_balance(budget),
        actions: 0,
    };
    event::emit(PolicyGranted {
        policy_id: object::id(&policy),
        owner: policy.owner,
        agent_id: policy.agent_id,
        budget_cap,
        expiry_ms,
        scope,
    });
    transfer::share_object(policy);
}

// ===== Spend (the single enforcement gate) =====

/// Draw `amount` from the custodied budget for an agent action, enforcing the
/// full mandate on-chain. Aborts if:
///   - the cap doesn't match an active agent (capability check, every action),
///   - the policy is bound to a different agent,
///   - the policy has been revoked (owner or oracle),
///   - the mandate has expired,
///   - the action's scope is not permitted, or
///   - the spend would exceed the budget cap (overflow-safe).
/// On success: increments `spent`, appends to the activity log, and returns a
/// freshly split `Coin<SUI>` for the caller to use atomically (e.g. as the input
/// to a DeepBook order in the same programmable transaction block).
public fun record_spend(
    policy: &mut AgentPolicy,
    agent: &Agent,
    cap: &AgentCap,
    amount: u64,
    action_scope: u8,
    action: String,
    rationale_blob_id: String,
    clock: &Clock,
    ctx: &mut TxContext,
): Coin<SUI> {
    // Capability is checked on every single action: cap controls agent AND the
    // agent's on-chain capability is still active (not behaviorally revoked).
    agent::assert_active_cap(agent, cap);
    assert!(policy.agent_id == object::id(agent), EWrongAgent);
    assert!(policy.active, EPolicyRevoked);
    assert!(clock.timestamp_ms() < policy.expiry_ms, EPolicyExpired);
    // Scope: every required bit of the action must be granted by the policy.
    assert!((policy.scope & action_scope) == action_scope, EScopeViolation);
    // Budget: overflow-safe form of `spent + amount <= budget_cap`.
    assert!(amount <= policy.budget_cap - policy.spent, EBudgetExceeded);

    policy.spent = policy.spent + amount;
    policy.actions = policy.actions + 1;

    event::emit(ActivityLogged {
        policy_id: object::id(policy),
        agent_id: policy.agent_id,
        seq: policy.actions,
        action,
        scope: action_scope,
        amount,
        spent_after: policy.spent,
        budget_cap: policy.budget_cap,
        rationale_blob_id,
        timestamp_ms: clock.timestamp_ms(),
    });

    coin::from_balance(balance::split(&mut policy.budget, amount), ctx)
}

// ===== Revocation =====

/// Owner-only manual revocation. Deactivates the mandate and returns the unspent
/// budget to the owner. Demonstrates the owner's always-available kill switch,
/// independent of the autonomous behavioral path.
public fun revoke_policy(policy: &mut AgentPolicy, ctx: &mut TxContext) {
    assert!(ctx.sender() == policy.owner, ENotOwner);
    refund_and_deactivate(policy, true, b"owner_revoked".to_string(), ctx);
}

/// Autonomous revocation, callable only from within the package (the oracle
/// module invokes this on a detected risk class). Deactivates the mandate and
/// returns the unspent budget to the owner, recording the human-readable reason.
public(package) fun oracle_revoke(
    policy: &mut AgentPolicy,
    reason: String,
    ctx: &mut TxContext,
) {
    refund_and_deactivate(policy, false, reason, ctx);
}

fun refund_and_deactivate(
    policy: &mut AgentPolicy,
    by_owner: bool,
    reason: String,
    ctx: &mut TxContext,
) {
    policy.active = false;
    let refunded = balance::value(&policy.budget);
    let coin = coin::from_balance(balance::withdraw_all(&mut policy.budget), ctx);
    transfer::public_transfer(coin, policy.owner);
    event::emit(PolicyRevoked {
        policy_id: object::id(policy),
        agent_id: policy.agent_id,
        by_owner,
        reason,
        spent: policy.spent,
        budget_cap: policy.budget_cap,
        refunded,
    });
}

// ===== Read-only accessors =====
public fun owner(policy: &AgentPolicy): address { policy.owner }
public fun agent_id(policy: &AgentPolicy): ID { policy.agent_id }
public fun budget_cap(policy: &AgentPolicy): u64 { policy.budget_cap }
public fun spent(policy: &AgentPolicy): u64 { policy.spent }
public fun remaining(policy: &AgentPolicy): u64 { policy.budget_cap - policy.spent }
public fun balance_value(policy: &AgentPolicy): u64 { balance::value(&policy.budget) }
public fun expiry_ms(policy: &AgentPolicy): u64 { policy.expiry_ms }
public fun scope(policy: &AgentPolicy): u8 { policy.scope }
public fun is_active(policy: &AgentPolicy): bool { policy.active }
public fun actions(policy: &AgentPolicy): u64 { policy.actions }

// ===== Scope constants (exposed for the off-chain tx builders) =====
public fun scope_deepbook(): u8 { SCOPE_DEEPBOOK }
