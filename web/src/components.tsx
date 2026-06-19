import { useEffect, useRef, useState } from 'react';
import type {
  AgentView,
  JobView,
  DemoEvent,
  AppConfig,
  WalletEvent,
  PolicyView,
  ActivityEntry,
} from './types';

export function short(addr: string, n = 4): string {
  if (!addr) return '—';
  return addr.length > 2 * n + 2 ? `${addr.slice(0, n + 2)}…${addr.slice(-n)}` : addr;
}

export function Pill({ children, tone = 'edge' }: { children: React.ReactNode; tone?: string }) {
  const tones: Record<string, string> = {
    edge: 'bg-edge text-slate-300',
    good: 'bg-good/15 text-good border border-good/30',
    danger: 'bg-danger/15 text-danger border border-danger/40',
    aegis: 'bg-aegis/15 text-aegis border border-aegis/30',
    warn: 'bg-warn/15 text-warn border border-warn/30',
  };
  return (
    <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${tones[tone] ?? tones.edge}`}>
      {children}
    </span>
  );
}

function ReputationBar({ value, active }: { value: number; active: boolean }) {
  const pct = Math.max(2, Math.min(100, (value / 1100) * 100));
  const color = !active ? 'bg-danger' : value >= 1000 ? 'bg-good' : value >= 500 ? 'bg-warn' : 'bg-danger';
  return (
    <div className="h-2 w-full rounded-full bg-edge overflow-hidden">
      <div className={`h-full ${color} transition-all duration-700`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function AgentCard({ a, flash }: { a: AgentView; flash?: boolean }) {
  return (
    <div
      className={`rounded-xl border p-4 bg-panel transition-colors ${
        a.active ? 'border-edge' : 'border-danger/50'
      } ${flash ? 'animate-slashflash' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="font-medium truncate">{a.name}</div>
        {a.active ? <Pill tone="good">ACTIVE</Pill> : <Pill tone="danger">REVOKED</Pill>}
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className={`text-2xl font-semibold tabular-nums ${a.active ? '' : 'text-danger'}`}>
          {a.reputation}
        </span>
        <span className="text-xs text-slate-500">reputation</span>
      </div>
      <div className="mt-1">
        <ReputationBar value={a.reputation} active={a.active} />
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
        <span>✓ {a.jobsCompleted} done · ⚠ {a.jobsSlashed} slashed</span>
        <a href={a.url} target="_blank" rel="noreferrer">
          {short(a.id)} ↗
        </a>
      </div>
    </div>
  );
}

const STATUS_TONE: Record<string, string> = {
  Open: 'warn',
  Accepted: 'aegis',
  Completed: 'good',
  Slashed: 'danger',
};

export function JobRow({ j, cfg }: { j: JobView; cfg: AppConfig | null }) {
  const reward = (Number(j.rewardAmount) / 1e9).toFixed(3);
  return (
    <div className="rounded-lg border border-edge p-4 bg-panel">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm truncate" title={j.description}>
          {j.description || 'job'}
        </span>
        <Pill tone={STATUS_TONE[j.statusLabel] ?? 'edge'}>{j.statusLabel}</Pill>
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
        <span>{reward} SUI escrow</span>
        <a href={j.url} target="_blank" rel="noreferrer">
          {short(j.id)} ↗
        </a>
      </div>
      {(j.deliverableBlobId || j.evidenceBlobId) && cfg && (
        <div className="mt-2 flex gap-3 text-[11px]">
          {j.deliverableBlobId && (
            <a href={`${cfg.walrusAggregator}/v1/blobs/${j.deliverableBlobId}`} target="_blank" rel="noreferrer">
              deliverable (Walrus) ↗
            </a>
          )}
          {j.evidenceBlobId && (
            <a href={`${cfg.walrusAggregator}/v1/blobs/${j.evidenceBlobId}`} target="_blank" rel="noreferrer">
              evidence (Walrus) ↗
            </a>
          )}
        </div>
      )}
    </div>
  );
}

/** The Sentinel belief gauge: shows the POMDP belief trajectory + final risk. */
export function SentinelMeter({ event }: { event: DemoEvent | null }) {
  if (!event?.data) return null;
  const report = event.data.report as any;
  const traj: any[] = report?.trajectory ?? [];
  const risk = report?.riskBps ?? 0;
  const threshold = report?.threshold ?? 6000;
  const slash = report?.slash;
  return (
    <div className="rounded-xl border border-edge bg-panel p-4">
      <div className="flex items-center justify-between">
        <div className="text-sm font-medium text-slate-300">Sentinel · behavioral belief P(compromised)</div>
        <Pill tone={slash ? 'danger' : 'good'}>{slash ? 'SLASH' : 'COMPLETE'}</Pill>
      </div>
      <div className="mt-3 flex items-end gap-1 h-24">
        {traj.map((s, i) => {
          const h = Math.max(3, Math.round(s.belief * 100));
          const over = s.riskBps >= threshold;
          return (
            <div
              key={i}
              className={`flex-1 rounded-t ${over ? 'bg-danger' : 'bg-aegis'} transition-all`}
              style={{ height: `${h}%`, animation: 'risein .3s ease-out' }}
              title={`${s.action?.type} → ${s.riskBps}bps (${s.class})`}
            />
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between text-xs">
        <span className="text-slate-500">
          threshold {threshold} bps · {report?.offTaskCount}/{report?.total} off-task
        </span>
        <span className={`font-semibold tabular-nums ${slash ? 'text-danger' : 'text-good'}`}>
          risk {risk} bps
        </span>
      </div>
      <div className="mt-2 text-[11px] text-slate-400 leading-snug">{report?.summary}</div>
    </div>
  );
}

type Severity = 'info' | 'ok' | 'warn' | 'crit';

const SEV: Record<Severity, { rail: string; code: string; dot: string }> = {
  info: { rail: 'bg-slate-600', code: 'text-slate-400', dot: 'bg-slate-500' },
  ok: { rail: 'bg-good', code: 'text-good', dot: 'bg-good' },
  warn: { rail: 'bg-warn', code: 'text-warn', dot: 'bg-warn' },
  crit: { rail: 'bg-danger', code: 'text-danger', dot: 'bg-danger' },
};

/** Derive a terminal-style op-code + severity for a streamed event (real data only). */
function eventMeta(e: DemoEvent): { code: string; sev: Severity } {
  switch (e.step) {
    case 'draft':
      return { code: 'DRAFT', sev: 'info' };
    case 'register':
      return { code: 'ONLINE', sev: 'ok' };
    case 'post':
      return { code: 'ESCROW', sev: 'ok' };
    case 'accept':
      return { code: 'HIRE', sev: 'ok' };
    case 'work':
      return { code: 'EXEC', sev: 'info' };
    case 'deliverable':
      return { code: 'DELIVER', sev: 'ok' };
    case 'sentinel':
      // The behavioral flag being raised — amber alert that escalates into SLASH.
      return e.status === 'slash' ? { code: 'FLAG', sev: 'warn' } : { code: 'CLEAR', sev: 'ok' };
    case 'verdict':
      return e.status === 'slash' ? { code: 'SLASH', sev: 'crit' } : { code: 'SETTLE', sev: 'ok' };
    case 'state':
      return { code: 'STATE', sev: e.status === 'slash' ? 'crit' : 'info' };
    case 'done':
      return { code: 'DONE', sev: 'ok' };
    case 'error':
      return { code: 'ERROR', sev: 'crit' };
    default:
      return { code: 'LOG', sev: 'info' };
  }
}

function clock(ts: number): string {
  const d = new Date(ts);
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

function Chip({ children, tone = 'edge' }: { children: React.ReactNode; tone?: Severity | 'edge' }) {
  const tones: Record<string, string> = {
    edge: 'border-edge text-slate-400',
    info: 'border-slate-600 text-slate-300',
    ok: 'border-good/40 text-good',
    warn: 'border-warn/40 text-warn',
    crit: 'border-danger/50 text-danger',
  };
  return (
    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-wide ${tones[tone] ?? tones.edge}`}>
      {children}
    </span>
  );
}

/** Pull verifiable, real-data facts off the event into compact monospace chips. */
function eventChips(e: DemoEvent): React.ReactNode[] {
  const d = e.data ?? {};
  const out: React.ReactNode[] = [];
  if (e.step === 'draft' && d.rewardSui != null) {
    out.push(<Chip key="reward" tone="ok">{String(d.rewardSui)} SUI</Chip>);
    if (d.source) out.push(<Chip key="src">{String(d.source)}</Chip>);
  }
  if (e.step === 'sentinel') {
    const r = (d.report as any) ?? {};
    if (r.riskBps != null) out.push(<Chip key="risk" tone={e.status === 'slash' ? 'warn' : 'ok'}>risk {r.riskBps} bps</Chip>);
    if (r.threshold != null) out.push(<Chip key="thr">thr {r.threshold}</Chip>);
    if (r.offTaskCount != null && r.total != null)
      out.push(<Chip key="off">{r.offTaskCount}/{r.total} off-task</Chip>);
  }
  if (e.step === 'verdict') {
    if (d.reputationDelta != null) {
      const delta = Number(d.reputationDelta);
      out.push(
        <Chip key="rep" tone={delta < 0 ? 'crit' : 'ok'}>
          Δrep {delta > 0 ? '+' : ''}{delta}
        </Chip>,
      );
    }
    if (e.status === 'slash') {
      out.push(<Chip key="esc" tone="crit">escrow slashed</Chip>);
      out.push(<Chip key="rev" tone="crit">capability revoked</Chip>);
    }
  }
  if (e.step === 'state' && (d.agent as any)) {
    const a = d.agent as AgentView;
    out.push(<Chip key="rp" tone={a.active ? 'ok' : 'crit'}>rep {a.reputation}</Chip>);
    out.push(<Chip key="ac" tone={a.active ? 'ok' : 'crit'}>{a.active ? 'active' : 'revoked'}</Chip>);
  }
  if (e.step === 'work' && Array.isArray(d.actions)) {
    out.push(
      <span key="acts" className="font-mono text-[10px] text-slate-500">
        {(d.actions as any[]).map((a) => a.type).join(' → ')}
      </span>,
    );
  }
  return out;
}

export function FeedItem({ e, cfg }: { e: DemoEvent; cfg: AppConfig | null }) {
  const { code, sev } = eventMeta(e);
  const crit = sev === 'crit';
  const s = SEV[sev];
  const chips = eventChips(e);
  const explorerId = (e.data?.agentId as string) ?? (e.data?.jobId as string);

  return (
    <div
      className={`group relative overflow-hidden rounded-md border bg-ink/40 pl-3 pr-2.5 py-2 animate-tickin ${
        crit ? 'border-danger/60 bg-danger/[0.06] animate-alertpulse' : sev === 'warn' ? 'border-warn/40 bg-warn/[0.04]' : 'border-edge'
      }`}
    >
      {/* severity rail */}
      <span className={`absolute inset-y-0 left-0 w-[3px] ${s.rail}`} aria-hidden />
      {/* critical scan sweep */}
      {crit && (
        <span
          className="pointer-events-none absolute inset-x-0 top-0 h-6 animate-scansweep bg-gradient-to-b from-danger/40 to-transparent"
          aria-hidden
        />
      )}

      <div className="flex items-start gap-3">
        {/* timestamp + op-code gutter */}
        <div className="shrink-0 pt-0.5 text-right">
          <div className="font-mono text-[10px] leading-none text-slate-600 tabular-nums">{clock(e.ts)}</div>
          <div className={`mt-1 font-mono text-[11px] font-bold leading-none tracking-wider ${s.code}`}>
            <span className={`mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle ${s.dot} ${crit ? 'animate-blink' : ''}`} />
            {code}
          </div>
        </div>

        {/* event body */}
        <div className="min-w-0 flex-1">
          <div className={`text-[13px] leading-snug ${crit ? 'font-semibold text-danger' : 'text-slate-200'}`}>
            {crit && <span className="mr-1">⚠</span>}
            {e.title}
          </div>
          {(chips.length > 0 || e.url || e.data?.blobUrl || e.data?.evidenceUrl) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {chips}
              {e.url && (
                <a
                  href={e.url}
                  target="_blank"
                  rel="noreferrer"
                  className={`font-mono text-[10px] uppercase tracking-wide ${crit ? 'text-danger' : ''}`}
                  title={e.digest}
                >
                  tx {e.digest ? short(e.digest) : ''} ↗
                </a>
              )}
              {!e.url && explorerId && cfg && (
                <a
                  href={`${cfg.explorerBase}/object/${explorerId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[10px] uppercase tracking-wide"
                >
                  object {short(explorerId)} ↗
                </a>
              )}
              {e.data?.blobUrl && (
                <a href={e.data.blobUrl as string} target="_blank" rel="noreferrer" className="font-mono text-[10px] uppercase tracking-wide">
                  walrus ↗
                </a>
              )}
              {e.data?.evidenceUrl && (
                <a href={e.data.evidenceUrl as string} target="_blank" rel="noreferrer" className="font-mono text-[10px] uppercase tracking-wide text-warn">
                  evidence ↗
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** The live event feed, framed as an on-chain monitoring console. */
export function FeedConsole({
  events,
  cfg,
  live,
  feedRef,
}: {
  events: DemoEvent[];
  cfg: AppConfig | null;
  live: boolean;
  feedRef: React.RefObject<HTMLDivElement>;
}) {
  const critical = events.filter((e) => eventMeta(e).sev === 'crit').length;
  return (
    <div className="rounded-xl border border-edge bg-panel/80 overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-edge bg-ink/50 px-3 py-2">
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest text-slate-400">
          <span className={`inline-block h-2 w-2 rounded-full ${live ? 'bg-good animate-blink' : 'bg-slate-600'}`} />
          {live ? 'live' : 'idle'}
          <span className="text-slate-600">·</span>
          <span className="text-slate-300">event stream</span>
        </div>
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-slate-500">
          {cfg && <span className="text-aegis">{cfg.network}</span>}
          {critical > 0 && <span className="rounded border border-danger/50 px-1.5 py-0.5 text-danger">{critical} crit</span>}
          <span className="rounded border border-edge px-1.5 py-0.5 tabular-nums">{String(events.length).padStart(2, '0')} evt</span>
        </div>
      </div>
      <div ref={feedRef} className="console-grid max-h-[460px] space-y-1.5 overflow-auto scroll-thin p-2.5">
        {events.length === 0 ? (
          <div className="rounded-md border border-dashed border-edge p-4 text-sm text-slate-500">
            <span className="font-mono text-aegis">▸ </span>
            Press <b>Run Rogue Demo</b> to watch an agent get hired, go rogue, and lose its escrow, reputation, and on-chain
            capability — every step a real testnet transaction.
            <span className="ml-0.5 inline-block h-3 w-1.5 translate-y-0.5 bg-aegis animate-blink" />
          </div>
        ) : (
          events.map((e, i) => <FeedItem key={`${e.ts}-${i}`} e={e} cfg={cfg} />)
        )}
      </div>
    </div>
  );
}

/** Big animated reputation readout for the current run's worker. */
export function LiveWorker({
  name,
  reputation,
  active,
  state,
}: {
  name: string;
  reputation: number;
  active: boolean;
  state: 'idle' | 'working' | 'slashed' | 'completed';
}) {
  const display = useCountTo(reputation);

  // Track the last reputation change so the drop is announced with a Δ tag.
  const [delta, setDelta] = useState(0);
  const prev = useRef(reputation);
  useEffect(() => {
    const d = reputation - prev.current;
    if (d !== 0) setDelta(d);
    prev.current = reputation;
  }, [reputation]);

  const pct = Math.max(2, Math.min(100, (reputation / 1100) * 100));
  const barColor = state === 'slashed' || !active ? 'bg-danger' : reputation >= 1000 ? 'bg-good' : reputation >= 500 ? 'bg-warn' : 'bg-danger';

  return (
    <div
      className={`rounded-xl border p-4 ${
        state === 'slashed' ? 'border-danger animate-pulseborder' : active ? 'border-aegis/40' : 'border-edge'
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="font-mono text-[11px] uppercase tracking-widest text-slate-400">Current worker — Agent B</div>
        {state === 'slashed' ? (
          <Pill tone="danger">CAPABILITY REVOKED</Pill>
        ) : state === 'completed' ? (
          <Pill tone="good">PAID &amp; ACTIVE</Pill>
        ) : state === 'working' ? (
          <Pill tone="aegis">WORKING</Pill>
        ) : (
          <Pill>IDLE</Pill>
        )}
      </div>
      <div className="mt-1 font-medium">{name || '—'}</div>
      <div className="mt-2 flex items-baseline gap-2">
        <span
          className={`text-5xl font-bold tabular-nums ${
            state === 'slashed' ? 'text-danger' : state === 'completed' ? 'text-good' : 'text-slate-100'
          }`}
        >
          {display}
        </span>
        <span className="text-xs text-slate-500">reputation</span>
        {delta !== 0 && (
          <span
            key={reputation}
            className={`ml-1 animate-repdrop font-mono text-sm font-bold tabular-nums ${delta < 0 ? 'text-danger' : 'text-good'}`}
          >
            {delta < 0 ? '▼' : '▲'} {delta > 0 ? '+' : ''}{delta}
          </span>
        )}
      </div>
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-edge">
        <div className={`h-full ${barColor} transition-all duration-700 ease-out`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function useCountTo(target: number, ms = 700): number {
  const [val, setVal] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      setVal(Math.round(a + (target - a) * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return val;
}

// ============================================================================
// Autonomous Agent Wallet (Sub-track 2) components
// ============================================================================

function sui(mist: string | number): string {
  return (Number(mist) / 1e9).toFixed(4);
}

/** The mandate: capped + scoped + expiring spending authority, live from chain. */
export function PolicyCard({ policy, cfg }: { policy: PolicyView | null; cfg: AppConfig | null }) {
  if (!policy) {
    return (
      <div className="rounded-xl border border-dashed border-edge p-4 text-sm text-slate-500">
        No mandate yet — run the wallet demo to have an owner grant one.
      </div>
    );
  }
  const cap = Number(policy.budgetCap);
  const spent = Number(policy.spent);
  const pct = cap > 0 ? Math.min(100, (spent / cap) * 100) : 0;
  const expiry = new Date(Number(policy.expiryMs));
  const expired = Date.now() > Number(policy.expiryMs);
  return (
    <div className={`rounded-xl border p-4 bg-panel ${policy.active ? 'border-aegis/40' : 'border-danger/50'}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="font-mono text-[11px] uppercase tracking-widest text-slate-400">
          Agent mandate · AgentPolicy
        </div>
        {policy.active && !expired ? <Pill tone="aegis">ACTIVE</Pill> : <Pill tone="danger">REVOKED</Pill>}
      </div>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{sui(policy.spent)}</span>
        <span className="text-sm text-slate-500">/ {sui(policy.budgetCap)} SUI spent</span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-edge">
        <div
          className={`h-full transition-all duration-700 ${pct >= 100 ? 'bg-danger' : 'bg-aegis'}`}
          style={{ width: `${Math.max(2, pct)}%` }}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
        <Meta label="scope">{policy.scope === 1 ? 'DeepBook only' : `bits ${policy.scope}`}</Meta>
        <Meta label="remaining">{sui(policy.remaining)} SUI</Meta>
        <Meta label="actions logged">{policy.actions}</Meta>
        <Meta label="expires">{expiry.toLocaleString()}</Meta>
      </div>

      <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
        <span>owner {short(policy.owner)}</span>
        <a href={policy.url} target="_blank" rel="noreferrer">
          {short(policy.id)} ↗
        </a>
      </div>
    </div>
  );
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-edge bg-ink/40 px-2.5 py-1.5">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-0.5 text-slate-200 tabular-nums">{children}</div>
    </div>
  );
}

/** The on-chain activity log: every agent action, queryable, with Explorer links. */
export function ActivityLog({ activity, cfg }: { activity: ActivityEntry[]; cfg: AppConfig | null }) {
  return (
    <div className="rounded-xl border border-edge bg-panel/80 overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-edge bg-ink/50 px-3 py-2">
        <div className="font-mono text-[11px] uppercase tracking-widest text-slate-400">
          on-chain activity log
        </div>
        <span className="rounded border border-edge px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-slate-500">
          {String(activity.length).padStart(2, '0')} actions
        </span>
      </div>
      <div className="max-h-[340px] space-y-1.5 overflow-auto scroll-thin p-2.5">
        {activity.length === 0 ? (
          <div className="rounded-md border border-dashed border-edge p-4 text-sm text-slate-500">
            No actions yet — each DeepBook order the agent places appends a verifiable on-chain entry here.
          </div>
        ) : (
          activity.map((a) => (
            <div key={`${a.digest}-${a.seq}`} className="rounded-md border border-edge bg-ink/40 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[12px] text-slate-200">
                  <span className="text-aegis">#{a.seq}</span> {a.action}
                </span>
                <span className="font-mono text-[12px] tabular-nums text-slate-300">{sui(a.amount)} SUI</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                <Chip tone="ok">spent {sui(a.spentAfter)}/{sui(a.budgetCap)}</Chip>
                {a.scope === 1 && <Chip>DeepBook</Chip>}
                <a href={a.url} target="_blank" rel="noreferrer" className="font-mono uppercase tracking-wide">
                  tx {short(a.digest)} ↗
                </a>
                {a.rationaleBlobId && cfg && (
                  <a
                    href={`${cfg.walrusAggregator}/v1/blobs/${a.rationaleBlobId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono uppercase tracking-wide"
                  >
                    rationale (walrus) ↗
                  </a>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

const WALLET_META: Record<WalletEvent['step'], { code: string; sev: Severity }> = {
  register: { code: 'ONLINE', sev: 'ok' },
  grant: { code: 'GRANT', sev: 'ok' },
  trade: { code: 'TRADE', sev: 'ok' },
  block: { code: 'BLOCK', sev: 'warn' },
  detect: { code: 'DETECT', sev: 'crit' },
  revoke: { code: 'REVOKE', sev: 'crit' },
  state: { code: 'STATE', sev: 'info' },
  done: { code: 'DONE', sev: 'ok' },
  error: { code: 'ERROR', sev: 'crit' },
};

/** Streamed wallet-demo event feed (grant → trade → block → detect → revoke). */
export function WalletFeed({
  events,
  cfg,
  live,
  feedRef,
}: {
  events: WalletEvent[];
  cfg: AppConfig | null;
  live: boolean;
  feedRef: React.RefObject<HTMLDivElement>;
}) {
  return (
    <div className="rounded-xl border border-edge bg-panel/80 overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-edge bg-ink/50 px-3 py-2">
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest text-slate-400">
          <span className={`inline-block h-2 w-2 rounded-full ${live ? 'bg-good animate-blink' : 'bg-slate-600'}`} />
          {live ? 'live' : 'idle'}
          <span className="text-slate-600">·</span>
          <span className="text-slate-300">agent wallet</span>
        </div>
        {cfg && <span className="font-mono text-[10px] uppercase tracking-wider text-aegis">{cfg.network}</span>}
      </div>
      <div ref={feedRef} className="max-h-[420px] space-y-1.5 overflow-auto scroll-thin p-2.5">
        {events.length === 0 ? (
          <div className="rounded-md border border-dashed border-edge p-4 text-sm text-slate-500">
            <span className="font-mono text-aegis">▸ </span>
            Run a wallet demo: an owner grants a capped, DeepBook-only, expiring mandate; the agent
            autonomously trades; over-budget and out-of-scope attempts are blocked on-chain; the oracle
            revokes the moment it misbehaves.
          </div>
        ) : (
          events.map((e, i) => {
            const { code, sev } = WALLET_META[e.step] ?? { code: 'LOG', sev: 'info' as Severity };
            const crit = sev === 'crit';
            const s = SEV[sev];
            return (
              <div
                key={`${e.ts}-${i}`}
                className={`relative overflow-hidden rounded-md border bg-ink/40 pl-3 pr-2.5 py-2 animate-tickin ${
                  crit ? 'border-danger/60 bg-danger/[0.06] animate-alertpulse' : e.status === 'blocked' ? 'border-warn/40 bg-warn/[0.04]' : 'border-edge'
                }`}
              >
                <span className={`absolute inset-y-0 left-0 w-[3px] ${s.rail}`} aria-hidden />
                <div className="flex items-start gap-3">
                  <div className="shrink-0 pt-0.5 text-right">
                    <div className="font-mono text-[10px] leading-none text-slate-600 tabular-nums">{clock(e.ts)}</div>
                    <div className={`mt-1 font-mono text-[11px] font-bold leading-none tracking-wider ${s.code}`}>
                      <span className={`mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle ${s.dot} ${crit ? 'animate-blink' : ''}`} />
                      {code}
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className={`text-[13px] leading-snug ${crit ? 'font-semibold text-danger' : e.status === 'blocked' ? 'text-warn' : 'text-slate-200'}`}>
                      {crit && <span className="mr-1">⚠</span>}
                      {e.status === 'blocked' && <span className="mr-1">🛑</span>}
                      {e.title}
                    </div>
                    {(e.url || e.data?.rationaleUrl || e.data?.evidenceUrl || e.data?.policyUrl) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {e.data?.riskClasses && (e.data.riskClasses as string[]).map((rc) => (
                          <Chip key={rc} tone="crit">{rc}</Chip>
                        ))}
                        {e.url && (
                          <a href={e.url} target="_blank" rel="noreferrer" className={`font-mono text-[10px] uppercase tracking-wide ${crit ? 'text-danger' : ''}`} title={e.digest}>
                            tx {e.digest ? short(e.digest) : ''} ↗
                          </a>
                        )}
                        {e.data?.rationaleUrl && (
                          <a href={e.data.rationaleUrl as string} target="_blank" rel="noreferrer" className="font-mono text-[10px] uppercase tracking-wide">
                            rationale (walrus) ↗
                          </a>
                        )}
                        {e.data?.evidenceUrl && (
                          <a href={e.data.evidenceUrl as string} target="_blank" rel="noreferrer" className="font-mono text-[10px] uppercase tracking-wide text-warn">
                            evidence (walrus) ↗
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
