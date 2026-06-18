/// Aegis — Agent identity, reputation, and on-chain capability.
///
/// An `Agent` is a shared object representing a participant in the agent economy.
/// Its `active` flag is the live, on-chain capability switch: only an active
/// agent holding a matching `AgentCap` may accept jobs. When the behavioral
/// oracle slashes an agent, `active` is flipped to `false` — the capability is
/// revoked on-chain and the agent can no longer take work until re-registered.
module aegis::agent;

use std::string::String;
use sui::event;

// ===== Errors =====
const ECapMismatch: u64 = 1;
const EAgentInactive: u64 = 2;

// ===== Tunable reputation parameters =====
/// Every agent starts trusted-but-unproven.
const INITIAL_REPUTATION: u64 = 1000;
/// Reputation ceiling so well-behaved agents can't grow unbounded.
const MAX_REPUTATION: u64 = 10000;

/// Shared object: the agent's public identity + live reputation + capability flag.
public struct Agent has key {
    id: UID,
    owner: address,
    name: String,
    /// Behavioral reputation. Saturates in [0, MAX_REPUTATION].
    reputation: u64,
    /// Live on-chain capability. `false` == revoked (cannot accept jobs).
    active: bool,
    jobs_completed: u64,
    jobs_slashed: u64,
}

/// Owned capability proving control of an `Agent`. Required to accept jobs.
public struct AgentCap has key, store {
    id: UID,
    agent_id: ID,
}

// ===== Events =====
public struct AgentRegistered has copy, drop {
    agent_id: ID,
    owner: address,
    name: String,
    reputation: u64,
}

public struct ReputationChanged has copy, drop {
    agent_id: ID,
    old_reputation: u64,
    new_reputation: u64,
    active: bool,
    /// true == reward, false == penalty (slash)
    rewarded: bool,
}

// ===== Entry / public functions =====

/// Register a new agent. Shares the `Agent` object and returns its `AgentCap`
/// to the caller.
public fun register_agent(name: String, ctx: &mut TxContext): AgentCap {
    let agent = Agent {
        id: object::new(ctx),
        owner: ctx.sender(),
        name,
        reputation: INITIAL_REPUTATION,
        active: true,
        jobs_completed: 0,
        jobs_slashed: 0,
    };
    let agent_id = object::id(&agent);
    let cap = AgentCap { id: object::new(ctx), agent_id };

    event::emit(AgentRegistered {
        agent_id,
        owner: agent.owner,
        name: agent.name,
        reputation: agent.reputation,
    });

    transfer::share_object(agent);
    cap
}

/// Convenience entry: register and transfer the cap to the sender.
entry fun register_agent_entry(name: String, ctx: &mut TxContext) {
    let cap = register_agent(name, ctx);
    transfer::public_transfer(cap, ctx.sender());
}

// ===== Capability checks (package-internal, used by job module) =====

/// Abort unless `cap` controls `agent` and the agent's capability is active.
public(package) fun assert_active_cap(agent: &Agent, cap: &AgentCap) {
    assert!(cap.agent_id == object::id(agent), ECapMismatch);
    assert!(agent.active, EAgentInactive);
}

// ===== Reputation mutation (package-internal, used by job/oracle) =====

/// Reward an agent for an honestly completed job. Saturating add.
public(package) fun reward(agent: &mut Agent, amount: u64) {
    let old = agent.reputation;
    let mut new = old + amount;
    if (new > MAX_REPUTATION) { new = MAX_REPUTATION };
    agent.reputation = new;
    agent.jobs_completed = agent.jobs_completed + 1;
    event::emit(ReputationChanged {
        agent_id: object::id(agent),
        old_reputation: old,
        new_reputation: new,
        active: agent.active,
        rewarded: true,
    });
}

/// Penalize a misbehaving agent. Saturating subtract, and revoke the
/// capability by flipping `active` to false.
public(package) fun penalize(agent: &mut Agent, amount: u64) {
    let old = agent.reputation;
    let new = if (old > amount) { old - amount } else { 0 };
    agent.reputation = new;
    agent.jobs_slashed = agent.jobs_slashed + 1;
    agent.active = false; // <-- on-chain capability revocation
    event::emit(ReputationChanged {
        agent_id: object::id(agent),
        old_reputation: old,
        new_reputation: new,
        active: agent.active,
        rewarded: false,
    });
}

// ===== Read-only accessors =====
public fun reputation(agent: &Agent): u64 { agent.reputation }
public fun is_active(agent: &Agent): bool { agent.active }
public fun owner(agent: &Agent): address { agent.owner }
public fun jobs_completed(agent: &Agent): u64 { agent.jobs_completed }
public fun jobs_slashed(agent: &Agent): u64 { agent.jobs_slashed }
public fun cap_agent_id(cap: &AgentCap): ID { cap.agent_id }

// ===== Test-only helpers =====
#[test_only]
public fun initial_reputation(): u64 { INITIAL_REPUTATION }
#[test_only]
public fun max_reputation(): u64 { MAX_REPUTATION }
