import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConnectButton, useCurrentAccount, useSignAndExecuteTransaction } from '@mysten/dapp-kit';
import { Transaction } from '@mysten/sui/transactions';
import type { AppConfig, AgentView, JobView, DemoEvent, WalletEvent, WalletState } from './types';
import {
  fetchConfig,
  fetchState,
  streamDemo,
  fetchWalletState,
  streamWalletDemo,
  ownerRevoke,
} from './api';
import {
  AgentCard,
  JobRow,
  FeedConsole,
  SentinelMeter,
  LiveWorker,
  PolicyCard,
  ActivityLog,
  WalletFeed,
  Pill,
  short,
} from './components';

type RunMode = 'honest' | 'rogue' | null;
type WorkerState = 'idle' | 'working' | 'slashed' | 'completed';

export default function App() {
  const [cfg, setCfg] = useState<AppConfig | null>(null);
  const [agents, setAgents] = useState<AgentView[]>([]);
  const [jobs, setJobs] = useState<JobView[]>([]);
  const [events, setEvents] = useState<DemoEvent[]>([]);
  const [running, setRunning] = useState<RunMode>(null);
  const [sentinel, setSentinel] = useState<DemoEvent | null>(null);
  const [flash, setFlash] = useState(false);

  const [liveName, setLiveName] = useState('');
  const [liveRep, setLiveRep] = useState(1000);
  const [liveActive, setLiveActive] = useState(true);
  const [workerState, setWorkerState] = useState<WorkerState>('idle');

  const feedRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(() => {
    fetchState()
      .then((s) => {
        setAgents(s.agents);
        setJobs(s.jobs);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchConfig().then(setCfg).catch(() => {});
    refresh();
  }, [refresh]);

  useEffect(() => {
    feedRef.current?.scrollTo({ top: 0 });
  }, [events.length]);

  const onEvent = useCallback(
    (e: DemoEvent) => {
      setEvents((prev) => [e, ...prev]);
      if (e.step === 'register') {
        setLiveName((e.data?.name as string) ?? 'WorkerBot');
        setLiveRep(1000);
        setLiveActive(true);
        setWorkerState('working');
      }
      if (e.step === 'sentinel') setSentinel(e);
      if (e.step === 'verdict') {
        if (e.status === 'slash') {
          setWorkerState('slashed');
          setFlash(true);
          setTimeout(() => setFlash(false), 1200);
        } else {
          setWorkerState('completed');
        }
      }
      if (e.step === 'state' && e.data?.agent) {
        const a = e.data.agent as AgentView;
        setLiveRep(a.reputation);
        setLiveActive(a.active);
      }
    },
    [],
  );

  const start = useCallback(
    (mode: 'honest' | 'rogue') => {
      if (running) return;
      setRunning(mode);
      setEvents([]);
      setSentinel(null);
      setWorkerState('idle');
      streamDemo(
        mode,
        onEvent,
        () => {
          setRunning(null);
          refresh();
        },
        () => {
          setRunning(null);
          refresh();
        },
      );
    },
    [running, onEvent, refresh],
  );

  return (
    <div className={`min-h-screen ${flash ? 'animate-slashflash' : ''}`}>
      <Header cfg={cfg} />
      <Hero />

      <WalletSection cfg={cfg} />

      <main className="mx-auto max-w-7xl px-4 pt-4 pb-20 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
        {/* Left: registered agents */}
        <section className="lg:col-span-3 space-y-4">
          <PanelTitle>Agents on Aegis</PanelTitle>
          {agents.length === 0 && <Empty>No agents yet — run the demo.</Empty>}
          <div className="space-y-4">
            {agents.map((a) => (
              <AgentCard key={a.id} a={a} flash={flash && !a.active} />
            ))}
          </div>
        </section>

        {/* Center: the magic moment */}
        <section className="lg:col-span-6 space-y-6">
          <DemoControls running={running} start={start} />
          <LiveWorker name={liveName} reputation={liveRep} active={liveActive} state={workerState} />
          {sentinel && <SentinelMeter event={sentinel} />}
          <FeedConsole events={events} cfg={cfg} live={!!running} feedRef={feedRef} />
        </section>

        {/* Right: jobs + wallet action */}
        <section className="lg:col-span-3 space-y-4">
          <PanelTitle>Jobs</PanelTitle>
          {jobs.length === 0 && <Empty>No jobs yet.</Empty>}
          <div className="space-y-3">
            {jobs.map((j) => (
              <JobRow key={j.id} j={j} cfg={cfg} />
            ))}
          </div>
          <PostJobFromWallet cfg={cfg} onPosted={refresh} />
        </section>
      </main>

      <Footer cfg={cfg} />
    </div>
  );
}

function Header({ cfg }: { cfg: AppConfig | null }) {
  return (
    <header className="sticky top-0 z-20 backdrop-blur bg-ink/70 border-b border-edge">
      <div className="mx-auto max-w-7xl px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-aegis/20 border border-aegis/40 grid place-items-center text-aegis font-bold">
            Æ
          </div>
          <div className="leading-normal">
            <div className="font-semibold leading-snug">
              Aegis <span className="text-slate-500 font-normal">· trust & settlement for the agent economy</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              {cfg ? (
                <>
                  <Pill tone="aegis">{cfg.network}</Pill>
                  <a href={`${cfg.explorerBase}/object/${cfg.packageId}`} target="_blank" rel="noreferrer">
                    package {short(cfg.packageId)} ↗
                  </a>
                </>
              ) : (
                'connecting…'
              )}
            </div>
          </div>
        </div>
        <ConnectButton />
      </div>
    </header>
  );
}

function Hero() {
  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 pb-8">
      <h1 className="text-2xl md:text-3xl font-semibold tracking-tight leading-[1.15] space-y-3">
        <span className="block">
          Every agent project makes <span className="text-slate-400">your</span> agent safe.
        </span>
        <span className="block">
          Aegis lets two agents safely{' '}
          <span className="whitespace-nowrap">
            <span className="text-aegis">do business</span>.
          </span>
        </span>
      </h1>
      <p className="mt-4 text-slate-400 max-w-3xl leading-relaxed">
        Agents discover, hire, and pay each other on Sui. A behavioral oracle scores their conduct in
        real time — misbehaving agents get their escrow slashed, reputation crashed, and on-chain
        capability revoked. Reputation + recourse is the missing keystone of the agentic web.
      </p>
    </div>
  );
}

function DemoControls({ running, start }: { running: RunMode; start: (m: 'honest' | 'rogue') => void }) {
  return (
    <div className="rounded-xl border border-edge bg-panel p-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <button
          onClick={() => start('rogue')}
          disabled={!!running}
          className="flex-1 rounded-lg bg-danger/90 hover:bg-danger disabled:opacity-50 text-white font-semibold py-3 transition"
        >
          {running === 'rogue' ? 'Running…' : '▶ Run Rogue Demo (hire → slash → revoke)'}
        </button>
        <button
          onClick={() => start('honest')}
          disabled={!!running}
          className="flex-1 rounded-lg bg-good/90 hover:bg-good disabled:opacity-50 text-ink font-semibold py-3 transition"
        >
          {running === 'honest' ? 'Running…' : '▶ Run Honest Demo (hire → complete → pay)'}
        </button>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">
        Each run registers a fresh worker agent and drives the full loop live on Sui testnet. The rogue
        worker’s misbehavior emerges from the LLM; the Sentinel oracle detects it independently.
      </p>
    </div>
  );
}

// ============================================================================
// Autonomous Agent Wallet — Sui Overflow 2026, Agentic Web Sub-track 2
// ============================================================================

function WalletSection({ cfg }: { cfg: AppConfig | null }) {
  const [wstate, setWstate] = useState<WalletState | null>(null);
  const [events, setEvents] = useState<WalletEvent[]>([]);
  const [running, setRunning] = useState<'autonomous' | 'owner' | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [revokeMsg, setRevokeMsg] = useState<string | null>(null);
  const feedRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(() => {
    fetchWalletState()
      .then(setWstate)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useEffect(() => {
    feedRef.current?.scrollTo({ top: 0 });
  }, [events.length]);

  const start = useCallback(
    (mode: 'autonomous' | 'owner') => {
      if (running) return;
      setRunning(mode);
      setEvents([]);
      setRevokeMsg(null);
      streamWalletDemo(
        mode,
        (e) => {
          setEvents((prev) => [e, ...prev]);
          if (e.step === 'grant' || e.step === 'trade' || e.step === 'revoke' || e.step === 'state') {
            setTimeout(refresh, 800);
          }
        },
        () => {
          setRunning(null);
          refresh();
        },
        () => {
          setRunning(null);
          refresh();
        },
      );
    },
    [running, refresh],
  );

  const revoke = useCallback(() => {
    setRevoking(true);
    setRevokeMsg(null);
    ownerRevoke()
      .then((r) => {
        setRevokeMsg(r.ok ? `Revoked ↗ ${r.url}` : r.error ?? 'no active mandate');
        setTimeout(refresh, 1200);
      })
      .catch((e) => setRevokeMsg(e.message))
      .finally(() => setRevoking(false));
  }, [refresh]);

  const policyActive = !!wstate?.policy?.active;

  return (
    <section className="border-y border-edge bg-gradient-to-b from-aegis/[0.04] to-transparent">
      <div className="mx-auto max-w-7xl px-4 py-8">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone="aegis">Sub-track 2</Pill>
          <h2 className="text-xl md:text-2xl font-semibold tracking-tight">Autonomous Agent Wallet</h2>
        </div>
        <p className="mt-2 max-w-3xl text-sm text-slate-400 leading-relaxed">
          A DAO or fund delegates bounded treasury operations to an AI agent <b>without handing over the
          keys</b>: a capped, DeepBook-scoped, expiring mandate enforced in Move. The agent autonomously
          trades on DeepBook — and the instant it tries to breach its budget or scope, the Sentinel
          oracle <b>revokes it on the spot</b>. The owner keeps a manual kill switch too.
        </p>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Controls + mandate */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-xl border border-edge bg-panel p-4 space-y-3">
              <button
                onClick={() => start('autonomous')}
                disabled={!!running}
                className="w-full rounded-lg bg-danger/90 hover:bg-danger disabled:opacity-50 text-white font-semibold py-3 transition"
              >
                {running === 'autonomous' ? 'Running…' : '▶ Autonomous Wallet Demo'}
              </button>
              <p className="text-[11px] text-slate-500 -mt-1">
                grant → real DeepBook order → over-budget blocked → scope blocked → <b>oracle auto-revoke</b>
              </p>
              <button
                onClick={() => start('owner')}
                disabled={!!running}
                className="w-full rounded-lg bg-aegis/15 border border-aegis/40 hover:bg-aegis/25 disabled:opacity-50 text-aegis font-semibold py-2.5 transition text-sm"
              >
                {running === 'owner' ? 'Running…' : '▶ Grant + Trade (arm owner kill switch)'}
              </button>
              <button
                onClick={revoke}
                disabled={revoking || !policyActive}
                className="w-full rounded-lg bg-ink border border-danger/50 hover:bg-danger/10 disabled:opacity-40 text-danger font-semibold py-2.5 transition text-sm"
                title={policyActive ? 'Owner calls revoke_policy' : 'No active mandate to revoke'}
              >
                {revoking ? 'Revoking…' : '⛔ Revoke (owner kill switch)'}
              </button>
              {revokeMsg && (
                <div className="text-[11px] text-slate-400 break-words">
                  {revokeMsg.startsWith('Revoked') && cfg ? (
                    <a href={revokeMsg.split('↗ ')[1]} target="_blank" rel="noreferrer" className="text-danger">
                      owner revoke tx ↗
                    </a>
                  ) : (
                    revokeMsg
                  )}
                </div>
              )}
            </div>
            <PolicyCard policy={wstate?.policy ?? null} cfg={cfg} />
          </div>

          {/* Live wallet feed */}
          <div className="lg:col-span-5">
            <WalletFeed events={events} cfg={cfg} live={!!running} feedRef={feedRef} />
          </div>

          {/* On-chain activity log */}
          <div className="lg:col-span-3">
            <ActivityLog activity={wstate?.activity ?? []} cfg={cfg} />
          </div>
        </div>
      </div>
    </section>
  );
}

function PostJobFromWallet({ cfg, onPosted }: { cfg: AppConfig | null; onPosted: () => void }) {
  const account = useCurrentAccount();
  const { mutate: signAndExecute, isPending } = useSignAndExecuteTransaction();
  const [desc, setDesc] = useState('Translate this spec to Spanish');
  const [reward, setReward] = useState('0.02');
  const [digest, setDigest] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (!cfg) return null;

  const post = () => {
    setErr(null);
    setDigest(null);
    const mist = BigInt(Math.round(parseFloat(reward) * 1e9));
    const tx = new Transaction();
    const [coin] = tx.splitCoins(tx.gas, [tx.pure.u64(mist)]);
    tx.moveCall({
      target: `${cfg.packageId}::job::post_job`,
      arguments: [coin, tx.pure.string(desc)],
    });
    signAndExecute(
      { transaction: tx },
      {
        onSuccess: (r) => {
          setDigest(r.digest);
          setTimeout(onPosted, 1500);
        },
        onError: (e) => setErr(e.message),
      },
    );
  };

  return (
    <div className="rounded-xl border border-edge bg-panel p-4">
      <div className="text-sm font-medium mb-1">Post a job from your wallet</div>
      <p className="text-[11px] text-slate-500 mb-2">
        A real escrowed transaction signed by your connected wallet.
      </p>
      {!account ? (
        <div className="text-xs text-slate-500">Connect a testnet wallet above to post a job.</div>
      ) : (
        <div className="space-y-2">
          <input
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            className="w-full rounded-lg bg-ink border border-edge px-3 py-2 text-sm"
            placeholder="job description"
          />
          <div className="flex gap-2">
            <input
              value={reward}
              onChange={(e) => setReward(e.target.value)}
              className="w-24 rounded-lg bg-ink border border-edge px-3 py-2 text-sm"
            />
            <button
              onClick={post}
              disabled={isPending}
              className="flex-1 rounded-lg bg-aegis/90 hover:bg-aegis disabled:opacity-50 text-ink font-semibold text-sm transition"
            >
              {isPending ? 'Signing…' : 'Escrow & post'}
            </button>
          </div>
          {digest && (
            <a
              className="text-[11px]"
              href={`${cfg.explorerBase}/tx/${digest}`}
              target="_blank"
              rel="noreferrer"
            >
              posted ↗ {short(digest)}
            </a>
          )}
          {err && <div className="text-[11px] text-danger break-words">{err}</div>}
        </div>
      )}
    </div>
  );
}

function PanelTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-2 mb-1 text-xs uppercase tracking-wider text-slate-500 font-semibold">{children}</h2>;
}
function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-dashed border-edge p-4 text-sm text-slate-500">{children}</div>;
}

function Footer({ cfg }: { cfg: AppConfig | null }) {
  return (
    <footer className="border-t border-edge">
      <div className="mx-auto max-w-7xl px-4 py-6 text-[11px] text-slate-500 flex flex-wrap gap-x-6 gap-y-1">
        <span>Sui Move · Walrus · @mysten/dapp-kit · LLM-driven agents (Groq)</span>
        {cfg && (
          <>
            <span>oracle {short(cfg.addresses.oracle)}</span>
            <span>requester {short(cfg.addresses.requester)}</span>
            <span>worker {short(cfg.addresses.worker)}</span>
          </>
        )}
        <span className="text-slate-600">
          Behavioral engine: zero-trust POMDP (Sentinel-Z lineage), ported on-chain.
        </span>
      </div>
    </footer>
  );
}
