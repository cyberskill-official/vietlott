'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  copyText,
  deleteFavorite,
  download,
  type FavoritePick,
  fmtMoney,
  fmtTy,
  freeSlots,
  isFreeMode,
  isPaused,
  isSmartFilter,
  jackpotsAt,
  MANUAL_SOURCES,
  MAX_FAVORITES_PER_GAME,
  type PlanMode,
  pickText,
  planLink,
  readPlanLink,
  renameFavorite,
  type Settings,
  saveHistory,
  supabase,
} from '@/lib/app';
import { focusElement } from '@/lib/focus';
import type { GameCode } from '@/lib/picks';
import {
  breakEven,
  eligibleSlots,
  expectedReturn,
  gameJackpotEntry,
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
import { GAMES, minutesOf, pad, vnDate, vnParts } from '@/lib/schedule';
import { simulateYear, type YearPlan, type YearResult } from '@/lib/simulate';
import { FreshnessBadge } from '../freshness';
import { openAuth, useCtx } from '../hooks';
import { GoogleG, Icon } from '../icons';
import { per10k } from '../returns';
import { CalendarLink } from './calendar';
import { InstallApp, PushToggle } from './push';

const PLAN_ORDER: GameCode[] = [
  'bingo18',
  'max3d',
  'max3dplus',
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
    text: 'Mua các trò ít lỗ nhất. Power, Mega chỉ mua khi jackpot rất lớn.',
  },
  {
    st: 'steady',
    name: 'Trúng nhỏ đều',
    text: 'Bingo18, Max 3D (hay trúng giải nhỏ) và đón ngày Lotto 5/35 chia giải. Không mua Power, Mega.',
  },
  {
    st: 'jackpot',
    name: 'Săn jackpot',
    text: 'Mua Power, Mega, Lotto mọi kỳ để mong trúng lớn. Lỗ nhiều nhất.',
  },
];

type Msg = {
  where: 'plan' | 'account';
  text: string;
  bad: boolean;
} | null;

type EditingRow = 'budget' | 'time' | 'games' | 'pause' | null;

export default function SettingsPage() {
  const { ctx, err, reload } = useCtx();
  const [d, setD] = useState<Settings | null>(null);
  const [st, setSt] = useState<Strategy | null>(null);
  const [base, setBase] = useState<Strategy>('return');
  const [msg, setMsg] = useState<Msg>(null);
  const [editingRow, setEditingRow] = useState<EditingRow>(null);
  const [acctOpen, setAcctOpen] = useState(false);
  const [pauseDraft, setPauseDraft] = useState<string | null>(null);
  const [savingRow, setSavingRow] = useState(false);

  const pinnedTargets = useRef<Partial<Record<GameCode, boolean>>>({});
  const pinnedSplit = useRef(false);
  const [prov, setProv] = useState<string[] | null>(null);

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
      if (hash === '#account-h') {
        setAcctOpen(true);
        scrollTo('account-h', 'start');
      } else if (hash === '#pause-h') {
        setEditingRow('pause');
        scrollTo('pause-h', 'center');
      } else if (hash === '#notify-h') {
        setEditingRow('time');
      } else if (hash === '#favs-h') {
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
            ? `Bạn đang xem kế hoạch được chia sẻ (${linkDesc}). Bấm “Áp dụng kế hoạch” để dùng, hoặc “Bỏ thay đổi” để giữ kế hoạch cũ.`
            : `Bạn đang xem kế hoạch được chia sẻ (${linkDesc}). Bạn có thể chỉnh thử bên dưới rồi đăng nhập để lưu.`,
        });
      }
    }
    if (shared.current) {
      s = { ...s, ...shared.current };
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
    setD(s);
    setPauseDraft(s.pauseUntil ?? null);
    setSt(found);
    setBase(found ?? 'return');
  }, [ctx]);

  if (err) {
    return (
      <>
        <h1>Thiết lập kế hoạch</h1>
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>Không tải được dữ liệu: {err}</span>
        </p>
      </>
    );
  }

  if (!ctx || !d) {
    return (
      <>
        <h1>Thiết lập kế hoạch</h1>
        <p className="loading" role="status">
          Đang tải thiết lập…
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
    return { n, per10k: n ? Math.round((r / n) * 1000) * 10 : 0 };
  };

  const be = (g: 'power655' | 'mega645') => {
    const J = breakEven(
      g,
      cur,
      returnFloor({ ...d, plan: suggestPlan('return', d.budget) }, cur),
    );
    return J ? `từ khoảng ${fmtTy(J)}` : 'không mua';
  };
  const returnText = `Mua các trò ít lỗ nhất. Power chỉ mua khi jackpot ${be('power655')}, Mega ${be('mega645')} (hiện tại).`;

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
    setMsg(null);
    pinnedTargets.current = {};
    pinnedSplit.current = false;
    const f = strategyOf(saved.plan, saved.budget);
    setD(structuredClone(saved));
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
    setD({
      ...d,
      mode: undefined,
      smartFilter: undefined,
      plan: suggestPlan(s, d.budget),
    });
  };

  const toggleGame = (g: GameCode, on: boolean) => {
    if (freeMode) {
      setD({
        ...d,
        mode: 'free',
        plan: {
          ...d.plan,
          _mode: 'free',
          _smartFilter: smartFilter,
          [g]: {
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
    pinnedTargets.current = { ...pinnedTargets.current, [g]: false };
    rebalance({
      ...d.plan,
      [g]: {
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
    (d.feePct ?? 0) !== (saved.feePct ?? 0) ||
    (d.startDate ?? null) !== (saved.startDate ?? null) ||
    JSON.stringify(d.plan) !== JSON.stringify(saved.plan);

  const reach = PLAN_ORDER.map(
    (g) =>
      [
        g,
        freeMode
          ? freeSlots(g, p.y, p.m, d.buyTime).length
          : eligibleSlots(g, p.y, p.m, d.buyTime).length,
      ] as const,
  ).filter(([, n]) => n > 0);

  const say = (where: 'plan' | 'account', text: string, bad = false) =>
    setMsg({ where, text, bad });
  const note = (where: 'plan' | 'account') =>
    msg?.where === where && (
      <p className={`notice ${msg.bad ? 'is-error' : 'is-ok'}`} role="status">
        <Icon name={msg.bad ? 'alert' : 'check'} />
        <span>{msg.text}</span>
      </p>
    );

  async function share() {
    if (!d) return;
    const url = `${location.origin}/thiet-lap?ke-hoach=${planLink({ budget: d.budget, buyTime: d.buyTime, plan: d.plan, feePct: d.feePct }, st)}`;
    const stName = st ? STRATEGIES.find((x) => x.st === st)?.name : undefined;
    const text = freeMode
      ? 'Kế hoạch chơi Vietlott của mình (Tự do theo trò). Mở link để dùng thử trên Vietlott Fortune:'
      : `Kế hoạch chơi Vietlott của mình: tối đa ${fmtMoney(d.budget)} mỗi tháng${stName ? `, kiểu “${stName}”` : ''}. Mở link để dùng thử trên Vietlott Fortune:`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Vietlott Fortune', text, url });
      } catch {
        /* dismissed */
      }
      return;
    }
    const ok = await copyText(`${text} ${url}`);
    say(
      'plan',
      ok ? 'Đã chép link kế hoạch: dán vào Zalo hoặc tin nhắn để gửi.' : url,
      !ok,
    );
  }

  async function applyPlanAndNotify(extraSettings?: Partial<Settings>) {
    if (!d) return;
    setSavingRow(true);
    try {
      const merged = { ...d, ...extraSettings };
      const { error } = await saveSettings({
        budget: merged.budget,
        buyTime: merged.buyTime,
        plan: merged.plan,
        feePct: merged.feePct,
        startDate: merged.startDate,
        email: merged.email,
        reminderMin: merged.reminderMin,
        pauseUntil: merged.pauseUntil,
      });
      if (error) {
        say('plan', error.message, true);
        return;
      }
      shared.current = null;
      setHasSharedPreview(false);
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

  async function savePauseOnly(nextPause: string | null) {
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
          ? `Đã bật tạm nghỉ đến ngày ${nextPause.split('-').reverse().join('/')}.`
          : 'Đã bật chơi lại theo kế hoạch.',
      );
      reload();
    } finally {
      setSavingRow(false);
    }
  }

  async function exportJson() {
    if (!ctx) return;
    const { data: manual } = await supabase
      .from('vietlott_draw_sources')
      .select('*')
      .in('source', [...MANUAL_SOURCES]);
    download(
      `vietlott-fortune-sao-luu-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          tickets: ctx.tickets,
          manual,
          settings: d,
          favorites: ctx.favorites,
        },
        null,
        1,
      ),
      'application/json',
    );
  }

  async function importJson(file: File) {
    try {
      say('account', await importBackup(JSON.parse(await file.text())));
      reload();
    } catch (e) {
      say('account', `Không nhập được: ${(e as Error).message}`, true);
    }
  }

  const isGuest = !ctx.user;
  const isReturningMember =
    Boolean(ctx.user) && ctx.history.length > 0 && !hasSharedPreview;
  const paused = isPaused(saved.pauseUntil, today);
  const plusDays = (n: number) =>
    new Date(Date.parse(today) + n * 86400_000).toISOString().slice(0, 10);

  const modeSwitchBlock = (
    <fieldset
      className="seg"
      aria-label="Cách lập kế hoạch"
      style={{ marginBottom: 'var(--space-sm)' }}
    >
      <button
        type="button"
        aria-pressed={!freeMode}
        onClick={() => setPlanMode('budget')}
      >
        Theo ngân sách tháng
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
    <div className="choices" role="radiogroup" aria-label="Kiểu chơi">
      {STRATEGIES.map((x) => {
        const m = ahead(planOf(suggestPlan(x.st, d.budget)));
        return (
          <label
            key={x.st}
            className={`choice${base === x.st ? ' is-on' : ''}`}
          >
            <input
              type="radio"
              name="strategy"
              checked={base === x.st}
              onChange={() => choose(x.st)}
            />
            <span className="choice__t">
              {x.name}
              {x.st === 'return' && <span className="tag ok">Gợi ý</span>}
            </span>
            <span className="meta">
              {x.st === 'return' ? returnText : x.text}
            </span>
            <span className="choice__games">
              {PLAN_ORDER.filter((g) => suggestPlan(x.st, d.budget)[g]?.on).map(
                (g) => (
                  <i
                    key={g}
                    className="dot is-bought"
                    data-game={g}
                    title={GAMES[g].name}
                  />
                ),
              )}
            </span>
            <span className="choice__n">
              Bỏ 10.000 đ, nhận lại trung bình{' '}
              <b className="num">{fmtMoney(m.per10k)}</b>
            </span>
            <span className="meta">{m.n} vé từ nay đến cuối tháng</span>
          </label>
        );
      })}
    </div>
  );

  const gamesToggleBlock = (
    <>
      <div className="done" style={{ margin: 'var(--space-xs) 0' }}>
        {freeMode ? (
          <span className="tag ok">Bật trò nào, chơi đủ kỳ của trò đó</span>
        ) : st ? (
          <span className="tag ok">
            Đang theo gợi ý “{STRATEGIES.find((x) => x.st === st)?.name ?? ''}”
          </span>
        ) : (
          <>
            <span className="tag wait">
              {hasManualPins
                ? 'Bạn đã tự đặt giới hạn vé'
                : 'Tự chọn trò: đã tự chia số vé theo số tiền'}
            </span>
            {hasManualPins && (
              <button
                className="btn ghost sm"
                type="button"
                onClick={autoRebalance}
              >
                Tự chia lại số vé
              </button>
            )}
            <button
              className="btn ghost sm"
              type="button"
              onClick={() => choose(base)}
            >
              Dùng lại gợi ý “
              {STRATEGIES.find((x) => x.st === base)?.name ?? ''}”
            </button>
          </>
        )}
      </div>
      {freeMode && (
        <label
          className="done"
          style={{
            margin: 'var(--space-xs) 0 var(--space-sm)',
            alignItems: 'center',
          }}
        >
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
          <span>
            <b>Chỉ mở mua khi Jackpot cao / Chia giải</b>{' '}
            <span className="meta">
              (các kỳ thường sẽ ghi “Chưa đáng mua”, bạn vẫn bấm “Vẫn mua” được
              bất cứ lúc nào)
            </span>
          </span>
        </label>
      )}
      <ul className="games" aria-label="Trò chơi trong kế hoạch">
        {PLAN_ORDER.map((g) => {
          const ps = d.plan[g] ?? { on: false, target: null };
          const n = sched.filter((x) => x.g === g).length;
          const eligCount = freeMode
            ? freeSlots(g, p.y, p.m, d.buyTime).length
            : eligibleSlots(g, p.y, p.m, d.buyTime).length;
          const r = expectedReturn(g, cur);
          const filteredJackpot = freeMode ? smartFilter : floorNow > 0;
          const countLabel = !ps.on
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
              data-game={g}
              className={`gamerow${ps.on ? '' : ' is-off'}`}
            >
              <label className="switch">
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={ps.on}
                  checked={ps.on}
                  onChange={(e) => toggleGame(g, e.target.checked)}
                  aria-label={`Chơi ${GAMES[g].name}`}
                />
                <span aria-hidden="true" />
              </label>
              <span className="game">{GAMES[g].name}</span>
              <span className="gamerow__n num">{countLabel}</span>
              <span
                className="gamerow__r"
                title="Bỏ 10.000 đ, nhận lại trung bình"
              >
                <span className="gamerow__bar" aria-hidden="true">
                  <i style={{ '--w': Math.min(1, r) } as React.CSSProperties} />
                </span>
                <span className="num">nhận lại {per10k(r)}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="meta games__note">
        {freeMode
          ? 'Bật trò nào thì ứng dụng lên lịch mọi kỳ quay của trò đó trong tháng (Bingo18: 1 vé mỗi ngày). Không đặt mức chi tối đa.'
          : 'Bật hoặc tắt từng trò: ứng dụng tự chia lại số vé theo ngân sách tháng (mỗi kỳ tối đa 1 vé).'}
      </p>
      <YearSim mp={mp} cur={cur} />
      {(!freeMode || d.plan.lotto535?.on) && (
        <details className="more">
          <summary>
            {freeMode
              ? 'Chỉnh số vé ngày Lotto chia giải (không bắt buộc)'
              : 'Chỉnh số vé tối đa từng trò (không bắt buộc)'}
          </summary>
          <div className="form">
            {d.plan.lotto535?.on && (
              <label className="field">
                <span>Số vé mua mỗi ngày Lotto chia giải</span>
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
                    <span>Tối đa bao nhiêu vé {GAMES[g].name} mỗi tháng</span>
                    <input
                      className="input num"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={E}
                      value={d.plan[g]?.target ?? ''}
                      placeholder={`không giới hạn (${E} kỳ)`}
                      onChange={(e) => setTarget(g, e.target.value)}
                    />
                  </label>
                );
              })}
          </div>
        </details>
      )}
    </>
  );

  const budgetControlsBlock = (
    <>
      {modeSwitchBlock}
      {freeMode ? (
        <p className="meta">
          Không đặt mức chi tối đa mỗi tháng: muốn chơi trò nào thì bật trò đó ở
          danh sách trò chơi, ứng dụng sẽ gợi ý số cho mọi kỳ quay.
        </p>
      ) : (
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
      <div className="pay" style={{ marginTop: 'var(--space-xs)' }}>
        <span className="meta">Cách trả tiền thường dùng:</span>
        <fieldset className="seg" aria-label="Cách trả tiền thường dùng">
          <button
            type="button"
            aria-pressed={(d.feePct ?? 0) === 3}
            onClick={() => setFeePct(3)}
          >
            MoMo +3% (10.300 đ/vé)
          </button>
          <button
            type="button"
            aria-pressed={(d.feePct ?? 0) === 0}
            onClick={() => setFeePct(0)}
          >
            Không mất phí (10.000 đ/vé)
          </button>
        </fieldset>
      </div>
      {!isGuest && (
        <div className="pay" style={{ marginTop: 'var(--space-2xs)' }}>
          <label className="buy__k">
            <span className="meta">Bắt đầu tính tiền từ ngày:</span>
            <input
              className="input"
              type="date"
              value={d.startDate ?? ''}
              onChange={(e) => set({ startDate: e.target.value || null })}
            />
          </label>
        </div>
      )}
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
            {l} ({t})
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
      <section
        className="reach"
        aria-label={`Số kỳ mua được trong tháng ${p.m}`}
      >
        {reach.map(([g, n]) => (
          <span key={g} className="game" data-game={g}>
            {GAMES[g].name} <b className="num">{n} kỳ</b>
          </span>
        ))}
      </section>
      {!freeMode && minutesOf(d.buyTime) > 17 * 60 + 43 && (
        <p className="notice" role="status">
          <Icon name="clock" />
          <span>
            Giờ mua <b>{d.buyTime}</b> muộn hơn hạn mua <b>17:45</b> của Power
            6/55, Mega 6/45 và dòng Max 3D (quay 18:00), nên kế hoạch tháng chỉ
            lên lịch Bingo18 và Lotto 5/35 (21:00). Chọn <b>Chiều (17:30)</b>,{' '}
            <b>Trưa (12:00)</b> hoặc cách <b>Tự do theo trò</b> nếu muốn chơi
            các trò quay 18:00.
          </span>
        </p>
      )}
    </>
  );

  return (
    <>
      <h1>Thiết lập kế hoạch</h1>
      {note('plan')}

      {isReturningMember ? (
        <section className="section plan-summary" aria-labelledby="plan-h">
          <div className="start-head">
            <h2 id="plan-h">Kế hoạch đang chạy</h2>
            <button className="linkish" type="button" onClick={share}>
              Chia sẻ kế hoạch
            </button>
          </div>

          <ul className="plain plan-rows">
            {/* Row 1: Chế độ & Ngân sách */}
            <li className="plan-row">
              <div className="plan-row__head">
                <div>
                  <span className="meta">
                    {freeMode
                      ? 'Cách chơi và cách trả tiền'
                      : 'Ngân sách tháng'}
                  </span>
                  <p className="plan-row__val">
                    {freeMode ? (
                      <>
                        <b>Tự do theo trò</b> (không đặt mức chi tối đa) ·{' '}
                        {(d.feePct ?? 0) === 3 ? 'MoMo (+3%)' : 'Không mất phí'}
                      </>
                    ) : (
                      <>
                        <b className="num">{fmtMoney(d.budget)}</b>/tháng ·{' '}
                        {(d.feePct ?? 0) === 3 ? 'MoMo (+3%)' : 'Không mất phí'}
                      </>
                    )}
                  </p>
                </div>
                {editingRow !== 'budget' && (
                  <button
                    className="btn ghost sm"
                    type="button"
                    onClick={() => setEditingRow('budget')}
                  >
                    Sửa
                  </button>
                )}
              </div>
              {editingRow === 'budget' && (
                <div className="plan-row__edit">
                  {budgetControlsBlock}
                  <div
                    className="done"
                    style={{ marginTop: 'var(--space-sm)' }}
                  >
                    <button
                      className="btn"
                      type="button"
                      disabled={savingRow}
                      onClick={() => applyPlanAndNotify()}
                    >
                      {savingRow ? 'Đang lưu…' : 'Lưu thay đổi'}
                    </button>
                    <button
                      className="btn ghost"
                      type="button"
                      onClick={revert}
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}
            </li>

            {/* Row 2: Giờ mua & Nhắc hẹn */}
            <li className="plan-row" id="notify-h">
              <div className="plan-row__head">
                <div>
                  <span className="meta">Giờ mua và nhắc mua</span>
                  <p className="plan-row__val">
                    Mua lúc <b className="num">{d.buyTime}</b> · nhắc trước{' '}
                    <b className="num">{d.reminderMin} phút</b>
                    {d.email ? ` · ${d.email}` : ''}
                  </p>
                </div>
                {editingRow !== 'time' && (
                  <button
                    className="btn ghost sm"
                    type="button"
                    onClick={() => setEditingRow('time')}
                  >
                    Sửa
                  </button>
                )}
              </div>
              {editingRow === 'time' && (
                <div className="plan-row__edit">
                  {timeControlsBlock}
                  <div
                    className="form"
                    style={{ marginTop: 'var(--space-sm)' }}
                  >
                    <label className="field">
                      <span>Email nhận tin khi trúng thưởng</span>
                      <input
                        className="input"
                        type="email"
                        value={d.email ?? ''}
                        onChange={(e) => set({ email: e.target.value || null })}
                      />
                    </label>
                    <label className="field">
                      <span>Nhắc trước giờ mua bao nhiêu phút</span>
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
                  {ctx.user && <CalendarLink owner={ctx.user.id} />}
                  <InstallApp />
                  <PushToggle />
                  <div
                    className="done"
                    style={{ marginTop: 'var(--space-sm)' }}
                  >
                    <button
                      className="btn"
                      type="button"
                      disabled={savingRow}
                      onClick={() => applyPlanAndNotify()}
                    >
                      {savingRow ? 'Đang lưu…' : 'Lưu thay đổi'}
                    </button>
                    <button
                      className="btn ghost"
                      type="button"
                      onClick={revert}
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}
            </li>

            {/* Row 3: Kiểu chơi & Trò đang bật */}
            <li className="plan-row">
              <div className="plan-row__head">
                <div>
                  <span className="meta">Kiểu chơi và trò đang bật</span>
                  <p className="plan-row__val">
                    <b>
                      {freeMode
                        ? `Tự do theo trò${smartFilter ? ' (chỉ mua khi jackpot cao)' : ''}`
                        : st
                          ? (STRATEGIES.find((x) => x.st === st)?.name ??
                            'Tự chọn trò')
                          : 'Tự chọn trò'}
                    </b>{' '}
                    · còn <b className="num">{sched.length} vé</b> tháng {p.m} (
                    <span className="num">{fmtMoney(schedCost)}</span>)
                  </p>
                  <div className="plan-row__games">
                    {PLAN_ORDER.filter((g) => d.plan[g]?.on).map((g) => (
                      <span key={g} className="game" data-game={g}>
                        {GAMES[g].name}
                      </span>
                    ))}
                  </div>
                </div>
                {editingRow !== 'games' && (
                  <button
                    className="btn ghost sm"
                    type="button"
                    onClick={() => setEditingRow('games')}
                  >
                    Sửa
                  </button>
                )}
              </div>
              {editingRow === 'games' && (
                <div className="plan-row__edit">
                  {modeSwitchBlock}
                  {!freeMode && strategyPickerBlock}
                  {gamesToggleBlock}
                  <div
                    className="done"
                    style={{ marginTop: 'var(--space-sm)' }}
                  >
                    <button
                      className="btn"
                      type="button"
                      disabled={savingRow}
                      onClick={() => applyPlanAndNotify()}
                    >
                      {savingRow ? 'Đang lưu…' : 'Lưu thay đổi'}
                    </button>
                    <button
                      className="btn ghost"
                      type="button"
                      onClick={revert}
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}
            </li>

            {/* Row 4: Trạng thái / Tạm nghỉ */}
            <li className="plan-row" id="pause-h">
              <div className="plan-row__head">
                <div>
                  <span className="meta">Đang chơi hay tạm nghỉ</span>
                  <p className="plan-row__val">
                    {paused ? (
                      <span className="tag wait">
                        Đang tạm nghỉ đến{' '}
                        {(saved.pauseUntil ?? '')
                          .split('-')
                          .reverse()
                          .join('/')}
                      </span>
                    ) : (
                      <span className="tag ok">Đang chơi</span>
                    )}
                  </p>
                </div>
                {editingRow !== 'pause' && (
                  <button
                    className="btn ghost sm"
                    type="button"
                    onClick={() => {
                      setPauseDraft(saved.pauseUntil ?? plusDays(7));
                      setEditingRow('pause');
                    }}
                  >
                    {paused ? 'Chơi lại / Đổi' : 'Tạm nghỉ'}
                  </button>
                )}
              </div>
              {editingRow === 'pause' && (
                <div className="plan-row__edit">
                  <p className="meta">
                    Khi tạm nghỉ, ứng dụng không gợi ý mua vé và không nhắc giờ
                    mua tới ngày bạn chọn; các vé đã mua vẫn tự động dò thưởng.
                  </p>
                  <fieldset
                    className="chips plain"
                    aria-label="Mốc tạm nghỉ"
                    style={{ marginTop: 'var(--space-xs)' }}
                  >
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
                      <span className="meta">Đến ngày</span>
                      <input
                        className="input sm"
                        type="date"
                        min={plusDays(1)}
                        value={pauseDraft ?? ''}
                        onChange={(e) => setPauseDraft(e.target.value || null)}
                      />
                    </label>
                  </fieldset>
                  <div
                    className="done"
                    style={{ marginTop: 'var(--space-sm)' }}
                  >
                    <button
                      className="btn"
                      type="button"
                      disabled={savingRow}
                      onClick={() => savePauseOnly(pauseDraft)}
                    >
                      {savingRow ? 'Đang lưu…' : 'Lưu thay đổi'}
                    </button>
                    <button
                      className="btn ghost"
                      type="button"
                      onClick={revert}
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}
            </li>
          </ul>

          <div className="plan-summary__foot meta">
            <span>
              Bỏ 10.000 đ, nhận lại trung bình{' '}
              <b className="num">
                {fmtMoney(Math.round(schedBack * 1000) * 10)}
              </b>
              {reserve > 0
                ? ` · để dành ${fmtMoney(reserve)} cho ngày Lotto chia giải`
                : ''}
              .
            </span>
            <Link href="/phuong-phap">
              Vì sao chọn như vậy? Xem phương pháp →
            </Link>
          </div>
        </section>
      ) : (
        <section className="section wizard" aria-labelledby="plan-h">
          <h2 id="plan-h">
            {isGuest ? 'Dùng thử lập kế hoạch chơi' : 'Thiết lập 3 bước'}
          </h2>
          <p className="meta lede">
            {freeMode
              ? 'Tự do theo trò: thích trò nào bật trò đó, không đặt mức chi tối đa mỗi tháng.'
              : `Chọn mức chi tối đa mỗi tháng, giờ mua và kiểu chơi. Ứng dụng tự chọn những vé đáng mua nhất trong tháng ${p.m}.`}
          </p>
          <ol className="steps">
            <li className="step">
              <h3>
                <span className="step__n">1</span>
                {freeMode
                  ? 'Cách chơi và cách trả tiền'
                  : 'Ngân sách và cách trả tiền'}
              </h3>
              {budgetControlsBlock}
              {!freeMode && (
                <p className="meta">
                  Đây là mức chi tối đa mỗi tháng; ứng dụng không bắt bạn tiêu
                  hết.
                </p>
              )}
            </li>
            <li className="step">
              <h3>
                <span className="step__n">2</span>
                {freeMode ? 'Giờ nhắc mua' : 'Giờ mua và kiểu chơi'}
              </h3>
              {timeControlsBlock}
              {!freeMode && (
                <div style={{ marginTop: 'var(--space-sm)' }}>
                  {strategyPickerBlock}
                </div>
              )}
            </li>
            <li className="step">
              <h3>
                <span className="step__n">3</span>Kế hoạch dự kiến tháng {p.m}
              </h3>
              <ul className="budget" aria-label="Ngân sách đi đâu">
                <li>
                  <span>
                    Vé dự kiến từ nay đến cuối tháng ({sched.length} vé)
                  </span>
                  <span className="num">{fmtMoney(schedCost)}</span>
                </li>
                {!freeMode && reserve > 0 && (
                  <li>
                    <span>
                      Để dành cho ngày Lotto chia giải (
                      {d.plan.lotto535?.splitTickets ?? 10} vé)
                    </span>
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
                      <span>Tổng số tiền tối đa</span>
                      <span className="num">{fmtMoney(d.budget)}</span>
                    </li>
                  </>
                )}
              </ul>
              {gamesToggleBlock}
            </li>
          </ol>

          {isGuest ? (
            <div className="done apply is-dirty is-guest">
              <button className="btn" type="button" onClick={openAuth}>
                Đăng nhập hoặc tạo tài khoản
              </button>
              <span className="apply__sum num">
                <span>{sched.length} vé</span>
                <span>{fmtMoney(schedCost)}</span>
              </span>
              <span className="meta">
                {freeMode
                  ? 'Đăng nhập miễn phí để lưu kế hoạch Tự do theo trò này và tự dò thưởng.'
                  : `Đăng nhập miễn phí để lưu kế hoạch ${fmtMoney(d.budget)}/tháng này và tự dò thưởng.`}
              </span>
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
                {sched.length} vé · {fmtMoney(schedCost)}
              </span>
              {dirty && ctx.history.length > 0 && (
                <button className="linkish" type="button" onClick={revert}>
                  Bỏ thay đổi
                </button>
              )}
              <button className="linkish" type="button" onClick={share}>
                Chia sẻ kế hoạch này
              </button>
            </div>
          )}

          <p className="meta" style={{ marginTop: 'var(--space-sm)' }}>
            {cur ? (
              <>
                Jackpot hiện tại:{' '}
                {(['power655', 'mega645', 'lotto535'] as GameCode[])
                  .map((g) => {
                    const j = mainJackpot(g, cur);
                    if (j == null) return null;
                    const telem = gameJackpotEntry(g, cur);
                    return (
                      <span
                        key={g}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          marginRight: 'var(--space-xs)',
                        }}
                      >
                        <strong>{GAMES[g].name}</strong> {fmtTy(j)}{' '}
                        <FreshnessBadge telemetry={telem} now={now} />
                      </span>
                    );
                  })
                  .filter(Boolean)}{' '}
                ·{' '}
              </>
            ) : null}
            <Link
              href="/phuong-phap"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
              }}
            >
              Vì sao ứng dụng chọn như vậy? Xem phương pháp →
            </Link>
          </p>
        </section>
      )}

      {!isGuest && (
        <>
          <section className="section" aria-labelledby="favs-h">
            <h2 id="favs-h">Bộ số yêu thích</h2>
            <FavoritePicksManager
              favorites={ctx.favorites ?? []}
              onReload={reload}
            />
          </section>

          <details
            className="more fold-sec account-sec"
            id="account-fold"
            open={acctOpen}
            onToggle={(e) =>
              setAcctOpen((e.currentTarget as HTMLDetailsElement).open)
            }
          >
            <summary>
              <h2 id="account-h" style={{ scrollMarginTop: 'var(--space-lg)' }}>
                Tài khoản & Sao lưu
              </h2>
            </summary>
            <div className="account-sec__body">
              <div className="done signout" style={{ marginTop: 0 }}>
                <span className="meta">
                  Đang đăng nhập: {ctx.user?.email ?? ''}
                </span>
                {prov && <GoogleLink linked={prov.includes('google')} />}
                <button
                  className="btn ghost sm"
                  type="button"
                  onClick={() => supabase.auth.signOut({ scope: 'local' })}
                >
                  Đăng xuất
                </button>
              </div>

              <div className="account-block">
                <h3>Thông tin cá nhân</h3>
                <ProfileName profile={ctx.profile} onSaved={reload} />
              </div>

              <div className="account-block">
                <h3>Sao lưu dữ liệu</h3>
                <p className="meta">
                  Tải về một tệp chứa vé và kế hoạch của bạn để cất giữ, hoặc
                  khôi phục từ tệp đó. Vé của kỳ đã hết hạn mua không khôi phục
                  được.
                </p>
                <div className="done" style={{ marginTop: 'var(--space-md)' }}>
                  <button
                    className="btn ghost"
                    type="button"
                    onClick={exportJson}
                  >
                    <Icon name="download" />
                    Tải bản sao lưu
                  </button>
                  {/* biome-ignore format: preserve contract line structure */}
                  <label className="btn ghost"><Icon name="upload" />Khôi phục từ tệp<input type="file" accept=".json,application/json" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ''; }} /></label>
                </div>
                {note('account')}
              </div>

              <details className="more">
                <summary>
                  {prov && !prov.includes('email')
                    ? 'Đặt mật khẩu'
                    : 'Đổi mật khẩu'}
                </summary>
                <ChangePassword hasPassword={!prov || prov.includes('email')} />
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
      <p className="meta">
        Tên hiển thị ở góc trên ứng dụng thay cho email (chỉ riêng bạn thấy). Bỏ
        trống nếu muốn hiển thị email.
      </p>
      <div className="form">
        <label className="field">
          <span>Tên hiển thị (không bắt buộc)</span>
          <input
            className="input"
            maxLength={50}
            autoComplete="name"
            placeholder="VD: Minh Anh"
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
          <span>Mật khẩu mới (từ 6 ký tự)</span>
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
    await supabase.auth.signOut({ scope: 'local' });
    location.assign('/');
  }
  return (
    <div className="form">
      <p className="meta">
        Xóa vĩnh viễn tài khoản <b>{email}</b> cùng toàn bộ vé, kế hoạch, tên
        hiển thị và thông báo của bạn, ngay lập tức. Không khôi phục được. Muốn
        giữ lại dữ liệu, hãy <b>Tải bản sao lưu</b> ở mục trên trước.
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
          {busy ? 'Đang xóa…' : 'Xóa tài khoản vĩnh viễn'}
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
    at = (v: number) => `${Math.min(100, (v / top) * 100)}%`;
  return (
    <details
      className="more sim"
      onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
    >
      <summary>Nếu chơi như vậy 1 năm thì sao?</summary>
      {!r ? (
        <p className="meta">{open ? 'Đang tính…' : ''}</p>
      ) : r.tickets === 0 ? (
        <p className="meta">Kế hoạch chưa có vé nào.</p>
      ) : (
        <div className="sim__body">
          <p className="meta">
            Kế hoạch tháng này lặp lại 12 tháng: {r.tickets} vé, tiền vé{' '}
            {fmtMoney(r.spent)} (máy tính chơi thử 400 lần).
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
            <span className="sim__even" style={{ left: at(r.spent) }}>
              <small>hòa vốn</small>
            </span>
          </div>
          <ul className="plain meta">
            <li>
              8 trên 10 lần chơi thử: nhận lại từ {fmtMoney(q(0.1))} đến{' '}
              {fmtMoney(q(0.9))}.
            </li>
            <li>
              Tính trung bình (kể cả vài lần hiếm hoi trúng lớn): nhận lại{' '}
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
  if (linked) return <span className="tag ok">Đã liên kết Google</span>;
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
        : `Đã gửi liên kết xác nhận tới ${email}. Mở email và bấm liên kết để hoàn tất đổi email đăng nhập.`,
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        change();
      }}
    >
      <p className="meta">
        Chỉ đổi email dùng để đăng nhập. Email nhận tin trúng thưởng là riêng,
        không bị đổi theo.
      </p>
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
            Gửi liên kết xác nhận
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

interface BackupPayload {
  settings?: LegacySettingsFields;
  tickets?: Array<Record<string, unknown>>;
  manual?: Array<Record<string, unknown>>;
  favorites?: Array<{
    id?: string;
    game?: GameCode;
    pick?: FavoritePick['pick'];
    label?: string | null;
  }>;
}

async function saveSettings(s: LegacySettingsFields) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: { message: 'Chưa đăng nhập.' } };
  const row: Record<string, unknown> = {};
  if (s.budget != null) row.budget = s.budget;
  if (s.buyTime || s.buy_time) row.buy_time = s.buyTime ?? s.buy_time;
  if (s.avoidPopular != null || s.avoid_popular != null)
    row.avoid_popular = s.avoidPopular ?? s.avoid_popular;
  if (s.startDate !== undefined || s.start_date !== undefined)
    row.start_date = s.startDate ?? s.start_date;
  if (s.email !== undefined) row.email = s.email;
  if (s.reminderMin != null || s.reminder_min != null)
    row.reminder_min = s.reminderMin ?? s.reminder_min;
  if (s.pauseUntil !== undefined || s.pause_until !== undefined)
    row.pause_until = s.pauseUntil ?? s.pause_until;
  if (s.plan) row.plan = s.plan;
  const fee = s.feePct ?? s.fee_pct;
  if (fee != null) row.fee_pct = fee;
  return supabase.from('vietlott_settings').update(row).eq('owner', user.id);
}

async function importBackup(j: BackupPayload): Promise<string> {
  const out: string[] = [];
  if (j.settings) {
    const { error } = await saveSettings(j.settings);
    if (error) {
      out.push(`thiết lập lỗi (${error.message})`);
    } else {
      try {
        const from =
          j.settings.startDate ?? j.settings.start_date ?? vnDate(Date.now());
        await saveHistory(j.settings as Settings, from);
        out.push('đã nhập thiết lập');
      } catch (e) {
        out.push(`thiết lập lỗi (${(e as Error).message})`);
      }
    }
  }
  let ok = 0,
    closed = 0;
  for (const t of j.tickets ?? []) {
    const iso = (v: unknown) =>
      typeof v === 'number' ? new Date(v).toISOString() : v;
    const row: Record<string, unknown> = t.draw_key
      ? { ...t, owner: undefined }
      : {
          id: t.id,
          game: t.game,
          draw_key: t.key,
          draw_date: t.drawDate,
          draw_ti: t.ti ?? 0,
          draw_id: t.drawId ?? null,
          draw_at: iso(t.drawAt),
          pick: t.pick,
          method: t.method,
          stake: t.stake ?? 10000,
          fee: t.fee ?? 0,
          confirmed_at: iso(t.confirmedAt),
          actual_won: t.actual ?? null,
        };
    const { error } = await supabase
      .from('vietlott_tickets')
      .upsert(row, { onConflict: 'id', ignoreDuplicates: true });
    if (error) closed++;
    else ok++;
  }
  if (j.tickets?.length)
    out.push(
      `${ok} vé đã nhập${closed ? `, ${closed} vé đã qua hạn mua không nhập được` : ''}`,
    );
  let m = 0;
  for (const r of j.manual ?? []) {
    const row =
      r.draw_id != null
        ? {
            game: r.game,
            draw_id: r.draw_id,
            source: r.source,
            numbers: r.numbers,
            draw_date: r.draw_date,
          }
        : {
            game: r.game,
            draw_id: r.draw,
            source: r.src,
            draw_date: r.date,
            numbers: typeof r.res === 'string' ? r.res.match(/\d{3}/g) : r.res,
          };
    const { error } = await supabase.from('vietlott_draw_sources').upsert(row, {
      onConflict: 'game,draw_id,source',
      ignoreDuplicates: true,
    });
    if (!error) m++;
  }
  if (j.manual?.length) out.push(`${m}/${j.manual.length} kết quả nhập tay`);
  let favCount = 0;
  for (const f of j.favorites ?? []) {
    if (f.game && f.pick) {
      const { error } = await supabase.from('vietlott_favorite_picks').upsert(
        {
          ...(f.id ? { id: f.id } : {}),
          game: f.game,
          pick: f.pick,
          label: f.label ?? null,
        },
        { onConflict: 'id', ignoreDuplicates: true },
      );
      if (!error) favCount++;
    }
  }
  if (j.favorites?.length) out.push(`${favCount} bộ số yêu thích`);
  return out.length
    ? `${out.join('; ')}.`
    : 'Tệp không có vé, kết quả hay thiết lập.';
}

function FavoritePicksManager({
  favorites,
  onReload,
}: {
  favorites: FavoritePick[];
  onReload: () => void;
}) {
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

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

  return (
    <div className="fav-manager">
      <p className="meta">
        Các bộ số đã lưu để chọn nhanh khi mua vé (tối đa{' '}
        {MAX_FAVORITES_PER_GAME} bộ số mỗi trò).
      </p>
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
        <p className="meta empty-favs">
          Chưa có bộ số yêu thích nào. Khi bấm “Đổi số” lúc mua vé ở Hôm nay,
          bạn có thể lưu bộ số tự chọn làm số yêu thích.
        </p>
      ) : (
        gamesWithFavs.map((g) => {
          const list = byGame[g] ?? [];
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
              <ul className="plain fav-list">
                {list.map((fav) => (
                  <FavoriteItem
                    key={fav.id}
                    fav={fav}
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
  onReload,
  setErr,
  setMsg,
}: {
  fav: FavoritePick;
  onReload: () => void;
  setErr: (e: string) => void;
  setMsg: (m: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(fav.label ?? '');
  const [busy, setBusy] = useState(false);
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
      await deleteFavorite(fav.id);
      setMsg(`Đã xóa bộ số ${pickText(fav.pick)} khỏi danh sách yêu thích.`);
      setTimeout(() => setMsg(''), 3000);
      onReload();
    } catch (err: unknown) {
      setErr(err instanceof Error ? err.message : 'Không thể xóa bộ số.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="fav-item">
      {editing ? (
        <form className="fav-item__edit" onSubmit={handleRename}>
          <input
            ref={inputRef}
            className="input sm"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Tên gợi nhớ (ví dụ: Vé may mắn)"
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
            <span className="fav-item__pick num">{pickText(fav.pick)}</span>
          </div>
          <div className="fav-item__actions">
            <button
              type="button"
              className="btn ghost sm"
              disabled={busy}
              onClick={() => {
                setLabel(fav.label ?? '');
                setEditing(true);
              }}
            >
              Đổi tên
            </button>
            <button
              type="button"
              className="btn ghost sm"
              disabled={busy}
              onClick={handleDelete}
            >
              Xóa
            </button>
          </div>
        </>
      )}
    </li>
  );
}
