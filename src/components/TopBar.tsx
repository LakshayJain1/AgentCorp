'use client';

import { useGameStore } from '@/store/gameStore';
import BrandLogo from '@/components/BrandLogo'
import WorkspaceFolderButton from '@/components/WorkspaceFolderButton'
import { motion, AnimatePresence } from 'framer-motion';
import { useAuthUser } from '@/hooks/useAuthUser';
import { useMemo, useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useClerk } from '@clerk/nextjs';
import ScrumMeeting from '@/components/ScrumMeeting';
import { FREE_RUN_LIMIT, PLANS, usePlanStore } from '@/store/planStore';
import { Play, Pause, Search, Command, X, UserPlus, Copy, Check, Send, Mail } from 'lucide-react';

export default function TopBar() {
  const { user, isLoading } = useAuthUser();
  const isSignedIn = !isLoading && !!user;
  const router = useRouter();
  const { signOut } = useClerk();
  const simulation = useGameStore((s) => s.simulation);
  const setPaused = useGameStore((s) => s.setPaused);
  const agents = useGameStore((s) => s.agents);
  const tasks = useGameStore((s) => s.tasks);
  const projects = useGameStore((s) => s.deliverableProjects);
  const setSelectedAgent = useGameStore((s) => s.setSelectedAgent);
  const setSelectedTask = useGameStore((s) => s.setSelectedTask);
  const setCenterView = useGameStore((s) => s.setCenterView);

  const orgId = useGameStore((s) => s.orgId);
  const companyName = useGameStore((s) => s.companyName);
  const inviteEmails = useGameStore((s) => s.inviteEmails);
  const invitesSent = useGameStore((s) => s.invitesSent);
  const setClerkOrgId = useGameStore((s) => s.setClerkOrgId);
  const markInvitesSent = useGameStore((s) => s.markInvitesSent);

  const plan = usePlanStore((s) => s.plan);
  const runsUsed = usePlanStore((s) => s.runsUsed);
  const openPricing = usePlanStore((s) => s.openPricing);
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [emailDraft, setEmailDraft] = useState(['', '', '']);
  const [sendingInvites, setSendingInvites] = useState(false);
  const [inviteResult, setInviteResult] = useState<{ sent: string[]; failed: string[]; error?: string } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const inviteRef = useRef<HTMLDivElement>(null);

  // Pre-populate email draft from onboarding invites (only once, if not already sent)
  useEffect(() => {
    if (invitesSent || inviteEmails.length === 0) return;
    const timer = setTimeout(() => {
      setEmailDraft([inviteEmails[0] ?? '', inviteEmails[1] ?? '', inviteEmails[2] ?? '']);
    }, 0);
    return () => clearTimeout(timer);
  }, [inviteEmails, invitesSent]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (inviteRef.current && !inviteRef.current.contains(e.target as Node)) {
        setShowInvite(false);
      }
    };
    if (showInvite) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showInvite]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        boxRef.current?.querySelector('input')?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return { agents: [], tasks: [], projects: [], messages: [] as { id: string; from: string; text: string }[] };
    return {
      agents: agents.filter((a) => a.name.toLowerCase().includes(q) || a.role.toLowerCase().includes(q)).slice(0, 4),
      tasks: tasks.filter((t) => t.title.toLowerCase().includes(q)).slice(0, 4),
      projects: projects.filter((p) => p.title.toLowerCase().includes(q)).slice(0, 4),
      messages: [],
    };
  }, [query, agents, tasks, projects]);

  const hasResults = results.agents.length + results.tasks.length + results.projects.length > 0;

  return (
    <div className="glass-topbar px-5 py-2.5 flex items-center gap-3 z-30 shrink-0">
      {/* Left: Logo & Brand */}
      <div className="flex items-center gap-3 shrink-0">
        <BrandLogo size={36} className="shadow-none" />
        <div>
          <h1 className="text-sm font-bold text-navy flex items-center gap-2 font-display tracking-tight">
            AgentCorp
            <span className="text-[9px] bg-white/[0.06] text-navy/50 px-1.5 py-0.5 rounded-md font-medium border border-navy/5">v2.0</span>
          </h1>
          <p className="hidden md:block text-[10px] text-navy/50 font-medium">Autonomous Multi-Agent Workspace</p>
        </div>
      </div>

      {/* Center: Search Bar — hidden on small screens */}
      <div className="hidden md:flex flex-1 justify-center px-4">
        <div ref={boxRef} className="relative w-full max-w-xl">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-navy/30" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            placeholder="Search agents, deliverables, or conversations..."
            className="w-full pl-10 pr-16 py-2 text-sm glass-input text-navy rounded-full outline-none placeholder:text-navy/35 focus:ring-2 focus:ring-white/20 transition-all"
          />
          {query ? (
            <button onClick={() => setQuery('')} className="absolute right-10 top-1/2 -translate-y-1/2 p-1 hover:bg-white/5 rounded-full cursor-pointer">
              <X className="w-3.5 h-3.5 text-navy/40" />
            </button>
          ) : null}
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/[0.06] border border-navy/5">
            <Command className="w-2.5 h-2.5 text-navy/40" />
            <span className="text-[8px] text-navy/40 font-medium">K</span>
          </div>
          <AnimatePresence>
            {focused && query.trim().length >= 2 && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15 }}
                className="absolute top-full mt-2 left-0 right-0 bg-surface border border-navy/10 rounded-2xl shadow-xl p-2 z-50 max-h-80 overflow-y-auto"
              >
                {!hasResults && (
                  <p className="text-xs text-navy/40 px-3 py-2">No matches for “{query}”.</p>
                )}
                {results.agents.length > 0 && (
                  <div className="mb-1">
                    <p className="text-[10px] font-bold uppercase text-navy/40 px-3 py-1">Agents</p>
                    {results.agents.map((a) => (
                      <button
                        key={a.id}
                        onMouseDown={() => { setSelectedAgent(a.id); setCenterView('chat'); setQuery(''); }}
                        className="w-full text-left px-3 py-2 hover:bg-white/5 rounded-xl cursor-pointer"
                      >
                        <span className="text-xs font-bold text-navy">{a.emoji} {a.name}</span>
                        <span className="text-[10px] text-navy/40 ml-2 uppercase">{a.role} · {a.workStatus}</span>
                      </button>
                    ))}
                  </div>
                )}
                {results.tasks.length > 0 && (
                  <div className="mb-1">
                    <p className="text-[10px] font-bold uppercase text-navy/40 px-3 py-1">Tasks</p>
                    {results.tasks.map((t) => (
                      <button
                        key={t.id}
                        onMouseDown={() => { setSelectedTask(t.id); setQuery(''); }}
                        className="w-full text-left px-3 py-2 hover:bg-white/5 rounded-xl cursor-pointer"
                      >
                        <span className="text-xs font-bold text-navy truncate block">{t.title}</span>
                        <span className="text-[10px] text-navy/40 capitalize">{t.status}</span>
                      </button>
                    ))}
                  </div>
                )}
                {results.projects.length > 0 && (
                  <div>
                    <p className="text-[10px] font-bold uppercase text-navy/40 px-3 py-1">Deliverables</p>
                    {results.projects.map((p) => (
                      <div key={p.id} className="px-3 py-2">
                        <span className="text-xs font-bold text-navy truncate block">{p.title}</span>
                        <span className="text-[10px] text-navy/40 uppercase">{p.type}{p.lang ? ` · ${p.lang}` : ''}</span>
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Right: Controls */}
      <div className="flex items-center gap-2.5 shrink-0">
        {isSignedIn && (
          <div className="flex items-center gap-2 pr-3 border-r glass-divider">
            <span className="hidden md:inline text-[9px] text-navy/50 font-medium uppercase">Operator</span>
            <div className="flex items-center gap-1.5">
              {user?.picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.picture} alt="avatar" className="w-6 h-6 rounded-full border border-navy/10" />
              ) : (
                <div className="w-6 h-6 rounded-full bg-white flex items-center justify-center text-[#1A1A1A] text-[9px] font-bold">
                  {(user?.name?.[0] || user?.email?.[0] || 'A').toUpperCase()}
                </div>
              )}
              <span className="hidden md:inline text-xs font-semibold text-navy">
                {(user?.name as string | undefined) || (user?.email as string | undefined) || 'Operator'}
              </span>
              <button
                onClick={() => {
                  if (!window.confirm('Reset this workspace? Your team and task history on this device will be cleared and onboarding will restart.')) return;
                  useGameStore.persist.clearStorage();
                  router.replace('/onboard');
                }}
                className="hidden md:inline text-[9px] text-navy/40 hover:text-rose-400 font-medium transition-colors cursor-pointer"
                title="Clear workspace and restart onboarding"
              >
                Reset
              </button>
              <button
                onClick={() => { void signOut({ redirectUrl: '/' }); }}
                className="hidden md:inline text-[9px] text-navy/40 hover:text-navy/70 font-medium transition-colors cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>
        )}

        <WorkspaceFolderButton />

        {/* Plan / usage chip (local preview) */}
        <button
          onClick={() => openPricing('manual')}
          title="Plans and pricing"
          className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-semibold rounded-full glass-card text-navy/60 hover:text-navy transition-colors cursor-pointer"
        >
          {plan === 'free'
            ? `${Math.max(0, FREE_RUN_LIMIT - runsUsed)}/${FREE_RUN_LIMIT} free runs`
            : PLANS.find((p) => p.id === plan)?.name}
        </button>

        {/* Invite button */}
        <div className="relative" ref={inviteRef}>
          <button
            onClick={() => setShowInvite((v) => !v)}
            title="Invite teammates"
            className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-semibold rounded-full glass-card text-navy/60 hover:text-navy transition-colors cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Invite</span>
          </button>
          <AnimatePresence>
            {showInvite && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.15 }}
                className="absolute right-0 top-10 z-50 w-80 bg-surface border border-navy/10 rounded-2xl shadow-xl p-4 space-y-3"
              >
                <div>
                  <p className="text-xs font-bold text-navy">Invite to workspace</p>
                  <p className="text-[10px] text-navy/45 mt-0.5">Email an invite or share the link directly.</p>
                </div>

                {/* Copy link row */}
                <div className="flex items-center gap-2 bg-white/3 border border-navy/8 rounded-xl px-3 py-2">
                  <span className="flex-1 text-[10px] font-mono text-navy/55 truncate">
                    {typeof window !== 'undefined' && orgId
                      ? `${window.location.origin}/workspace?invite=${orgId}`
                      : 'Launch workspace to generate link'}
                  </span>
                  <button
                    disabled={!orgId}
                    onClick={() => {
                      if (!orgId) return;
                      const link = `${window.location.origin}/workspace?invite=${orgId}`;
                      navigator.clipboard.writeText(link).catch(() => {});
                      setInviteCopied(true);
                      setTimeout(() => setInviteCopied(false), 2000);
                    }}
                    className="shrink-0 flex items-center gap-1 px-2 py-1 rounded-full bg-ocean-50 hover:bg-ocean-100 text-white text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-40"
                  >
                    {inviteCopied ? <><Check className="w-3 h-3" /> Copied</> : <><Copy className="w-3 h-3" /> Copy</>}
                  </button>
                </div>

                {orgId && (
                  <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-green-500/10 border border-green-500/25">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse shrink-0" />
                    <p className="text-[9px] text-green-400 font-medium">Broadcasting live to anyone with this link.</p>
                  </div>
                )}

                {/* Email invite section */}
                <div className="border-t border-navy/8 pt-3 space-y-2">
                  <p className="text-[10px] font-semibold text-navy/55 flex items-center gap-1.5">
                    <Mail className="w-3 h-3" /> Email invites
                  </p>
                  <div className="space-y-1.5">
                    {[0, 1, 2].map((i) => (
                      <input
                        key={i}
                        type="email"
                        placeholder={`teammate${i + 1}@company.com`}
                        value={emailDraft[i]}
                        onChange={(e) => {
                          const next = [...emailDraft];
                          next[i] = e.target.value;
                          setEmailDraft(next);
                        }}
                        className="w-full px-2.5 py-1.5 text-[10px] rounded-lg border border-navy/10 bg-white/[0.06] outline-none focus:ring-2 focus:ring-white/20 placeholder:text-navy/30 text-navy"
                      />
                    ))}
                  </div>

                  {inviteResult && (
                    <div className="space-y-1">
                      {inviteResult.sent.length > 0 && (
                        <p className="text-[9px] text-green-400 font-medium flex items-center gap-1">
                          <Check className="w-3 h-3" /> Sent to: {inviteResult.sent.join(', ')}
                        </p>
                      )}
                      {inviteResult.error && (
                        <p className="text-[9px] text-rose-400 font-medium">{inviteResult.error}</p>
                      )}
                      {inviteResult.failed.length > 0 && (
                        <p className="text-[9px] text-rose-400 font-medium">
                          Failed: {inviteResult.failed.join(', ')}
                        </p>
                      )}
                    </div>
                  )}

                  <button
                    disabled={!orgId || sendingInvites || emailDraft.every((e) => !e.trim())}
                    onClick={async () => {
                      const emails = emailDraft.filter((e) => e.trim() && e.includes('@'));
                      if (!emails.length || !orgId) return;
                      setSendingInvites(true);
                      setInviteResult(null);
                      try {
                        const res = await fetch('/api/invite', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ orgId, companyName, emails }),
                        });
                        const data = await res.json();
                        if (data.clerkOrgId) setClerkOrgId(data.clerkOrgId);
                        setInviteResult({
                          sent: data.sent ?? [],
                          failed: data.failed ?? [],
                          error: res.ok ? undefined : (data.error as string | undefined) ?? 'Could not send invites. Please try again.',
                        });
                        if ((data.sent ?? []).length > 0) markInvitesSent();
                      } catch {
                        setInviteResult({ sent: [], failed: emails });
                      } finally {
                        setSendingInvites(false);
                      }
                    }}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-full bg-ocean text-white text-[10px] font-semibold transition-colors hover:bg-ocean-600 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {sendingInvites
                      ? 'Sending…'
                      : <><Send className="w-3 h-3" /> Send invites</>
                    }
                  </button>
                  <p className="text-[9px] text-navy/35 leading-relaxed">
                    Each person gets an email with a link; they sign in with a one-time code. Invites expire in 7 days.
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <ScrumMeeting />

        <motion.button
          whileTap={{ scale: 0.96 }}
          onClick={() => setPaused(!simulation.paused)}
          className={`px-3 py-1.5 text-[10px] font-semibold rounded-full transition-all duration-200 cursor-pointer flex items-center gap-1.5 ${
            simulation.paused
              ? 'bg-rose-500/10 text-rose-400 hover:bg-rose-500/15'
              : 'glass-card text-navy/60 hover:text-navy'
          }`}
        >
          {simulation.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          {simulation.paused ? 'Resume' : 'Pause'}
        </motion.button>

        <div className="hidden md:flex items-center gap-2.5 pl-3 border-l glass-divider">
          <span className="text-navy/50 text-[9px] font-semibold uppercase">Efficiency</span>
          <div className="relative w-9 h-9 flex items-center justify-center">
            <svg className="w-full h-full transform -rotate-90">
              <circle cx="18" cy="18" r="15" className="stroke-[rgba(255,255,255,0.08)]" strokeWidth="2.5" fill="transparent" />
              <motion.circle
                cx="18" cy="18" r="15"
                stroke={simulation.efficiency > 70 ? '#34C759' : simulation.efficiency > 40 ? '#FF9F0A' : '#FF3B30'}
                strokeWidth="2.5"
                fill="transparent"
                strokeDasharray="94.25"
                animate={{ strokeDashoffset: 94.25 - (simulation.efficiency / 100) * 94.25 }}
                transition={{ type: 'spring', bounce: 0, duration: 0.5 }}
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center text-[8px] font-bold text-navy">
              {Math.round(simulation.efficiency)}%
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}