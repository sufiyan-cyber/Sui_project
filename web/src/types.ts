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
