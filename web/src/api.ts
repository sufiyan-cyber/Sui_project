import type { AppConfig, AgentView, JobView, DemoEvent, WalletEvent, WalletState } from './types';

// In dev, leave VITE_API_BASE empty and Vite proxies /api → localhost:8787.
// In production (e.g. Vercel), set VITE_API_BASE to the deployed backend URL.
const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '');

export async function fetchConfig(): Promise<AppConfig> {
  const r = await fetch(`${API_BASE}/api/config`);
  if (!r.ok) throw new Error('config fetch failed');
  return r.json();
}

export async function fetchState(): Promise<{ agents: AgentView[]; jobs: JobView[] }> {
  const r = await fetch(`${API_BASE}/api/state`);
  if (!r.ok) throw new Error('state fetch failed');
  return r.json();
}

/** Stream the demo loop via SSE. Returns an unsubscribe function. */
export function streamDemo(
  mode: 'honest' | 'rogue',
  onEvent: (e: DemoEvent) => void,
  onEnd: () => void,
  onError: (msg: string) => void,
): () => void {
  const es = new EventSource(`${API_BASE}/api/demo?mode=${mode}`);
  es.onmessage = (m) => {
    try {
      onEvent(JSON.parse(m.data) as DemoEvent);
    } catch {
      /* ignore keepalive */
    }
  };
  es.addEventListener('end', () => {
    es.close();
    onEnd();
  });
  es.onerror = () => {
    es.close();
    onError('stream disconnected');
  };
  return () => es.close();
}

// ===== Autonomous Agent Wallet (Sub-track 2) =====

export async function fetchWalletState(): Promise<WalletState> {
  const r = await fetch(`${API_BASE}/api/wallet/state`);
  if (!r.ok) throw new Error('wallet state fetch failed');
  return r.json();
}

/** Owner manual kill switch — revoke the latest active mandate (server signs as owner). */
export async function ownerRevoke(): Promise<{ ok: boolean; digest?: string; url?: string; error?: string }> {
  const r = await fetch(`${API_BASE}/api/wallet/revoke`);
  return r.json();
}

/** Stream the agent-wallet demo via SSE. Returns an unsubscribe function. */
export function streamWalletDemo(
  mode: 'autonomous' | 'owner',
  onEvent: (e: WalletEvent) => void,
  onEnd: () => void,
  onError: (msg: string) => void,
): () => void {
  const es = new EventSource(`${API_BASE}/api/wallet/demo?mode=${mode}`);
  es.onmessage = (m) => {
    try {
      onEvent(JSON.parse(m.data) as WalletEvent);
    } catch {
      /* ignore keepalive */
    }
  };
  es.addEventListener('end', () => {
    es.close();
    onEnd();
  });
  es.onerror = () => {
    es.close();
    onError('stream disconnected');
  };
  return () => es.close();
}
