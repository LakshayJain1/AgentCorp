'use client';

import { ShieldQuestion, ClipboardList, Wallet } from 'lucide-react';
import { useApprovalStore, type ApprovalRequest } from '@/engine/approvals';
import { useGameStore } from '@/store/gameStore';
import PromptModal from '@/components/PromptModal';

const HEADING: Record<ApprovalRequest['risk'], string> = {
  external: 'Wants to act outside AgentCorp',
  exec: 'Wants to run a command',
  write: 'Wants to change files',
  plan: 'Proposed plan',
  spend: 'This would cost money',
};

function ApprovalModal({ p, queued }: { p: ApprovalRequest; queued: number }) {
  const decide = useApprovalStore((s) => s.decide);
  const agent = useGameStore((s) => s.agents.find((a) => a.id === p.agentId));
  const Icon = p.risk === 'plan' ? ClipboardList : p.risk === 'spend' ? Wallet : ShieldQuestion;
  const canAlways = p.risk === 'external';

  return (
    // Escape is deliberately NOT wired to "allow": dismissing a request means denying it.
    <PromptModal label={p.title} testId="approval-card" onEscape={() => decide(p.id, 'deny')} wide={p.risk === 'plan'}>
      <div className="p-5 overflow-y-auto">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-400/20 to-orange-400/20 flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4 text-amber-400" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-navy/45 uppercase tracking-wider">
              {agent ? `${agent.name}: ` : ''}{HEADING[p.risk]}
            </p>
            <h2 className="text-sm font-semibold text-navy">{p.title}</h2>
          </div>
          {queued > 0 && <span className="ml-auto text-[11px] text-navy/40 shrink-0">+{queued} more waiting</span>}
        </div>

        {p.items && p.items.length > 0 && (
          <ol className="space-y-1.5 mb-3 list-decimal list-inside text-xs text-navy/80" data-testid="approval-items">
            {p.items.map((it, i) => <li key={i} className="break-words">{it}</li>)}
          </ol>
        )}
        {p.detail && (
          <p className="text-xs text-navy/60 mb-2 whitespace-pre-wrap break-words">{p.detail}</p>
        )}
        {p.preview && (
          <pre className="text-[11px] text-navy/70 bg-black/20 border border-navy/10 rounded-xl p-3 whitespace-pre-wrap break-words max-h-48 overflow-auto font-mono" data-testid="approval-preview">{p.preview}</pre>
        )}
      </div>

      <div className="flex flex-wrap justify-end gap-2 px-5 py-3 border-t border-navy/10">
        <button
          onClick={() => decide(p.id, 'deny')}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-400 hover:bg-rose-500/10 cursor-pointer transition-colors"
        >
          {p.denyLabel ?? 'Deny'}
        </button>
        {canAlways && (
          <button
            onClick={() => decide(p.id, 'allow_always')}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-navy/10 hover:bg-white/10 text-navy/70 cursor-pointer transition-colors"
          >
            Always allow this
          </button>
        )}
        <button
          onClick={() => decide(p.id, 'allow_once')}
          className="px-4 py-1.5 rounded-full text-xs font-medium bg-black text-white hover:bg-[#121212] shadow-sm cursor-pointer"
        >
          {p.approveLabel ?? 'Allow once'}
        </button>
      </div>
    </PromptModal>
  );
}

/** The agent wants to do X: allow? Shown one at a time as a pop-up, oldest first. */
export default function ApprovalPrompts() {
  const pending = useApprovalStore((s) => s.pending);
  const first = pending[0];
  if (!first) return null;
  return <ApprovalModal key={first.id} p={first} queued={pending.length - 1} />;
}
