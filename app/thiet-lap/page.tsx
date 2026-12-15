'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  deleteFavorite,
  type FavoritePick,
  fmtId,
  fmtMoney,
  fmtTy,
  freeSlots,
  generateUserSalt,
  isFreeMode,
  isLegacySharedSalt,
  isMatrixGame,
  isPaused,
  isSmartFilter,
  isSystemBetGame,
  jackpotsAt,
  MAX_FAVORITES_PER_GAME,
  PICK_HINT,
  PLAN_DRAFT_STORAGE_KEY,
  type PlanMode,
  parsePick,
  parseSystemPick,
  pickText,
  pickToInputText,
  type QuickPickHistorySummary,
  quickCheckPickHistory,
  readPlanLink,
  recordFeePreference,
  renameFavorite,
  type Settings,
  saveFavorite,
  saveHistory,
  signOutSafely,
  supabase,
  systemPickToPick,
  toSystemPick,
  uiGameOptionLabel,
} from '@/lib/app';
import { focusElement } from '@/lib/focus';
import { describeCrowdRisk, type GameCode, type Pick } from '@/lib/picks';
import {
  breakEven,
  eligibleSlots,
  expectedReturn,
  type MonthPlan,
  mainJackpot,
  monthPlan,
  type PlanSettings,
  returnFloor,
  type Strategy,
  splitFor,
  strategyOf,
  suggestCustomPlan,
  suggestPlan,
} from '@/lib/planner';
import {
  GAMES,
  minutesOf,
  pad,
  UI_GAMES,
  vnDate,
  vnParts,
} from '@/lib/schedule';
import { simulateYear, type YearPlan, type YearResult } from '@/lib/simulate';
import { Balls, NumberGrid, SystemBalls } from '../balls';
import { openAuth, useCtx } from '../hooks';
import { GoogleG, Icon } from '../icons';
import { CalendarLink } from './calendar';
import { InstallApp, PushToggle, usePushDeviceState } from './push';

const PLAN_ORDER: GameCode[] = [
  'bingo18',
  'max3d',
  'max3dplus',
  'max3dpro',
  'lotto535',
  'power655',
  'mega645',
];
const UI_PLAN_ORDER: Exclude<GameCode, 'max3dplus'>[] = [
  'bingo18',
  'max3d',
  'max3dpro',
  'lotto535',
  'power655',
  'mega645',
];
const BUDGETS = [300_000, 500_000, 1_000_000, 2_000_000];
const MAX_BUDGET = 50_000_000;
const TIMES: [string, string][] = [
  ['12:00', 'Trưa'],
  ['17:30', 'Chiều'],
  ['20:00', 'Tối'],
];
const STRATEGIES: { st: Strategy; name: string; text: string }[] = [
  {
    st: 'return',
    name: 'Ít lỗ nhất',
    text: 'Max 3D, Bingo18 trước. Power, Mega khi jackpot lớn.',
  },
  {
    st: 'steady',
    name: 'Trúng nhỏ đều',
    text: 'Bingo18, Max 3D và ngày Lotto 5/35 chia giải.',
  },
  {
    st: 'jackpot',
    name: 'Săn jackpot',
    text: 'Power, Mega, Lotto mọi kỳ. Lỗ nhiều nhất.',
  },
];

type Msg = {
  where: 'plan' | 'account';
  text: string;
  bad: boolean;
} | null;

type EditingRow = 'budget' | 'time' | 'games' | 'pause' | null;

export default function SettingsPage() {
  const { ctx, err, reload, retry } = useCtx();
  const [guestTouched, setGuestTouched] = useState(false);
  const [d, setRawD] = useState<Settings | null>(null);
  const setD = (next: Settings) => {
    setGuestTouched(true);
    setRawD(next);
  };
  const [st, setSt] = useState<Strategy | null>(null);
  const [base, setBase] = useState<Strategy>('return');
  const [msg, setMsg] = useState<Msg>(null);
  const [editingRow, setEditingRow] = useState<EditingRow>(null);
  const [secTab, setSecTab] = useState<'plan' | 'favs' | 'account'>('plan');
  const [acctOpen, setAcctOpen] = useState(false);
  const [pauseDraft, setPauseDraft] = useState<string | null>(null);
  const [savingRow, setSavingRow] = useState(false);
  const [rotatingSalt, setRotatingSalt] = useState(false);

  const pinnedTargets = useRef<Partial<Record<GameCode, boolean>>>({});
  const pinnedSplit = useRef(false);
  // The saved settings the form was last filled from, and the live draft, so a background reload (poll, focus,
  // realtime draw) does not wipe edits the user has not saved yet.
  const synced = useRef<{
    key: string;
    user: string | null;
    saved: Settings;
  } | null>(null);
  const draftNow = useRef<{ d: Settings | null; pause: string | null }>({
    d: null,
    pause: null,
  });
  draftNow.current = { d, pause: pauseDraft };
  const [prov, setProv] = useState<string[] | null>(null);
  const pushState = usePushDeviceState();

  const userId = ctx?.user?.id;
  useEffect(() => {
    if (userId) {
      supabase.auth
        .getUserIdentities()
        .then(({ data }) =>
          setProv(data?.identities.map((i) => i.provider) ?? []),
        );
    }
  }, [userId]);

  const shared = useRef<PlanSettings | null | 'unread'>('unread');
  const [hasSharedPreview, setHasSharedPreview] = useState(false);

  useEffect(() => {
    if (!hasSharedPreview) return;
    const active = shared.current !== 'unread' ? shared.current : null;
    if (!active) return;
    const prevTitle = document.title;
    document.title = `Kế hoạch ${isFreeMode(active) ? 'Tự chọn vé' : `${fmtMoney(active.budget)}/tháng`} · Vietlott Fortune`;
    return () => {
      document.title = prevTitle;
    };
  }, [hasSharedPreview]);

  // Runs once the page content exists (the sections are not in the DOM while loading), then on every hash change.
  const ready = Boolean(ctx && d);
  useEffect(() => {
    if (!ready) return;
    const scrollTo = (id: string, block: ScrollLogicalPosition) =>
      requestAnimationFrame(() =>
        document.getElementById(id)?.scrollIntoView({
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth',
          block,
        }),
      );
    const go = (hash: string) => {
      if (hash === '#account-h' || hash === '#account-fold') {
        setSecTab('account');
        setAcctOpen(true);
        scrollTo('account-h', 'start');
      } else if (hash === '#pause-h') {
        setSecTab('plan');
        setEditingRow('pause');
        scrollTo('pause-h', 'center');
      } else if (hash === '#notify-h') {
        setSecTab('plan');
        setEditingRow('time');
      } else if (hash === '#favs-h') {
        setSecTab('favs');
        scrollTo('favs-h', 'start');
      }
    };
    const onHash = () => go(location.hash);
    // A <Link> to a hash on this same page changes the URL without a hashchange event, so follow the click itself.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a');
      if (a?.hash && a.pathname === location.pathname) go(a.hash);
    };
    onHash();
    window.addEventListener('hashchange', onHash);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('hashchange', onHash);
      document.removeEventListener('click', onClick);
    };
  }, [ready]);

  useEffect(() => {
    if (!ctx) return;
    const user = ctx.user?.id ?? null;
    const key = `${user ?? ''}|${JSON.stringify(ctx.settings)}`;
    const prev = synced.current;
    if (prev?.key === key) return;
    synced.current = { key, user, saved: ctx.settings };
    const live = draftNow.current;
    if (prev && prev.user === user && live.d) {
      // Saved settings changed under the form (a save in another row, another tab): take the new values, but keep
      // every field edited here and not saved yet.
      const merged = structuredClone(ctx.settings) as Record<string, unknown>;
      const draft = live.d as unknown as Record<string, unknown>;
      const before = prev.saved as unknown as Record<string, unknown>;
      for (const k of new Set([
        ...Object.keys(draft),
        ...Object.keys(before),
      ])) {
        if (JSON.stringify(draft[k]) !== JSON.stringify(before[k]))
          merged[k] = draft[k];
      }
      const next = merged as unknown as Settings;
      setRawD(next);
      if (
        JSON.stringify(next.plan) !== JSON.stringify(live.d.plan) ||
        next.budget !== live.d.budget
      ) {
        const f = strategyOf(next.plan, next.budget);
        setSt(f);
        setBase(f ?? 'return');
        pinnedTargets.current = {};
        pinnedSplit.current = false;
      }
      setPauseDraft(
        live.pause !== (prev.saved.pauseUntil ?? null)
          ? live.pause
          : (ctx.settings.pauseUntil ?? null),
      );
      return;
    }
    let s = structuredClone(ctx.settings);
    if (shared.current === 'unread') {
      const rawParam = new URLSearchParams(location.search).get('ke-hoach');
      const link = readPlanLink(rawParam);
      shared.current = link;
      if (rawParam !== null && ctx.user) {
        history.replaceState(null, '', location.pathname);
      }
      if (link) {
        const linkDesc = isFreeMode(link)
          ? `Tự do theo trò, nhắc lúc ${link.buyTime}`
          : `${fmtMoney(link.budget)} mỗi tháng, mua lúc ${link.buyTime}`;
        setHasSharedPreview(true);
        setMsg({
          where: 'plan',
          bad: false,
          text: ctx.user
            ? `Kế hoạch được chia sẻ: ${linkDesc}. Bấm Áp dụng kế hoạch để dùng, hoặc Bỏ thay đổi để giữ kế hoạch cũ.`
            : `Kế hoạch được chia sẻ: ${linkDesc}. Chỉnh thử bên dưới rồi đăng nhập để lưu.`,
        });
      }
    }
    let hasRestoredDraft = false;
    if (shared.current) {
      s = { ...s, ...shared.current };
      hasRestoredDraft = true;
    } else if (!ctx.user && typeof window !== 'undefined') {
      try {
        const rawDraft = localStorage.getItem(PLAN_DRAFT_STORAGE_KEY);
        if (rawDraft) {
          hasRestoredDraft = true;
          const draft = JSON.parse(rawDraft) as Partial<Settings>;
          if (
            typeof draft.budget === 'number' &&
            Number.isFinite(draft.budget) &&
            draft.budget >= 10_000 &&
            draft.budget <= MAX_BUDGET
          ) {
            s.budget = draft.budget;
          }
          if (
            typeof draft.buyTime === 'string' &&
            /^\d{2}:\d{2}$/.test(draft.buyTime)
          ) {
            s.buyTime = draft.buyTime;
          }
          if (draft.feePct === 0 || draft.feePct === 3) {
            s.feePct = draft.feePct;
          }
          if (draft.mode === 'free' || draft.mode === undefined) {
            s.mode = draft.mode;
          }
          if (typeof draft.smartFilter === 'boolean') {
            s.smartFilter = draft.smartFilter;
          }
          if (draft.plan && typeof draft.plan === 'object') {
            s.plan = { ...s.plan, ...draft.plan };
          }
        }
      } catch {}
    }
    const found = strategyOf(s.plan, s.budget);
    const free0 = isFreeMode(s);
    const now0 = Date.now(),
      p0 = vnParts(now0),
      cur0 = jackpotsAt(ctx)(now0);
    const autoBalanced = free0
      ? s.plan
      : suggestCustomPlan(
          s.plan,
          p0.y,
          p0.m,
          s.budget,
          s.buyTime,
          s.feePct ?? 0,
          cur0,
        );
    const pins: Partial<Record<GameCode, boolean>> = {};
    if (!found && !free0) {
      for (const g of PLAN_ORDER) {
        if (
          s.plan[g]?.target != null &&
          s.plan[g]?.target !== autoBalanced[g]?.target
        ) {
          pins[g] = true;
        }
      }
    }
    pinnedTargets.current = pins;
    pinnedSplit.current =
      !found &&
      !free0 &&
      s.plan.lotto535?.splitTickets != null &&
      s.plan.lotto535.splitTickets !== splitFor(s.budget);
    setRawD(s);
    setGuestTouched(hasRestoredDraft);
    setPauseDraft(s.pauseUntil ?? null);
    setSt(found);
    setBase(found ?? 'return');
  }, [ctx]);

  useEffect(() => {
    if (
      !ctx ||
      ctx.user ||
      !d ||
      !guestTouched ||
      typeof window === 'undefined'
    )
      return;
    try {
      localStorage.setItem(
        PLAN_DRAFT_STORAGE_KEY,
        JSON.stringify({
          budget: d.budget,
          buyTime: d.buyTime,
          feePct: d.feePct ?? 0,
          mode: d.mode,
          smartFilter: d.smartFilter,
          plan: d.plan,
        }),
      );
    } catch {}
  }, [ctx, d, guestTouched]);

  if (err) {
    return (
      <>
        <h1>Kế hoạch</h1>
        <div className="notice is-error err-box" role="alert">
          <Icon name="alert" />
          <div className="err-box__body">
            <span>Không kết nối được máy chủ kết quả lúc này.</span>
            <p className="meta">Chi tiết: {err}</p>
            <div className="done">
              <button className="btn sm" type="button" onClick={retry}>
                Thử lại
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (!ctx || !d) {
    return (
      <>
        <h1>Kế hoạch</h1>
        <p className="loading" role="status">
          Đang tải…
        </p>
      </>
    );
  }

  const now = Date.now(),
    p = vnParts(now),
    today = vnDate(now),
    jk = jackpotsAt(ctx),
    cur = jk(now);
  const freeMode = isFreeMode(d);
  const smartFilter = isSmartFilter(d);

  const planOf = (plan: Settings['plan']) =>
    monthPlan(
      p.y,
      p.m,
      { budget: d.budget, buyTime: d.buyTime, plan, feePct: d.feePct },
      jk,
      d.feePct,
    );

  const ahead = (m: MonthPlan) => {
    let n = 0,
      r = 0;
    for (const [g, G] of Object.entries(m.games))
      for (const sl of G?.slots ?? [])
        if (!sl.released && sl.closeAt > now) {
          n++;
          r += expectedReturn(g as GameCode, jk(sl.closeAt), sl.split);
        }
    if (n === 0) {
      let enN = 0,
        enR = 0;
      for (const [g, G] of Object.entries(m.games)) {
        if (!G) continue;
        const gameCode = g as GameCode;
        const slots = G.slots ?? [];
        if (slots.length > 0) {
          for (const sl of slots) {
            enN++;
            enR += expectedReturn(gameCode, jk(sl.closeAt), sl.split);
          }
        } else {
          enN++;
          enR += expectedReturn(gameCode, cur, false);
        }
      }
      return {
        n: 0,
        per10k: enN ? Math.round((enR / enN) * 1000) * 10 : 0,
      };
    }
    return { n, per10k: Math.round((r / n) * 1000) * 10 };
  };

  const be = (g: 'power655' | 'mega645') => {
    const J = breakEven(
      g,
      cur,
      returnFloor({ ...d, plan: suggestPlan('return', d.budget) }, cur),
    );
    return J ? `từ ${fmtTy(J)}` : 'rất lớn';
  };
  const returnText = `Max 3D, Bingo18 trước. Power khi jackpot ${be('power655')}, Mega ${be('mega645')}.`;

  const mp = planOf(d.plan);
  const first = ctx.tickets.map((t) => t.draw_date).sort()[0];
  const start = d.startDate ?? first ?? today;
  const sched = Object.entries(mp.games).flatMap(([g, G]) =>
    (G?.slots ?? [])
      .filter((x) => !x.released && x.date >= start)
      .map((x) => ({ g: g as GameCode, x })),
  );
  const feePerTicket = Math.round((10000 * (d.feePct ?? 0)) / 100);
  const ticketCost = 10000 + feePerTicket;
  const before =
    Object.values(mp.games).reduce(
      (a, G) =>
        a +
        (G?.slots ?? []).filter(
          (x) =>
            !x.released &&
            x.date < start &&
            x.date.startsWith(`${mp.y}-${pad(mp.m)}`),
        ).length,
      0,
    ) * ticketCost;
  const schedCost = sched.length * ticketCost,
    schedBack = sched.length
      ? sched.reduce(
          (a, { g, x }) => a + expectedReturn(g, jk(x.closeAt), x.split),
          0,
        ) / sched.length
      : 0;
  const reserve =
    !freeMode && d.plan.lotto535?.on
      ? Math.min(
          Math.max(0, d.budget - before - schedCost),
          (d.plan.lotto535.splitTickets ?? 10) * ticketCost,
        )
      : 0;
  const spare = freeMode
    ? 0
    : Math.max(0, d.budget - before - schedCost - reserve);
  const saved = ctx.settings;

  const set = (patch: Partial<Settings>) => setD({ ...d, ...patch });
  const rebalance = (
    nextPlan: Settings['plan'],
    nextBudget = d.budget,
    nextBuyTime = d.buyTime,
    nextFeePct = d.feePct ?? 0,
  ) => {
    const cleanPlan = { ...nextPlan };
    delete cleanPlan._mode;
    delete cleanPlan._smartFilter;
    const balanced = suggestCustomPlan(
      cleanPlan,
      p.y,
      p.m,
      nextBudget,
      nextBuyTime,
      nextFeePct,
      cur,
      {
        keepTargets: pinnedTargets.current,
        keepSplit: pinnedSplit.current,
      },
    );
    const matched = strategyOf(balanced, nextBudget);
    setSt(matched);
    if (matched) setBase(matched);
    setD({
      ...d,
      mode: undefined,
      smartFilter: undefined,
      budget: nextBudget,
      buyTime: nextBuyTime,
      feePct: nextFeePct,
      plan: balanced,
    });
  };

  const setPlanMode = (nextMode: PlanMode) => {
    if (nextMode === 'free') {
      pinnedTargets.current = {};
      pinnedSplit.current = false;
      setSt(null);
      const nextPlan: Settings['plan'] = {
        _mode: 'free',
        _smartFilter: smartFilter,
      };
      for (const g of PLAN_ORDER) {
        nextPlan[g] = {
          on: !!d.plan[g]?.on,
          target: null,
          ...(g === 'lotto535'
            ? {
                splitTickets:
                  d.plan.lotto535?.splitTickets ?? splitFor(d.budget),
              }
            : {}),
        };
      }
      setD({
        ...d,
        mode: 'free',
        smartFilter,
        plan: nextPlan,
      });
    } else {
      pinnedTargets.current = {};
      pinnedSplit.current = false;
      rebalance(d.plan, d.budget, d.buyTime, d.feePct ?? 0);
    }
  };

  const setSmartFilter = (on: boolean) => {
    setD({
      ...d,
      mode: 'free',
      smartFilter: on,
      plan: {
        ...d.plan,
        _mode: 'free',
        _smartFilter: on,
      },
    });
  };

  const setBudget = (budget: number) =>
    freeMode
      ? set({ budget })
      : st
        ? setD({ ...d, budget, plan: suggestPlan(st, budget) })
        : rebalance(d.plan, budget, d.buyTime, d.feePct ?? 0);
  const setFeePct = (feePct: number) =>
    freeMode || st
      ? set({ feePct })
      : rebalance(d.plan, d.budget, d.buyTime, feePct);
  const setBuyTime = (buyTime: string) =>
    freeMode || st
      ? set({ buyTime })
      : rebalance(d.plan, d.budget, buyTime, d.feePct ?? 0);

  const revert = () => {
    shared.current = null;
    setHasSharedPreview(false);
    try {
      localStorage.removeItem(PLAN_DRAFT_STORAGE_KEY);
    } catch {}
    setMsg(null);
    pinnedTargets.current = {};
    pinnedSplit.current = false;
    const f = strategyOf(saved.plan, saved.budget);
    setRawD(structuredClone(saved));
    setGuestTouched(false);
    setPauseDraft(saved.pauseUntil ?? null);
    setSt(f);
    setBase(f ?? 'return');
    setEditingRow(null);
  };

  const choose = (s: Strategy) => {
    pinnedTargets.current = {};
    pinnedSplit.current = false;
    setSt(s);
    setBase(s);
    const basePlan = suggestPlan(s, d.budget);
    for (const g of PLAN_ORDER) {
      const dp = d.plan[g]?.defaultPick;
      if (dp && basePlan[g]) {
        basePlan[g] = { ...basePlan[g], defaultPick: dp };
      }
    }
    setD({
      ...d,
      mode: undefined,
      smartFilter: undefined,
      plan: basePlan,
    });
  };

  const toggleGame = (g: GameCode, on: boolean) => {
    const extraOff =
      g === 'max3d' && !on
        ? {
            max3dplus: {
              ...d.plan.max3dplus,
              on: false,
              target: null,
            },
          }
        : {};
    if (freeMode) {
      setD({
        ...d,
        mode: 'free',
        plan: {
          ...d.plan,
          _mode: 'free',
          _smartFilter: smartFilter,
          ...extraOff,
          [g]: {
            ...d.plan[g],
            on,
            target: null,
            ...(g === 'lotto535'
              ? {
                  splitTickets:
                    d.plan.lotto535?.splitTickets ?? splitFor(d.budget),
                }
              : {}),
          },
        },
      });
      return;
    }
    pinnedTargets.current = {
      ...pinnedTargets.current,
      [g]: false,
      ...(g === 'max3d' && !on ? { max3dplus: false } : {}),
    };
    rebalance({
      ...d.plan,
      ...extraOff,
      [g]: {
        ...d.plan[g],
        on,
        target: null,
        ...(g === 'lotto535'
          ? {
              splitTickets: d.plan.lotto535?.splitTickets ?? splitFor(d.budget),
            }
          : {}),
      },
    });
  };

  const setMax3dVariant = (sub: 'max3d' | 'max3dplus') => {
    const nextPlan: Settings['plan'] = {
      ...d.plan,
      max3d: { ...d.plan.max3d, on: sub === 'max3d', target: null },
      max3dplus: { ...d.plan.max3dplus, on: sub === 'max3dplus', target: null },
    };
    if (freeMode) {
      setD({
        ...d,
        mode: 'free',
        plan: { ...nextPlan, _mode: 'free', _smartFilter: smartFilter },
      });
      return;
    }
    pinnedTargets.current = {
      ...pinnedTargets.current,
      max3d: false,
      max3dplus: false,
    };
    rebalance(nextPlan);
  };

  const setTarget = (g: GameCode, raw: string) => {
    const pinned = raw !== '';
    pinnedTargets.current = { ...pinnedTargets.current, [g]: pinned };
    rebalance({
      ...d.plan,
      [g]: {
        on: true,
        ...d.plan[g],
        target: pinned ? Math.max(0, Math.floor(Number(raw))) : null,
      },
    });
  };

  const setSplitTickets = (raw: string) => {
    const pinned = raw !== '';
    if (freeMode) {
      setD({
        ...d,
        mode: 'free',
        plan: {
          ...d.plan,
          _mode: 'free',
          _smartFilter: smartFilter,
          lotto535: {
            on: true,
            target: null,
            ...d.plan.lotto535,
            splitTickets: pinned
              ? Math.max(1, Math.floor(Number(raw)))
              : splitFor(d.budget),
          },
        },
      });
      return;
    }
    pinnedSplit.current = pinned;
    rebalance({
      ...d.plan,
      lotto535: {
        on: true,
        target: null,
        ...d.plan.lotto535,
        splitTickets: pinned
          ? Math.max(1, Math.floor(Number(raw)))
          : splitFor(d.budget),
      },
    });
  };

  const autoRebalance = () => {
    pinnedTargets.current = {};
    pinnedSplit.current = false;
    rebalance(d.plan);
  };

  const hasManualPins =
    !freeMode &&
    (pinnedSplit.current || Object.values(pinnedTargets.current).some(Boolean));
  const floorNow = returnFloor(d, cur);
  const dirty =
    d.budget !== saved.budget ||
    d.buyTime !== saved.buyTime ||
    d.avoidPopular !== saved.avoidPopular ||
    (d.feePct ?? 0) !== (saved.feePct ?? 0) ||
    (d.startDate ?? null) !== (saved.startDate ?? null) ||
    JSON.stringify(d.plan) !== JSON.stringify(saved.plan);

  const say = (where: 'plan' | 'account', text: string, bad = false) =>
    setMsg({ where, text, bad });
  const note = (where: 'plan' | 'account') =>
    msg?.where === where && (
      <p className={`notice ${msg.bad ? 'is-error' : 'is-ok'}`} role="status">
        <Icon name={msg.bad ? 'alert' : 'check'} />
        <span>{msg.text}</span>
      </p>
    );

  async function applyPlanAndNotify(extraSettings?: Partial<Settings>) {
    if (!d) return;
    setSavingRow(true);
    try {
      const merged = { ...d, ...extraSettings };
      const { error } = await saveSettings({
        budget: merged.budget,
        buyTime: merged.buyTime,
        avoidPopular: merged.avoidPopular,
        plan: merged.plan,
        feePct: merged.feePct,
        startDate: merged.startDate,
        email: merged.email,
        reminderMin: merged.reminderMin,
        // pause has its own save (savePauseOnly): sending the form's copy here could undo a snooze set elsewhere
      });
      if (error) {
        say('plan', error.message, true);
        return;
      }
      shared.current = null;
      setHasSharedPreview(false);
      try {
        localStorage.removeItem(PLAN_DRAFT_STORAGE_KEY);
      } catch {}
      recordFeePreference(merged.feePct ?? 0);
      await saveHistory(merged, vnDate(Date.now()));
      setEditingRow(null);
      say('plan', 'Đã lưu thay đổi kế hoạch.');
      reload();
    } catch (e) {
      say('plan', (e as Error).message, true);
    } finally {
      setSavingRow(false);
    }
  }

  async function rotateSalt(where: 'plan' | 'account') {
    if (!d || isGuest) return;
    setRotatingSalt(true);
    try {
      const nextSalt = generateUserSalt();
      const { error } = await saveSettings({ salt: nextSalt });
      if (error) {
        say(where, error.message, true);
        return;
      }
      setD({ ...d, salt: nextSalt });
      say(
        where,
        `Đã cập nhật mã sinh số riêng ${nextSalt}. Các vé gợi ý mới sẽ độc lập hoàn toàn, vé đã mua trong Sổ vé không đổi.`,
      );
      reload();
    } catch (e) {
      say(where, (e as Error).message, true);
    } finally {
      setRotatingSalt(false);
    }
  }

  async function savePauseOnly(nextPause: string | null) {
    // The date input's `min` is only a hint: a typed past date would save, show "Đã bật tạm nghỉ" and pause nothing.
    if (nextPause && nextPause <= today) {
      say('plan', 'Ngày chơi lại phải sau hôm nay.', true);
      return;
    }
    setSavingRow(true);
    try {
      const { error } = await saveSettings({ pauseUntil: nextPause });
      if (error) {
        say('plan', error.message, true);
        return;
      }
      setPauseDraft(nextPause);
      setEditingRow(null);
      say(
        'plan',
        nextPause
          ? `Đã bật tạm nghỉ, chơi lại từ ngày ${nextPause.split('-').reverse().join('/')}.`
          : 'Đã bật chơi lại theo kế hoạch.',
      );
      reload();
    } finally {
      setSavingRow(false);
    }
  }

  async function toggleDefaultPick(game: GameCode, pick: Pick | null) {
    if (!d) return;
    const prevDraft = d;
    const basePlan = saved.plan;
    const prevEntry = basePlan[game] ?? { on: true, target: null };
    const nextEntry = {
      ...prevEntry,
      on: pick ? true : prevEntry.on,
      defaultPick: pick,
    };
    const extraOff =
      pick && game === 'max3dplus'
        ? {
            max3d: {
              ...(basePlan.max3d ?? { on: false, target: null }),
              on: false,
            },
          }
        : pick && game === 'max3d'
          ? {
              max3dplus: {
                ...(basePlan.max3dplus ?? { on: false, target: null }),
                on: false,
              },
            }
          : {};
    const nextPlan: Settings['plan'] = {
      ...basePlan,
      ...extraOff,
      [game]: nextEntry,
    };
    const nextSaved: Settings = { ...saved, plan: nextPlan };
    setD({ ...d, plan: nextPlan });
    try {
      const { error } = await saveSettings({ plan: nextPlan });
      if (error) {
        throw new Error(error.message);
      }
      await saveHistory(nextSaved, today);
      reload();
    } catch (err) {
      setD(prevDraft);
      throw err;
    }
  }

  const isGuest = !ctx.user;
  const isReturningMember =
    Boolean(ctx.user) && ctx.history.length > 0 && !hasSharedPreview;
  const paused = isPaused(saved.pauseUntil, today);
  const plusDays = (n: number) =>
    new Date(Date.parse(today) + n * 86400_000).toISOString().slice(0, 10);

  const stName = (s: Strategy) =>
    STRATEGIES.find((x) => x.st === s)?.name ?? '';
  const payName = (d.feePct ?? 0) === 3 ? 'MoMo' : 'không mất phí';
  const dmy = (iso: string) => iso.split('-').reverse().join('/');
  const jackpotsNow = (['power655', 'mega645', 'lotto535'] as GameCode[])
    .map((g) => {
      const j = mainJackpot(g, cur);
      return j == null ? null : `${GAMES[g].name} ${fmtTy(j)}`;
    })
    .filter(Boolean)
    .join(', ');

  const modeSwitchBlock = (
    <fieldset className="seg" aria-label="Cách lập kế hoạch">
      <button
        type="button"
        aria-pressed={!freeMode}
        onClick={() => setPlanMode('budget')}
      >
        Theo ngân sách
      </button>
      <button
        type="button"
        aria-pressed={freeMode}
        onClick={() => setPlanMode('free')}
      >
        Tự do theo trò
      </button>
    </fieldset>
  );

  const strategyPickerBlock = (
    <>
      <div className="choices" role="radiogroup" aria-label="Kiểu chơi">
        {STRATEGIES.map((x) => {
          const m = ahead(planOf(suggestPlan(x.st, d.budget)));
          return (
            <label key={x.st} className="choice">
              <input
                type="radio"
                name="strategy"
                checked={base === x.st}
                onChange={() => choose(x.st)}
              />
              <span className="choice__t">
                {x.name}
                {x.st === 'return' && <span className="meta">Gợi ý</span>}
              </span>
              <span className="meta">
                {x.st === 'return' ? returnText : x.text}
              </span>
              <span className="choice__n">
                Bỏ 10.000 đ, nhận lại khoảng{' '}
                <b className="num">{fmtMoney(m.per10k)}</b>
              </span>
            </label>
          );
        })}
      </div>
      {jackpotsNow && <p className="meta">Jackpot đang là {jackpotsNow}.</p>}
    </>
  );

  const yearSim = <YearSim mp={mp} cur={cur} />;

  const gamesToggleBlock = (
    <>
      <p className="meta">
        {freeMode
          ? 'Bật trò muốn chơi, ứng dụng nhắc mua mọi kỳ của trò đó.'
          : 'Bật trò muốn chơi, ứng dụng tự chia số vé theo ngân sách.'}
      </p>
      {!freeMode && !st && (
        <div className="done">
          <span className="meta">
            {hasManualPins
              ? 'Bạn đã tự đặt số vé tối đa.'
              : 'Bạn đã tự chọn trò.'}
          </span>
          {hasManualPins && (
            <button className="linkish" type="button" onClick={autoRebalance}>
              Tự chia lại số vé
            </button>
          )}
          <button
            className="linkish"
            type="button"
            onClick={() => choose(base)}
          >
            Dùng lại kiểu {stName(base)}
          </button>
        </div>
      )}
      {freeMode && (
        <label className="done smart">
          <span className="switch">
            <input
              type="checkbox"
              role="switch"
              aria-checked={smartFilter}
              checked={smartFilter}
              onChange={(e) => setSmartFilter(e.target.checked)}
              aria-label="Chỉ mở mua khi Jackpot cao hoặc Chia giải"
            />
            <span aria-hidden="true" />
          </span>
          <span>Chỉ mua khi jackpot lớn hoặc chia giải</span>
        </label>
      )}
      <ul className="games" aria-label="Trò chơi trong kế hoạch">
        {UI_PLAN_ORDER.map((g) => {
          const isM3d = g === 'max3d';
          const m3dSub: GameCode =
            isM3d && d.plan.max3dplus?.on && !d.plan.max3d?.on
              ? 'max3dplus'
              : g;
          const isOn = isM3d
            ? Boolean(d.plan.max3d?.on || d.plan.max3dplus?.on)
            : Boolean(d.plan[g]?.on);
          const n = isM3d
            ? sched.filter((x) => x.g === 'max3d' || x.g === 'max3dplus').length
            : sched.filter((x) => x.g === g).length;
          const eligCount = freeMode
            ? freeSlots(m3dSub, p.y, p.m, d.buyTime).length
            : eligibleSlots(m3dSub, p.y, p.m, d.buyTime).length;
          const filteredJackpot = freeMode ? smartFilter : floorNow > 0;
          const countLabel = !isOn
            ? 'không chơi'
            : !freeMode && eligCount === 0
              ? g === 'lotto535'
                ? 'trễ hạn 20:30'
                : 'trễ hạn 17:45'
              : n === 0 &&
                  filteredJackpot &&
                  (g === 'power655' || g === 'mega645')
                ? 'chờ jackpot'
                : n === 0 && filteredJackpot && g === 'lotto535'
                  ? 'chờ chia giải'
                  : `${n} vé`;
          return (
            <li
              key={g}
              data-game={m3dSub}
              className={`gamerow${isOn ? '' : ' is-off'}`}
            >
              <label className="switch">
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={isOn}
                  checked={isOn}
                  onChange={(e) => toggleGame(g, e.target.checked)}
                  aria-label={`Chơi ${GAMES[g].name}`}
                />
                <span aria-hidden="true" />
              </label>
              <span className="game">{GAMES[g].name}</span>
              <span className="gamerow__n num">{countLabel}</span>
              {isM3d && isOn && (
                <div className="gamerow__sub">
                  <fieldset className="seg" aria-label="Kiểu chơi Max 3D">
                    <button
                      type="button"
                      data-subgame="max3d"
                      aria-pressed={m3dSub === 'max3d'}
                      onClick={() => setMax3dVariant('max3d')}
                    >
                      3D Cơ bản (1 bộ)
                    </button>
                    <button
                      type="button"
                      data-subgame="max3dplus"
                      aria-pressed={m3dSub === 'max3dplus'}
                      onClick={() => setMax3dVariant('max3dplus')}
                    >
                      3D+ (2 bộ)
                    </button>
                  </fieldset>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <details className="more">
        <summary>Lọc bộ số và giới hạn vé từng trò</summary>
        <div className="form">
          <div className="pay">
            <span className="meta">Lọc bộ số</span>
            <fieldset className="seg" aria-label="Tránh bộ số nhiều người chọn">
              <button
                type="button"
                aria-pressed={d.avoidPopular}
                onClick={() => setD({ ...d, avoidPopular: true })}
              >
                Tránh đụng đám đông
              </button>
              <button
                type="button"
                aria-pressed={!d.avoidPopular}
                onClick={() => setD({ ...d, avoidPopular: false })}
              >
                Ngẫu nhiên thuần
              </button>
            </fieldset>
          </div>
          {d.plan.lotto535?.on && (
            <label className="field">
              <span>Số vé mỗi ngày Lotto chia giải</span>
              <input
                className="input num"
                type="number"
                inputMode="numeric"
                min={1}
                max={100}
                value={d.plan.lotto535.splitTickets ?? ''}
                placeholder={String(splitFor(d.budget))}
                onChange={(e) => setSplitTickets(e.target.value)}
              />
            </label>
          )}
          {!freeMode &&
            PLAN_ORDER.filter((g) => d.plan[g]?.on).map((g) => {
              const E = eligibleSlots(g, p.y, p.m, d.buyTime).length;
              return (
                <label key={g} className="field">
                  <span>Số vé {GAMES[g].name} tối đa mỗi tháng</span>
                  <input
                    className="input num"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={E}
                    value={d.plan[g]?.target ?? ''}
                    placeholder={`${E} kỳ`}
                    onChange={(e) => setTarget(g, e.target.value)}
                  />
                </label>
              );
            })}
        </div>
      </details>
    </>
  );

  const budgetControlsBlock = (
    <>
      {modeSwitchBlock}
      {!freeMode && (
        <fieldset className="chips plain" aria-label="Ngân sách mỗi tháng">
          {BUDGETS.map((b) => (
            <button
              key={b}
              type="button"
              aria-pressed={d.budget === b}
              onClick={() => setBudget(b)}
            >
              {fmtMoney(b)}
            </button>
          ))}
          <label className="buy__k">
            <span className="meta">Khác</span>
            <input
              className="input num w-s"
              inputMode="numeric"
              value={d.budget.toLocaleString('vi-VN')}
              onChange={(e) =>
                setBudget(
                  Math.min(
                    MAX_BUDGET,
                    Number(e.target.value.replace(/\D/g, '')) || 0,
                  ),
                )
              }
              aria-label="Ngân sách khác (đ)"
            />
            <span className="meta">đ</span>
          </label>
        </fieldset>
      )}
      {!freeMode && (d.budget < ticketCost || d.budget >= MAX_BUDGET) && (
        <p className="notice budget-hint" role="status">
          <Icon name="alert" />
          <span>
            {d.budget < ticketCost
              ? `Chưa đủ mua 1 vé: mỗi vé giá ${fmtMoney(ticketCost)}.`
              : `Ứng dụng chỉ nhận tối đa ${fmtMoney(MAX_BUDGET)} mỗi tháng.`}
          </span>
        </p>
      )}
      <details className="more">
        <summary>
          {isGuest
            ? `Cách trả tiền (${payName})`
            : `Cách trả tiền (${payName}) và ngày bắt đầu`}
        </summary>
        <div className="pay">
          <span className="meta">Trả tiền qua</span>
          <fieldset className="seg" aria-label="Cách trả tiền thường dùng">
            <button
              type="button"
              aria-pressed={(d.feePct ?? 0) === 3}
              onClick={() => setFeePct(3)}
            >
              MoMo, phí 3%
            </button>
            <button
              type="button"
              aria-pressed={(d.feePct ?? 0) === 0}
              onClick={() => setFeePct(0)}
            >
              Không mất phí
            </button>
          </fieldset>
        </div>
        {!isGuest && (
          <label className="buy__k">
            <span className="meta">Tính tiền từ ngày</span>
            <input
              className="input"
              type="date"
              value={d.startDate ?? ''}
              onChange={(e) => set({ startDate: e.target.value || null })}
            />
          </label>
        )}
      </details>
    </>
  );

  const timeControlsBlock = (
    <>
      <fieldset className="chips plain" aria-label="Giờ mua">
        {TIMES.map(([t, l]) => (
          <button
            key={t}
            type="button"
            aria-pressed={d.buyTime === t}
            onClick={() => setBuyTime(t)}
          >
            {l} {t}
          </button>
        ))}
        <label className="buy__k">
          <span className="meta">Giờ khác</span>
          <input
            className="input num"
            type="time"
            value={d.buyTime}
            onChange={(e) => e.target.value && setBuyTime(e.target.value)}
            aria-label="Giờ mua khác"
          />
        </label>
      </fieldset>
      {!freeMode && minutesOf(d.buyTime) > 17 * 60 + 43 && (
        <p className="notice" role="status">
          <Icon name="clock" />
          <span>
            Chọn giờ trước 17:45 để chơi Power, Mega và Max 3D. Sau giờ đó chỉ
            còn Bingo18 và Lotto 5/35.
          </span>
        </p>
      )}
    </>
  );

  const saveRow = (onSave: () => void) => (
    <div className="done">
      <button
        className="btn"
        type="button"
        disabled={savingRow}
        onClick={onSave}
      >
        {savingRow ? 'Đang lưu…' : 'Lưu'}
      </button>
      <button className="btn ghost" type="button" onClick={revert}>
        Hủy
      </button>
    </div>
  );
  const editLink = (row: Exclude<EditingRow, null>, what: string) =>
    editingRow !== row && (
      <button
        className="linkish"
        type="button"
        aria-label={`Sửa ${what}`}
        onClick={() => setEditingRow(row)}
      >
        Sửa
      </button>
    );

  const planBody = (
    <>
      {note('plan')}
      {!isGuest && isLegacySharedSalt(d.salt) && (
        <p className="notice" role="status">
          <Icon name="sparkles" />
          <span>
            Tài khoản này đang dùng mã sinh số mặc định cũ dùng chung cho người
            mới. Bạn nên tạo mã riêng để bộ số gợi ý không trùng với người dùng
            khác.{' '}
            <button
              className="linkish"
              type="button"
              disabled={rotatingSalt}
              onClick={() => rotateSalt('plan')}
            >
              {rotatingSalt ? 'Đang tạo…' : 'Tạo mã sinh số riêng'}
            </button>
          </span>
        </p>
      )}

      {isReturningMember ? (
        <section
          className="section plan-summary"
          aria-label="Kế hoạch đang chạy"
        >
          <ul className="plan-rows">
            <li className="plan-row">
              <div className="plan-row__head">
                <span className="meta">
                  {freeMode ? 'Cách chơi' : 'Ngân sách'}
                </span>
                <span className="plan-row__val">
                  {freeMode ? (
                    'Tự do theo trò'
                  ) : (
                    <b className="num">{fmtMoney(d.budget)}</b>
                  )}
                  , {payName}
                </span>
                {editLink('budget', freeMode ? 'cách chơi' : 'ngân sách')}
              </div>
              {editingRow === 'budget' && (
                <div className="plan-row__edit">
                  {budgetControlsBlock}
                  {saveRow(() => applyPlanAndNotify())}
                </div>
              )}
            </li>

            <li className="plan-row" id="notify-h">
              <div className="plan-row__head">
                <span className="meta">Giờ mua</span>
                <span className="plan-row__val">
                  <b className="num">{d.buyTime}</b>
                  {pushState === 'on' ? (
                    <>
                      , đã bật nhắc trước{' '}
                      <span className="num">{d.reminderMin} phút</span>
                    </>
                  ) : pushState === 'loading' ? (
                    <>
                      , nhắc trước{' '}
                      <span className="num">{d.reminderMin} phút</span>
                    </>
                  ) : (
                    ', chưa bật thông báo nhắc'
                  )}
                </span>
                {editingRow !== 'time' && (
                  <button
                    className="linkish"
                    type="button"
                    aria-label={
                      pushState === 'on'
                        ? 'Sửa giờ mua và thông báo'
                        : 'Bật nhắc và sửa giờ mua'
                    }
                    onClick={() => setEditingRow('time')}
                  >
                    {pushState === 'on' ? 'Sửa' : 'Bật nhắc'}
                  </button>
                )}
              </div>
              {editingRow === 'time' && (
                <div className="plan-row__edit">
                  {timeControlsBlock}
                  <div className="form">
                    <label className="field">
                      <span>Email báo trúng thưởng</span>
                      <input
                        className="input"
                        type="email"
                        value={d.email ?? ''}
                        onChange={(e) => set({ email: e.target.value || null })}
                      />
                    </label>
                    <label className="field">
                      <span>Nhắc trước giờ mua, tính bằng phút</span>
                      <input
                        className="input num"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={d.reminderMin}
                        onChange={(e) =>
                          set({
                            reminderMin: Math.max(
                              0,
                              Number(e.target.value) || 0,
                            ),
                          })
                        }
                      />
                    </label>
                  </div>
                  {saveRow(() => applyPlanAndNotify())}
                  {ctx.user && <CalendarLink owner={ctx.user.id} />}
                  <InstallApp />
                  <PushToggle />
                </div>
              )}
            </li>

            <li className="plan-row">
              <div className="plan-row__head">
                <span className="meta">Trò chơi</span>
                <span className="plan-row__val">
                  {freeMode
                    ? smartFilter
                      ? 'Chỉ mua khi jackpot lớn'
                      : 'Mọi kỳ của trò đã bật'
                    : st
                      ? stName(st)
                      : 'Tự chọn trò'}
                  , còn <b className="num">{sched.length} vé</b>
                </span>
                {editLink('games', 'trò chơi')}
              </div>
              {editingRow === 'games' && (
                <div className="plan-row__edit">
                  {modeSwitchBlock}
                  {!freeMode && strategyPickerBlock}
                  {gamesToggleBlock}
                  {saveRow(() => applyPlanAndNotify())}
                </div>
              )}
            </li>

            <li className="plan-row" id="pause-h">
              <div className="plan-row__head">
                <span className="meta">Trạng thái</span>
                <span className="plan-row__val">
                  {paused
                    ? `Tạm nghỉ, chơi lại từ ${dmy(saved.pauseUntil ?? '')}`
                    : 'Đang chơi'}
                </span>
                {editingRow !== 'pause' && (
                  <button
                    className="linkish"
                    type="button"
                    onClick={() => {
                      setPauseDraft(
                        paused && saved.pauseUntil
                          ? saved.pauseUntil
                          : plusDays(7),
                      );
                      setEditingRow('pause');
                    }}
                  >
                    {paused ? 'Đổi' : 'Tạm nghỉ'}
                  </button>
                )}
              </div>
              {editingRow === 'pause' && (
                <div className="plan-row__edit">
                  <p className="meta">
                    Chọn ngày chơi lại. Trong lúc nghỉ, ứng dụng không nhắc mua
                    và vé đã mua vẫn tự dò.
                  </p>
                  <fieldset className="chips plain" aria-label="Mốc tạm nghỉ">
                    <button
                      type="button"
                      aria-pressed={pauseDraft === null}
                      onClick={() => setPauseDraft(null)}
                    >
                      Không nghỉ
                    </button>
                    <button
                      type="button"
                      aria-pressed={pauseDraft === plusDays(7)}
                      onClick={() => setPauseDraft(plusDays(7))}
                    >
                      Nghỉ 1 tuần
                    </button>
                    <button
                      type="button"
                      aria-pressed={pauseDraft === plusDays(30)}
                      onClick={() => setPauseDraft(plusDays(30))}
                    >
                      Nghỉ 1 tháng
                    </button>
                    <label className="buy__k">
                      <span className="meta">Chơi lại từ ngày</span>
                      <input
                        className="input sm"
                        type="date"
                        min={plusDays(1)}
                        value={pauseDraft ?? ''}
                        onChange={(e) => setPauseDraft(e.target.value || null)}
                      />
                    </label>
                  </fieldset>
                  {saveRow(() => savePauseOnly(pauseDraft))}
                </div>
              )}
            </li>
          </ul>

          <p className="meta plan-summary__foot">
            Bỏ 10.000 đ, nhận lại khoảng{' '}
            <b className="num">{fmtMoney(Math.round(schedBack * 1000) * 10)}</b>
            .
            {reserve > 0
              ? ` Để dành ${fmtMoney(reserve)} cho ngày Lotto chia giải.`
              : ''}
          </p>
          {yearSim}
          <div className="done">
            <Link className="linkish" href="/phuong-phap">
              Xem phương pháp
            </Link>
          </div>
        </section>
      ) : (
        <div className="wizard">
          <section className="section wizard-card" aria-labelledby="plan-h">
            <h2 id="plan-h">Ngân sách tháng</h2>
            {budgetControlsBlock}
            <div className="step">
              <h2>Giờ mua</h2>
              {timeControlsBlock}
              {!isGuest && (
                <>
                  <PushToggle />
                  <InstallApp />
                  {ctx.user && <CalendarLink owner={ctx.user.id} />}
                </>
              )}
            </div>
          </section>

          <section
            className="section wizard-card"
            aria-label="Cách chơi và trò chơi"
          >
            {!freeMode && (
              <div>
                <h2>Kiểu chơi</h2>
                {strategyPickerBlock}
              </div>
            )}
            {freeMode ? (
              <div>
                <h2>Trò chơi</h2>
                {gamesToggleBlock}
              </div>
            ) : (
              <details
                className="more step wizard-games-fold"
                open={!st || undefined}
              >
                <summary>
                  Tùy chỉnh trò chơi (đang bật{' '}
                  {
                    UI_PLAN_ORDER.filter((g) =>
                      g === 'max3d'
                        ? Boolean(d.plan.max3d?.on || d.plan.max3dplus?.on)
                        : Boolean(d.plan[g]?.on),
                    ).length
                  }{' '}
                  trò)
                </summary>
                {gamesToggleBlock}
              </details>
            )}
          </section>

          <section
            className="section wizard-card"
            aria-labelledby="plan-forecast-h"
          >
            <h2 id="plan-forecast-h">Dự kiến từ hôm nay đến hết tháng {p.m}</h2>
            <ul className="budget" aria-label="Ngân sách đi đâu">
              {!freeMode && before > 0 && (
                <li>
                  <span>Phần ngân sách đầu tháng đã qua</span>
                  <span className="num">{fmtMoney(before)}</span>
                </li>
              )}
              <li>
                <span>{sched.length} vé đến cuối tháng</span>
                <span className="num">{fmtMoney(schedCost)}</span>
              </li>
              {!freeMode && reserve > 0 && (
                <li>
                  <span>Để dành ngày Lotto chia giải</span>
                  <span className="num">{fmtMoney(reserve)}</span>
                </li>
              )}
              {!freeMode && (
                <>
                  <li>
                    <span>Còn dư, không phải tiêu</span>
                    <span className="num">{fmtMoney(spare)}</span>
                  </li>
                  <li className="budget__sum">
                    <span>Tối đa mỗi tháng</span>
                    <span className="num">{fmtMoney(d.budget)}</span>
                  </li>
                </>
              )}
            </ul>
            {!freeMode && d.budget >= ticketCost && sched.length === 0 && (
              <p className="meta budget__zero-note">
                Ngân sách còn lại hoặc các kỳ còn lại trong tháng chưa đủ mở vé
                mới — ứng dụng giữ nguyên {fmtMoney(spare)} chưa chi.
              </p>
            )}
            {yearSim}
            <Link className="linkish" href="/phuong-phap">
              Xem phương pháp
            </Link>
          </section>

          {isGuest ? (
            <div
              className={`done apply is-guest${guestTouched || dirty ? ' is-dirty' : ''}`}
            >
              <span className="apply__sum num">
                <span>{sched.length} vé</span>
                <span>{fmtMoney(schedCost)}</span>
              </span>
              <button
                className="btn"
                type="button"
                onClick={(e) =>
                  openAuth({
                    trigger: e.currentTarget,
                    reason:
                      'Đăng nhập để lưu kế hoạch này và đồng bộ sang Hôm nay.',
                  })
                }
              >
                Lưu kế hoạch
              </button>
            </div>
          ) : (
            <div
              className={`done apply${dirty || ctx.history.length === 0 ? ' is-dirty' : ''}`}
            >
              <button
                className="btn"
                type="button"
                disabled={savingRow || (!dirty && ctx.history.length > 0)}
                onClick={() => applyPlanAndNotify()}
              >
                {savingRow ? 'Đang lưu…' : 'Áp dụng kế hoạch'}
              </button>
              <span className="apply__sum num">
                {sched.length} vé, {fmtMoney(schedCost)}
              </span>
              {dirty && ctx.history.length > 0 && (
                <button className="linkish" type="button" onClick={revert}>
                  Bỏ thay đổi
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );

  return (
    <>
      <h1>Kế hoạch</h1>
      {!isGuest && (
        <div className="vf-subtabs" role="tablist" aria-label="Mục thiết lập">
          <button
            id="tab-plan"
            type="button"
            role="tab"
            aria-selected={secTab === 'plan'}
            aria-controls="panel-plan"
            onClick={() => setSecTab('plan')}
          >
            Kế hoạch
          </button>
          <button
            id="tab-favs"
            type="button"
            role="tab"
            aria-selected={secTab === 'favs'}
            aria-controls="panel-favs"
            onClick={() => setSecTab('favs')}
          >
            Bộ số ruột
          </button>
          <button
            id="tab-account"
            type="button"
            role="tab"
            aria-selected={secTab === 'account'}
            aria-controls="panel-account"
            onClick={() => {
              setSecTab('account');
              setAcctOpen(true);
            }}
          >
            Tài khoản
          </button>
        </div>
      )}
      {isGuest ? (
        planBody
      ) : (
        <div
          id="panel-plan"
          role="tabpanel"
          aria-labelledby="tab-plan"
          hidden={secTab !== 'plan'}
        >
          {planBody}
        </div>
      )}

      {!isGuest && (
        <>
          <div
            id="panel-favs"
            role="tabpanel"
            aria-labelledby="tab-favs"
            hidden={secTab !== 'favs'}
          >
            <section className="section" aria-labelledby="favs-h">
              <h2 id="favs-h">Bộ số ruột</h2>
              <FavoritePicksManager
                userId={ctx.user?.id ?? ''}
                favorites={ctx.favorites ?? []}
                plan={d.plan}
                onToggleDefaultPick={toggleDefaultPick}
                onReload={reload}
              />
            </section>
          </div>

          <div
            id="panel-account"
            role="tabpanel"
            aria-labelledby="tab-account"
            hidden={secTab !== 'account'}
          >
            <details
              className="more fold-sec account-sec"
              id="account-fold"
              open={acctOpen}
              onToggle={(e) =>
                setAcctOpen((e.currentTarget as HTMLDetailsElement).open)
              }
            >
              <summary>
                <h2
                  id="account-h"
                  style={{ scrollMarginTop: 'var(--space-lg)' }}
                >
                  Tài khoản
                </h2>
              </summary>
              <div className="account-sec__body">
                <div className="done signout">
                  <span className="meta">{ctx.user?.email ?? ''}</span>
                  {prov && <GoogleLink linked={prov.includes('google')} />}
                  <button
                    className="btn ghost sm"
                    type="button"
                    onClick={() => void signOutSafely()}
                  >
                    Đăng xuất
                  </button>
                </div>

                <div className="account-block">
                  <h3>Thông tin cá nhân</h3>
                  <ProfileName profile={ctx.profile} onSaved={reload} />
                </div>

                <div className="account-block">
                  <h3>Mã tạo bộ số ngẫu nhiên riêng</h3>
                  <p className="meta vf-prose">
                    Giúp bộ số gợi ý cho tài khoản của bạn tách biệt với người
                    chơi khác (không làm thay đổi vé đã lưu).
                  </p>
                  <p className="meta">
                    Mã hiện tại: <code className="num">{d.salt}</code>. Mã vẫn
                    đồng nhất giữa ứng dụng và lịch tự cập nhật của bạn.
                  </p>
                  <div className="done">
                    <button
                      className="btn ghost sm"
                      type="button"
                      disabled={rotatingSalt}
                      onClick={() => rotateSalt('account')}
                    >
                      {rotatingSalt
                        ? 'Đang đổi…'
                        : isLegacySharedSalt(d.salt)
                          ? 'Tạo mã sinh số riêng'
                          : 'Đổi mã sinh số mới'}
                    </button>
                  </div>
                </div>

                <div className="account-block">
                  <h3>Đồng bộ dữ liệu</h3>
                  <p className="meta">
                    Kế hoạch, sổ vé và bộ số yêu thích được lưu và đồng bộ tự
                    động theo tài khoản trên mọi thiết bị. Bạn vẫn có thể xuất
                    bảng tính CSV ở mục{' '}
                    <Link href="/so-ve#sove-export">Sổ vé</Link>.
                  </p>
                  {note('account')}
                </div>

                <details className="more">
                  <summary>
                    {prov && !prov.includes('email')
                      ? 'Đặt mật khẩu'
                      : 'Đổi mật khẩu'}
                  </summary>
                  <ChangePassword
                    hasPassword={!prov || prov.includes('email')}
                  />
                </details>

                <details className="more">
                  <summary>Đổi email đăng nhập</summary>
                  <ChangeLoginEmail />
                </details>

                <details className="more">
                  <summary>Xóa tài khoản</summary>
                  <DeleteAccount email={ctx.user?.email ?? ''} />
                </details>
              </div>
            </details>
          </div>
        </>
      )}
    </>
  );
}

function ProfileName({
  profile,
  onSaved,
}: {
  profile: { nickname: string | null; share_wins: boolean };
  onSaved: () => void;
}) {
  const [name, setName] = useState(profile.nickname ?? '');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function save() {
    const nickname = name.trim().slice(0, 50) || null;
    const { error } = await supabase
      .from('vietlott_profiles')
      .upsert({ nickname, share_wins: false }, { onConflict: 'owner' });
    if (error) {
      return setMsg({
        ok: false,
        text:
          error.code === '23514'
            ? 'Tên hiển thị tối đa 50 ký tự.'
            : error.message,
      });
    }
    await supabase.auth.updateUser({ data: { name: nickname } });
    window.dispatchEvent(new CustomEvent('vf-name', { detail: nickname }));
    setMsg({ ok: true, text: 'Đã lưu tên hiển thị.' });
    onSaved();
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="form">
        <label className="field">
          <span>Tên hiển thị, bỏ trống để hiện email</span>
          <input
            className="input"
            maxLength={50}
            autoComplete="name"
            placeholder="Ví dụ: Minh Anh"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="done">
          <button className="btn ghost sm" type="submit">
            Lưu tên
          </button>
        </div>
      </div>
      {msg && (
        <p className={`notice ${msg.ok ? 'is-ok' : 'is-error'}`} role="status">
          <Icon name={msg.ok ? 'check' : 'alert'} />
          <span>{msg.text}</span>
        </p>
      )}
    </form>
  );
}

function ChangePassword({ hasPassword }: { hasPassword: boolean }) {
  const [old, setOld] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function change() {
    setBusy(true);
    setMsg(null);
    if (hasPassword) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user?.email) {
        setBusy(false);
        return setMsg({ ok: false, text: 'Không tìm thấy email đăng nhập.' });
      }
      const check = await supabase.auth.signInWithPassword({
        email: user.email,
        password: old,
      });
      if (check.error) {
        setBusy(false);
        return setMsg({ ok: false, text: 'Mật khẩu hiện tại không đúng.' });
      }
    }
    const { error } = await supabase.auth.updateUser({ password: next });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setOld('');
    setNext('');
    setMsg({
      ok: true,
      text: hasPassword
        ? 'Đã đổi mật khẩu.'
        : 'Đã đặt mật khẩu: từ giờ bạn đăng nhập được bằng email và mật khẩu này.',
    });
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        change();
      }}
    >
      <div className="form">
        {hasPassword && (
          <label className="field">
            <span>Mật khẩu hiện tại</span>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              required
              value={old}
              onChange={(e) => setOld(e.target.value)}
            />
          </label>
        )}
        <label className="field">
          <span>Mật khẩu mới, từ 6 ký tự</span>
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            required
            minLength={6}
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </label>
        <div className="done">
          <button
            className="btn ghost"
            type="submit"
            disabled={busy || (hasPassword && !old) || next.length < 6}
          >
            {hasPassword ? 'Đổi mật khẩu' : 'Đặt mật khẩu'}
          </button>
        </div>
      </div>
      {msg && (
        <p
          className={`notice${msg.ok ? '' : ' is-error'}`}
          role={msg.ok ? 'status' : 'alert'}
        >
          <Icon name={msg.ok ? 'check' : 'alert'} />
          <span>{msg.text}</span>
        </p>
      )}
    </form>
  );
}

function DeleteAccount({ email }: { email: string }) {
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function del() {
    setBusy(true);
    setErr('');
    const { error } = await supabase.rpc('vietlott_delete_me');
    if (error) {
      setBusy(false);
      return setErr(error.message);
    }
    await signOutSafely();
    location.assign('/');
  }
  return (
    <div className="form">
      <p className="meta">
        Tài khoản {email} cùng mọi vé, bộ số yêu thích và kế hoạch trên đám mây
        sẽ bị xóa ngay, không khôi phục được.
      </p>
      <label className="field">
        <span>Gõ chữ XÓA để xác nhận</span>
        <input
          className="input w-s"
          value={word}
          onChange={(e) => setWord(e.target.value)}
          autoComplete="off"
        />
      </label>
      <div className="done">
        <button
          className="btn danger"
          type="button"
          disabled={busy || word.trim().toUpperCase() !== 'XÓA'}
          onClick={del}
        >
          {busy ? 'Đang xóa…' : 'Xóa tài khoản'}
        </button>
      </div>
      {err && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{err}</span>
        </p>
      )}
    </div>
  );
}

function YearSim({
  mp,
  cur,
}: {
  mp: MonthPlan;
  cur: ReturnType<ReturnType<typeof jackpotsAt>>;
}) {
  const [open, setOpen] = useState(false);
  const [r, setR] = useState<YearResult | null>(null);
  const plan: YearPlan = Object.fromEntries(
    Object.entries(mp.games).map(([g, G]) => {
      const s = (G?.slots ?? []).filter((x) => !x.released);
      return [
        g,
        { n: s.length * 12, split: s.filter((x) => x.split).length * 12 },
      ];
    }),
  );
  const key = JSON.stringify(plan);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run Monte Carlo only when open or serialized plan key changes
  useEffect(() => {
    if (!open) return;
    setR(null);
    const t = setTimeout(() => setR(simulateYear(plan, cur, 400, 7)), 30);
    return () => clearTimeout(t);
  }, [open, key]);
  const q = (f: number) =>
    r
      ? (r.got[Math.min(r.got.length - 1, Math.floor(f * r.got.length))] ?? 0)
      : 0;
  const times = (p: number) =>
    p >= 0.995
      ? 'gần như chắc chắn'
      : p < 0.005
        ? 'gần như không'
        : `khoảng ${Math.round(p * 100)} trên 100 lần`;
  const top = r ? Math.max(r.spent, q(0.9)) * 1.08 : 1,
    at = (v: number) => `${Math.min(100, (v / top) * 100)}%`,
    // near either end of the bar "hòa vốn" hangs inward from its tick so the clipped <details> never cuts it
    evenPct = r ? Math.min(100, (r.spent / top) * 100) : 50,
    evenEdge = evenPct > 80 ? ' is-end' : evenPct < 20 ? ' is-start' : '';
  return (
    <details
      className="more sim"
      onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
    >
      <summary>Thử chơi 1 năm</summary>
      {!r ? (
        <p className="meta">{open ? 'Đang tính…' : ''}</p>
      ) : r.tickets === 0 ? (
        <p className="meta">Kế hoạch chưa có vé nào.</p>
      ) : (
        <div className="sim__body">
          <p className="meta">
            Kế hoạch tháng này lặp lại 12 tháng: {r.tickets} vé, tiền vé{' '}
            {fmtMoney(r.spent)}. Giả lập 1 năm (400 kịch bản ngẫu nhiên).
          </p>
          <p className="sim__big">
            Thường gặp nhất: nhận lại khoảng{' '}
            <b className="num">{fmtMoney(q(0.5))}</b>, tức lỗ khoảng{' '}
            <b className="num">{fmtMoney(r.spent - q(0.5))}</b>.
          </p>
          <div
            className="sim__bar"
            role="img"
            aria-label={`Chơi thử 400 lần: 8 trên 10 lần nhận lại từ ${fmtMoney(q(0.1))} đến ${fmtMoney(q(0.9))}; tiền vé ${fmtMoney(r.spent)}`}
          >
            <span
              className="sim__range"
              style={{
                left: at(q(0.1)),
                width: `calc(${at(q(0.9))} - ${at(q(0.1))})`,
              }}
            />
            <span className="sim__mid" style={{ left: at(q(0.5)) }} />
            <span
              className={`sim__even${evenEdge}`}
              style={{ left: at(r.spent) }}
            >
              <small>hòa vốn</small>
            </span>
          </div>
          <div className="sim__legend meta" aria-hidden="true">
            <span>
              <i className="sim__swatch is-range" />
              Khoảng thường gặp (8/10 lần)
            </span>
            <span>
              <i className="sim__swatch is-mid" />
              Trung vị
            </span>
            <span>
              <i className="sim__swatch is-even" />
              Hòa vốn
            </span>
          </div>
          <ul className="plain meta">
            <li>
              8 trên 10 lần chơi thử: nhận lại từ {fmtMoney(q(0.1))} đến{' '}
              {fmtMoney(q(0.9))}.
            </li>
            <li>
              Tính cả vài lần hiếm hoi trúng lớn, trung bình nhận lại{' '}
              {fmtMoney(r.mean)}.
            </li>
            <li>Có lời sau 1 năm: {times(r.pProfit)}.</li>
            <li>
              Trúng ít nhất một giải từ 1 triệu trở lên trong năm:{' '}
              {times(r.pBig)}.
            </li>
            {r.pJackpot > 0 && (
              <li>
                Cơ hội trúng jackpot trong năm: khoảng 1 trên{' '}
                {Math.round(1 / r.pJackpot).toLocaleString('vi-VN')}.
              </li>
            )}
          </ul>
        </div>
      )}
    </details>
  );
}

function GoogleLink({ linked }: { linked: boolean }) {
  const [err, setErr] = useState('');
  if (linked) return <span className="meta">Đã liên kết Google</span>;
  async function link() {
    setErr('');
    const { error } = await supabase.auth.linkIdentity({
      provider: 'google',
      options: { redirectTo: location.origin + location.pathname },
    });
    if (error)
      setErr(
        /manual linking/i.test(error.message)
          ? 'Chưa bật liên kết Google, bạn thử lại sau.'
          : error.message,
      );
  }
  return (
    <>
      <button className="btn ghost sm google" type="button" onClick={link}>
        <GoogleG />
        Liên kết Google
      </button>
      {err && <span className="error">{err}</span>}
    </>
  );
}

function ChangeLoginEmail() {
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  async function change() {
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ email });
    setBusy(false);
    setMsg(
      error
        ? error.message
        : `Đã gửi liên kết xác nhận tới ${email}. Mở email và bấm liên kết để đổi. Email báo trúng thưởng không đổi theo.`,
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        change();
      }}
    >
      <div className="form">
        <label className="field">
          <span>Email đăng nhập mới</span>
          <input
            className="input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <div className="done">
          <button className="btn ghost" type="submit" disabled={busy || !email}>
            Gửi liên kết
          </button>
        </div>
      </div>
      {msg && (
        <p className="notice" role="status">
          <Icon name="check" />
          <span>{msg}</span>
        </p>
      )}
    </form>
  );
}

type LegacySettingsFields = Partial<Settings> & {
  buy_time?: string;
  avoid_popular?: boolean;
  start_date?: string | null;
  reminder_min?: number;
  pause_until?: string | null;
  fee_pct?: number;
};

async function saveSettings(s: LegacySettingsFields) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: { message: 'Chưa đăng nhập.' } };
  const row: Record<string, unknown> = {};
  if (s.salt) row.salt = s.salt;
  if (s.budget != null) row.budget = s.budget;
  if (s.buyTime || s.buy_time) row.buy_time = s.buyTime ?? s.buy_time;
  if (s.avoidPopular != null || s.avoid_popular != null)
    row.avoid_popular = s.avoidPopular ?? s.avoid_popular;
  // `null` means "clear it": `a ?? b` would turn a null into undefined, which the update then drops, so read the key that was set.
  const pick = <T,>(a: T | undefined, b: T | undefined) =>
    a !== undefined ? a : b;
  if (s.startDate !== undefined || s.start_date !== undefined)
    row.start_date = pick(s.startDate, s.start_date) ?? null;
  if (s.email !== undefined) row.email = s.email;
  if (s.reminderMin != null || s.reminder_min != null)
    row.reminder_min = s.reminderMin ?? s.reminder_min;
  if (s.pauseUntil !== undefined || s.pause_until !== undefined)
    row.pause_until = pick(s.pauseUntil, s.pause_until) ?? null;
  if (s.plan) row.plan = s.plan;
  const fee = s.feePct ?? s.fee_pct;
  if (fee != null) row.fee_pct = fee;
  return supabase.from('vietlott_settings').update(row).eq('owner', user.id);
}

function FavoritePicksManager({
  userId,
  favorites,
  plan,
  onToggleDefaultPick,
  onReload,
}: {
  userId: string;
  favorites: FavoritePick[];
  plan: Settings['plan'];
  onToggleDefaultPick: (game: GameCode, pick: Pick | null) => Promise<void>;
  onReload: () => void;
}) {
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [adding, setAdding] = useState(false);
  const [newGame, setNewGame] = useState<GameCode>('power655');
  const [newText, setNewText] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  const byGame = favorites.reduce<Partial<Record<GameCode, FavoritePick[]>>>(
    (acc, fav) => {
      const list = acc[fav.game] ?? [];
      list.push(fav);
      acc[fav.game] = list;
      return acc;
    },
    {},
  );

  const gamesWithFavs = PLAN_ORDER.filter((g) => (byGame[g]?.length ?? 0) > 0);

  async function handleAddNew(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return;
    setErr('');
    const raw = newText.trim();
    if (!raw) {
      setErr('Vui lòng chọn hoặc nhập bộ số trước khi lưu.');
      return;
    }
    let parsed: Pick | null = parsePick(newGame, raw);
    if (!parsed && isSystemBetGame(newGame)) {
      const sys = parseSystemPick(newGame, raw);
      if (sys && !sys.ok) {
        setErr(sys.reason);
        return;
      }
      if (sys?.ok) parsed = systemPickToPick(sys.pick);
    }
    if (!parsed) {
      setErr(`Số chưa đúng: cần ${PICK_HINT[newGame]}.`);
      return;
    }
    setSavingNew(true);
    try {
      await saveFavorite(userId, newGame, parsed, newLabel.trim() || null);
      setNewText('');
      setNewLabel('');
      setAdding(false);
      setMsg(`Đã lưu bộ số ${pickText(parsed)} vào ${GAMES[newGame].name}.`);
      setTimeout(() => setMsg(''), 4000);
      onReload();
    } catch (ex: unknown) {
      setErr(ex instanceof Error ? ex.message : 'Không thể lưu bộ số.');
    } finally {
      setSavingNew(false);
    }
  }

  return (
    <div className="fav-manager">
      <div className="fav-manager__top">
        <p className="meta">
          Lưu sẵn bộ số ruột để chọn nhanh khi mua vé hoặc bật{' '}
          <b>Nuôi mỗi kỳ</b> làm số mặc định trên lịch chơi.
        </p>
        {!adding && (
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => {
              setErr('');
              setAdding(true);
            }}
          >
            <Icon name="plus" />
            Thêm bộ số mới
          </button>
        )}
      </div>

      {adding && (
        <form
          className="fav-add-form"
          data-game={newGame}
          onSubmit={handleAddNew}
        >
          <fieldset
            className="chips"
            aria-label="Chọn chế độ chơi cho số yêu thích"
          >
            {UI_GAMES.map((g) => {
              const isSel =
                g === 'max3d'
                  ? newGame === 'max3d' || newGame === 'max3dplus'
                  : newGame === g;
              return (
                <button
                  key={g}
                  type="button"
                  data-game={g}
                  aria-pressed={isSel}
                  onClick={() => {
                    setNewGame(g);
                    setNewText('');
                    setErr('');
                  }}
                >
                  {uiGameOptionLabel(g)}
                </button>
              );
            })}
          </fieldset>

          {(newGame === 'max3d' || newGame === 'max3dplus') && (
            <div className="field">
              <fieldset className="seg" aria-label="Kiểu chơi Max 3D yêu thích">
                <button
                  type="button"
                  aria-pressed={newGame === 'max3d'}
                  onClick={() => {
                    setNewGame('max3d');
                    setNewText('');
                    setErr('');
                  }}
                >
                  3D Cơ bản (1 bộ)
                </button>
                <button
                  type="button"
                  aria-pressed={newGame === 'max3dplus'}
                  onClick={() => {
                    setNewGame('max3dplus');
                    setNewText('');
                    setErr('');
                  }}
                >
                  3D+ (2 bộ)
                </button>
              </fieldset>
              <span className="meta">
                {newGame === 'max3dplus'
                  ? 'Chọn 2 bộ 3 chữ số, giải Đặc biệt 1 tỷ đ.'
                  : 'Chọn 1 bộ 3 chữ số, giải Đặc biệt 1 triệu đ.'}
              </span>
            </div>
          )}

          {isMatrixGame(newGame) ? (
            <NumberGrid
              game={newGame}
              value={newText}
              onChange={(v) => {
                setNewText(v);
                setErr('');
              }}
              hintId="fav-new-hint"
            />
          ) : (
            <label className="field">
              <span>Bộ số {GAMES[newGame].name}</span>
              <input
                className="input num"
                inputMode="numeric"
                value={newText}
                placeholder={PICK_HINT[newGame]}
                onChange={(e) => {
                  setNewText(e.target.value);
                  setErr('');
                }}
                aria-describedby="fav-new-hint"
              />
              <span className="meta" id="fav-new-hint">
                {PICK_HINT[newGame]}
              </span>
            </label>
          )}

          {(() => {
            if (
              newGame !== 'power655' &&
              newGame !== 'mega645' &&
              newGame !== 'lotto535'
            ) {
              return null;
            }
            const parsed = parsePick(newGame, newText.trim());
            if (!parsed || !('nums' in parsed)) return null;
            const risk = describeCrowdRisk(newGame, parsed.nums);
            if (!risk.isPopular) return null;
            return (
              <p className="meta fav-crowd-note" role="status">
                <Icon name="alert" size={14} />{' '}
                <span>
                  {risk.summary} {risk.recommendation}
                </span>
              </p>
            );
          })()}

          <div className="fav-save">
            <input
              className="input sm"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Tên gợi nhớ (tùy chọn)"
              maxLength={30}
              aria-label="Tên gợi nhớ bộ số mới"
            />
            <button type="submit" className="btn sm" disabled={savingNew}>
              {savingNew ? 'Đang lưu…' : 'Lưu bộ số'}
            </button>
            <button
              type="button"
              className="btn ghost sm"
              disabled={savingNew}
              onClick={() => {
                setAdding(false);
                setErr('');
              }}
            >
              Hủy
            </button>
          </div>
        </form>
      )}

      {err && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{err}</span>
        </p>
      )}
      {msg && (
        <p className="notice is-ok" role="status">
          <Icon name="check" />
          <span>{msg}</span>
        </p>
      )}
      {gamesWithFavs.length === 0 ? (
        <div className="empty-favs empty-favs-stub">
          <h3>Chưa lưu bộ số ruột nào</h3>
          <p className="meta vf-prose">
            Lưu sẵn bộ số quen để chọn trong 1 chạm khi ghi vé hoặc bật{' '}
            <b>Nuôi mỗi kỳ</b> tự ghép vào lịch chơi.
          </p>
          {!adding && (
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                setErr('');
                setAdding(true);
              }}
            >
              <Icon name="plus" />
              Thêm bộ số đầu tiên
            </button>
          )}
        </div>
      ) : (
        gamesWithFavs.map((g) => {
          const list = byGame[g] ?? [];
          const pinnedDefault = plan?.[g]?.defaultPick ?? null;
          const pinnedText = pinnedDefault
            ? pickToInputText(pinnedDefault).trim()
            : '';
          return (
            <div key={g} className="fav-group" data-game={g}>
              <div className="fav-group__head">
                <span className="game" data-game={g}>
                  {GAMES[g].name}
                </span>
                <span className="meta">
                  {list.length}/{MAX_FAVORITES_PER_GAME} bộ số
                </span>
              </div>
              <ul className="fav-list">
                {list.map((fav) => (
                  <FavoriteItem
                    key={fav.id}
                    fav={fav}
                    isDefault={
                      Boolean(pinnedText) &&
                      pickToInputText(fav.pick).trim() === pinnedText
                    }
                    onToggleDefaultPick={onToggleDefaultPick}
                    onReload={onReload}
                    setErr={setErr}
                    setMsg={setMsg}
                  />
                ))}
              </ul>
            </div>
          );
        })
      )}
    </div>
  );
}

function FavoriteItem({
  fav,
  isDefault,
  onToggleDefaultPick,
  onReload,
  setErr,
  setMsg,
}: {
  fav: FavoritePick;
  isDefault: boolean;
  onToggleDefaultPick: (game: GameCode, pick: Pick | null) => Promise<void>;
  onReload: () => void;
  setErr: (e: string) => void;
  setMsg: (m: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [label, setLabel] = useState(fav.label ?? '');
  const [busy, setBusy] = useState(false);
  const [histBusy, setHistBusy] = useState(false);
  const [hist, setHist] = useState<QuickPickHistorySummary | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) focusElement(inputRef.current);
  }, [editing]);

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await renameFavorite(fav.id, label.trim() || null);
      setEditing(false);
      setMsg(`Đã đổi tên bộ số ${pickText(fav.pick)}.`);
      setTimeout(() => setMsg(''), 3000);
      onReload();
    } catch (err: unknown) {
      setErr(err instanceof Error ? err.message : 'Không thể đổi tên bộ số.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    setErr('');
    try {
      if (isDefault) {
        await onToggleDefaultPick(fav.game, null);
      }
      await deleteFavorite(fav.id);
      setConfirmDelete(false);
      setMsg(`Đã xóa bộ số ${pickText(fav.pick)} khỏi danh sách yêu thích.`);
      setTimeout(() => setMsg(''), 3000);
      onReload();
    } catch (err: unknown) {
      setErr(err instanceof Error ? err.message : 'Không thể xóa bộ số.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePinDefault() {
    setBusy(true);
    setErr('');
    try {
      await onToggleDefaultPick(fav.game, isDefault ? null : fav.pick);
      setMsg(
        isDefault
          ? `Đã bỏ nuôi mặc định bộ số ${pickText(fav.pick)}.`
          : `Đã đặt ${pickText(fav.pick)} làm bộ số nuôi mỗi kỳ cho ${GAMES[fav.game].name}.`,
      );
      setTimeout(() => setMsg(''), 4000);
    } catch (err: unknown) {
      setErr(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật chế độ nuôi bộ số.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckHistory() {
    if (hist) {
      setHist(null);
      return;
    }
    setHistBusy(true);
    setErr('');
    try {
      setHist(await quickCheckPickHistory(fav.game, fav.pick));
    } catch (err: unknown) {
      setErr(
        err instanceof Error ? err.message : 'Không tra được lịch sử kỳ quay.',
      );
    } finally {
      setHistBusy(false);
    }
  }

  const sysPick = toSystemPick(fav.game, fav.pick);

  return (
    <li className="fav-item" data-game={fav.game}>
      {editing ? (
        <form className="fav-item__edit" onSubmit={handleRename}>
          <input
            ref={inputRef}
            className="input sm"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Tên gợi nhớ"
            maxLength={30}
            aria-label="Tên gợi nhớ"
          />
          <button type="submit" className="btn sm" disabled={busy}>
            Lưu
          </button>
          <button
            type="button"
            className="btn ghost sm"
            disabled={busy}
            onClick={() => {
              setEditing(false);
              setLabel(fav.label ?? '');
            }}
          >
            Hủy
          </button>
        </form>
      ) : (
        <>
          <div className="fav-item__info">
            <span className="fav-item__label">
              {fav.label || <em className="meta">Chưa đặt tên</em>}
            </span>
            {isDefault && <span className="badge ok">Đang nuôi</span>}
            <div className="fav-item__balls">
              {sysPick ? (
                <SystemBalls pick={sysPick} game={fav.game} mini />
              ) : (
                <Balls pick={fav.pick} game={fav.game} mini />
              )}
            </div>
          </div>
          <div className="fav-item__actions">
            <div className="fav-item__acts-main">
              <button
                type="button"
                className="btn ghost sm"
                aria-pressed={isDefault}
                disabled={busy}
                onClick={handlePinDefault}
              >
                {isDefault ? 'Bỏ nuôi' : 'Nuôi mỗi kỳ'}
              </button>
              <button
                type="button"
                className="btn ghost sm"
                disabled={histBusy}
                onClick={handleCheckHistory}
              >
                {histBusy ? 'Đang tra…' : hist ? 'Ẩn lịch sử' : 'Từng về chưa?'}
              </button>
              <button
                type="button"
                className="btn ghost sm"
                disabled={busy}
                onClick={() => {
                  setConfirmDelete(false);
                  setLabel(fav.label ?? '');
                  setEditing(true);
                }}
              >
                Đổi tên
              </button>
            </div>
            <div className="fav-item__acts-danger">
              {confirmDelete ? (
                <>
                  <button
                    type="button"
                    className="btn ghost sm btn--danger"
                    disabled={busy}
                    onClick={handleDelete}
                  >
                    Xác nhận xóa?
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    disabled={busy}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Hủy
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn ghost sm btn--danger"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                >
                  Xóa
                </button>
              )}
            </div>
          </div>
          {hist && (
            <p className="meta fav-item__hist" role="status">
              {hist.totalDraws === 0 ? (
                'Chưa có dữ liệu kỳ quay để đối chiếu.'
              ) : hist.winCount === 0 ? (
                <>
                  Trong{' '}
                  <b className="num">
                    {hist.totalDraws.toLocaleString('vi-VN')}
                  </b>{' '}
                  kỳ đã qua: chưa trúng giải lần nào.
                </>
              ) : (
                <>
                  Trong{' '}
                  <b className="num">
                    {hist.totalDraws.toLocaleString('vi-VN')}
                  </b>{' '}
                  kỳ đã qua: trúng <b className="num">{hist.winCount}</b> lần
                  {hist.best ? (
                    <>
                      , cao nhất <b>{hist.best.label}</b>
                      {hist.best.amount != null
                        ? ` (${fmtMoney(hist.best.amount)}, kỳ ${fmtId(fav.game, hist.best.drawId)})`
                        : ` (kỳ ${fmtId(fav.game, hist.best.drawId)})`}
                    </>
                  ) : null}
                  .
                </>
              )}
            </p>
          )}
        </>
      )}
    </li>
  );
}
