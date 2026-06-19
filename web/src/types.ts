export interface DemoEvent {
  step:
    | 'draft'
    | 'register'
    | 'post'
    | 'accept'
    | 'work'
    | 'deliverable'
    | 'sentinel'
    | 'verdict'
    | 'state'
    | 'done'
    | 'error';
  title: string;
  status: 'info' | 'ok' | 'slash' | 'complete' | 'error';
  digest?: string;
  url?: string;
  data?: Record<string, any>;
  ts: number;
}

export interface AgentView {
  id: string;
  owner: string;
  name: string;
  reputation: number;
  active: boolean;
  jobsCompleted: number;
  jobsSlashed: number;
  url: string;
}

export interface JobView {
  id: string;
  requester: string;
  worker: string;
  status: number;
  statusLabel: string;
  rewardAmount: string;
  escrowValue: string;
  deliverableBlobId: string;
  evidenceBlobId: string;
  description: string;
  url: string;
}

export interface AppConfig {
  network: string;
  packageId: string;
  oracleCapId: string;
  walrusAggregator: string;
  explorerBase: string;
  addresses: { oracle: string; requester: string; worker: string };
}

// ===== Autonomous Agent Wallet (Sub-track 2) =====

export interface WalletEvent {
  step: 'register' | 'grant' | 'trade' | 'block' | 'detect' | 'revoke' | 'state' | 'done' | 'error';
  title: string;
  status: 'info' | 'ok' | 'blocked' | 'crit' | 'complete' | 'error';
  digest?: string;
  url?: string;
  data?: Record<string, any>;
  ts: number;
}

export interface PolicyView {
  id: string;
  owner: string;
  agentId: string;
  budgetCap: string;
  spent: string;
  remaining: string;
  balance: string;
  expiryMs: string;
  scope: number;
  active: boolean;
  actions: number;
  url: string;
}

export interface ActivityEntry {
  policyId: string;
  agentId: string;
  seq: number;
  action: string;
  scope: number;
  amount: string;
  spentAfter: string;
  budgetCap: string;
  rationaleBlobId: string;
  timestampMs: string;
  digest: string;
  url: string;
}

export interface WalletState {
  policy: PolicyView | null;
  activity: ActivityEntry[];
  policyCount: number;
}
