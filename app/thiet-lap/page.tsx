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
  isPaused,
  jackpotsAt,
  MANUAL_SOURCES,
  MAX_FAVORITES_PER_GAME,
  pickText,
  planLink,
  readPlanLink,
  renameFavorite,
  type Settings,
  saveHistory,
  supabase,
} from '@/lib/app';
import type { GameCode } from '@/lib/picks';
import {
  breakEven,
  eligibleSlots,
  expectedReturn,
  type GamePlan,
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
import { GAMES, pad, vnDate, vnParts } from '@/lib/schedule';
import { simulateYear, type YearPlan, type YearResult } from '@/lib/simulate';
import { FreshnessBadge } from '../freshness';
import { useCtx } from '../hooks';
import { GoogleG, Icon } from '../icons';
import { per10k } from '../returns';
import { NeedsLogin } from '../shell';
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
    text: 'Chỉ Bingo18 và Max 3D: hay trúng giải nhỏ. Không mua Power, Mega.',
  },
  {
    st: 'jackpot',
    name: 'Săn jackpot',
    text: 'Mua Power, Mega, Lotto mọi kỳ để mong trúng lớn. Lỗ nhiều nhất.',
  },
];
type Msg = {
  where: 'plan' | 'notify' | 'account';
  text: string;
  bad: boolean;
} | null;
type SettingsTab = 'plan' | 'prefs' | 'account';

function hashToSettingsTab(hash: string): SettingsTab {
  if (hash === '#notify-h' || hash === '#favs-h') return 'prefs';
  if (hash === '#account-h') return 'account';
  return 'plan';
}

export default function SettingsPage() {
  const { ctx, err, reload } = useCtx();
  const [d, setD] = useState<Settings | null>(null);
  const [st, setSt] = useState<Strategy | null>(null);
  const [base, setBase] = useState<Strategy>('return');
  const [msg, setMsg] = useState<Msg>(null);
  const [tab, setTab] = useState<SettingsTab>('plan');
  const pinnedTargets = useRef<Partial<Record<GameCode, boolean>>>({});
  const pinnedSplit = useRef(false);
  /** How this account signs in ('email' = with a password, 'google'), for Đổi/Đặt mật khẩu and Liên kết Google. */
  const [prov, setProv] = useState<string[] | null>(null);
  useEffect(() => {
    if (ctx?.user)
      supabase.auth
        .getUserIdentities()
        .then(({ data }) =>
          setProv(data?.identities.map((i) => i.provider) ?? []),
        );
  }, [ctx?.user?.id]);
  // A plan shared as a link (?ke-hoach=) sits on top of the saved settings as unapplied changes until "Áp dụng" or "Bỏ thay
  // đổi" (data reloads keep it); the link leaves the address so a page reload does not bring it back.
  const shared = useRef<PlanSettings | null | 'unread'>('unread');
  const [sharedAsk, setSharedAsk] = useState(false);
  useEffect(() => {
    setSharedAsk(new URLSearchParams(location.search).has('ke-hoach'));
    const syncHash = () => setTab(hashToSettingsTab(location.hash));
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);
  useEffect(() => {
    if (!ctx) return;
    let s = structuredClone(ctx.settings);
    if (shared.current === 'unread' && ctx.user) {
      const link = readPlanLink(
        new URLSearchParams(location.search).get('ke-hoach'),
      );
      shared.current = link;
      if (new URLSearchParams(location.search).has('ke-hoach'))
        history.replaceState(null, '', location.pathname);
      if (link)
        setMsg({
          where: 'plan',
          bad: false,
          text: `Bạn đang xem kế hoạch được chia sẻ: ${fmtMoney(link.budget)} mỗi tháng, mua lúc ${link.buyTime}. Bấm “Áp dụng kế hoạch” để dùng, hoặc “Bỏ thay đổi” để giữ kế hoạch cũ.`,
        });
    }
    if (shared.current && shared.current !== 'unread')
      s = { ...s, ...shared.current };
    const found = strategyOf(s.plan, s.budget);
    const now0 = Date.now(),
      p0 = vnParts(now0),
      cur0 = jackpotsAt(ctx)(now0);
    const autoBalanced = suggestCustomPlan(
      s.plan,
      p0.y,
      p0.m,
      s.budget,
      s.buyTime,
      s.feePct ?? 0,
      cur0,
    );
    const pins: Partial<Record<GameCode, boolean>> = {};
    if (!found) {
      for (const g of PLAN_ORDER) {
        if (
          s.plan[g]?.target != null &&
          s.plan[g]?.target !== autoBalanced[g]?.target
        )
          pins[g] = true;
      }
    }
    pinnedTargets.current = pins;
    pinnedSplit.current =
      !found &&
      s.plan.lotto535?.splitTickets != null &&
      s.plan.lotto535.splitTickets !== splitFor(s.budget);
    setD(s);
    setSt(found);
    setBase(found ?? 'return');
  }, [ctx]);
  if (err)
    return (
      <>
        <h1>Thiết lập kế hoạch</h1>
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>Không tải được dữ liệu: {err}</span>
        </p>
      </>
    );
  if (ctx && !ctx.user && sharedAsk) {
    return (
      <>
        <h1>Thiết lập kế hoạch</h1>
        <NeedsLogin text="Bạn được chia sẻ một kế hoạch chơi. Đăng nhập (hoặc tạo tài khoản) để xem và áp dụng nó." />
      </>
    );
  }
  if (ctx && !ctx.user) {
    return (
      <>
        <h1>Thiết lập kế hoạch</h1>
        <NeedsLogin text="Chọn ngân sách, giờ mua và kiểu chơi; ứng dụng gợi ý kế hoạch từng tháng. Đăng nhập để lập kế hoạch." />
      </>
    );
  }
  if (!ctx || !d)
    return (
      <>
        <h1>Thiết lập kế hoạch</h1>
        <p className="loading" role="status">
          Đang tải thiết lập…
        </p>
      </>
    );

  const now = Date.now(),
    p = vnParts(now),
    jk = jackpotsAt(ctx),
    cur = jk(now);
  const planOf = (plan: Settings['plan']) =>
    monthPlan(
      p.y,
      p.m,
      { budget: d.budget, buyTime: d.buyTime, plan, feePct: d.feePct },
      jk,
      d.feePct,
    );
  /** Tickets from today to the month's end and their average money back per 10.000 đ: what choosing a strategy now changes. */
  const ahead = (m: MonthPlan) => {
    let n = 0,
      r = 0;
    for (const [g, G] of Object.entries(m.games))
      for (const sl of G!.slots)
        if (!sl.released && sl.closeAt > now) {
          n++;
          r += expectedReturn(g as GameCode, jk(sl.closeAt), sl.split);
        }
    return { n, per10k: n ? Math.round((r / n) * 1000) * 10 : 0 };
  };
  // "Ít lỗ nhất" says how big a jackpot must be, as of now: where a Power/Mega ticket returns as much as Max 3D/Bingo18.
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
  // This month from the day the ledger starts (as Lịch chơi counts): draws before it were never the player's.
  const first = ctx.tickets.map((t) => t.draw_date).sort()[0];
  const start = d.startDate ?? first ?? vnDate(now);
  const sched = Object.entries(mp.games).flatMap(([g, G]) =>
    G!.slots
      .filter((x) => !x.released && x.date >= start)
      .map((x) => ({ g: g as GameCode, x })),
  );
  const feePerTicket = Math.round((10000 * (d.feePct ?? 0)) / 100);
  const ticketCost = 10000 + feePerTicket;
  const before =
    Object.values(mp.games).reduce(
      (a, G) =>
        a +
        G!.slots.filter(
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
  // Budget left after the scheduled tickets: one split day's tickets kept back (if Lotto is on), the rest unused.
  const reserve = d.plan.lotto535?.on
    ? Math.min(
        Math.max(0, d.budget - before - schedCost),
        (d.plan.lotto535.splitTickets ?? 10) * ticketCost,
      )
    : 0;
  const spare = Math.max(0, d.budget - before - schedCost - reserve);
  const saved = ctx.settings;
  const set = (patch: Partial<Settings>) => setD({ ...d, ...patch });
  const rebalance = (
    nextPlan: Settings['plan'],
    nextBudget = d.budget,
    nextBuyTime = d.buyTime,
    nextFeePct = d.feePct ?? 0,
  ) => {
    const balanced = suggestCustomPlan(
      nextPlan,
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
      budget: nextBudget,
      buyTime: nextBuyTime,
      feePct: nextFeePct,
      plan: balanced,
    });
  };
  const setBudget = (budget: number) =>
    st
      ? setD({ ...d, budget, plan: suggestPlan(st, budget) })
      : rebalance(d.plan, budget, d.buyTime, d.feePct ?? 0);
  const setFeePct = (feePct: number) =>
    st ? set({ feePct }) : rebalance(d.plan, d.budget, d.buyTime, feePct);
  const setBuyTime = (buyTime: string) =>
    st ? set({ buyTime }) : rebalance(d.plan, d.budget, buyTime, d.feePct ?? 0);
  const revert = () => {
    shared.current = null;
    setMsg(null);
    pinnedTargets.current = {};
    pinnedSplit.current = false;
    const f = strategyOf(saved.plan, saved.budget);
    setD({
      ...d,
      budget: saved.budget,
      buyTime: saved.buyTime,
      feePct: saved.feePct,
      plan: structuredClone(saved.plan),
    });
    setSt(f);
    setBase(f ?? 'return');
  };
  const choose = (s: Strategy) => {
    pinnedTargets.current = {};
    pinnedSplit.current = false;
    setSt(s);
    setBase(s);
    setD({ ...d, plan: suggestPlan(s, d.budget) });
  };
  const toggleGame = (g: GameCode, on: boolean) => {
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
    pinnedSplit.current || Object.values(pinnedTargets.current).some(Boolean);
  const floorNow = returnFloor(d, cur);
  const dirty =
    d.budget !== saved.budget ||
    d.buyTime !== saved.buyTime ||
    (d.feePct ?? 0) !== (saved.feePct ?? 0) ||
    (d.startDate ?? null) !== (saved.startDate ?? null) ||
    JSON.stringify(d.plan) !== JSON.stringify(saved.plan);
  const reach = PLAN_ORDER.map(
    (g) => [g, eligibleSlots(g, p.y, p.m, d.buyTime).length] as const,
  ).filter(([, n]) => n > 0);
  const say = (
    where: 'plan' | 'notify' | 'account',
    text: string,
    bad = false,
  ) => setMsg({ where, text, bad });
  const note = (where: 'plan' | 'notify' | 'account') =>
    msg?.where === where && (
      <p className={`notice ${msg.bad ? 'is-error' : 'is-ok'}`} role="status">
        <Icon name={msg.bad ? 'alert' : 'check'} />
        <span>{msg.text}</span>
      </p>
    );

  /** Chia sẻ kế hoạch: the phone's share sheet (Zalo, Messenger…) where there is one, else the link is copied. */
  async function share() {
    const url = `${location.origin}/thiet-lap?ke-hoach=${planLink({ budget: d!.budget, buyTime: d!.buyTime, plan: d!.plan }, st)}`;
    const text = `Kế hoạch chơi Vietlott của mình: tối đa ${fmtMoney(d!.budget)} mỗi tháng${st ? `, kiểu “${STRATEGIES.find((x) => x.st === st)!.name}”` : ''}. Mở link để dùng thử trên Vietlott Fortune:`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Vietlott Fortune', text, url });
      } catch {
        /* closed the sheet */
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
  async function apply() {
    const { error } = await saveSettings({
      budget: d!.budget,
      buyTime: d!.buyTime,
      plan: d!.plan,
      feePct: d!.feePct,
      startDate: d!.startDate,
    });
    if (error) return say('plan', error.message, true);
    shared.current = null;
    try {
      await saveHistory(d!, vnDate(Date.now()));
    } catch (e) {
      return say('plan', (e as Error).message, true);
    }
    say(
      'plan',
      `Đã lưu. Lịch chơi từ hôm nay dùng kế hoạch mới; các ngày đã qua giữ nguyên.`,
    );
    reload();
  }
  async function saveNotify() {
    const { error } = await saveSettings({
      email: d!.email,
      reminderMin: d!.reminderMin,
    });
    if (error) say('notify', error.message, true);
    else {
      say('notify', 'Đã lưu.');
      reload();
    }
  }
  async function exportJson() {
    const { data: manual } = await supabase
      .from('vietlott_draw_sources')
      .select('*')
      .in('source', [...MANUAL_SOURCES]);
    download(
      `vietlott-fortune-sao-luu-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          tickets: ctx!.tickets,
          manual,
          settings: d,
          favorites: ctx!.favorites,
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
      say('account', 'Không nhập được: ' + (e as Error).message, true);
    }
  }
  const selectTab = (next: SettingsTab) => {
    setTab(next);
    if (typeof history !== 'undefined') {
      const h =
        next === 'prefs' ? '#notify-h' : next === 'account' ? '#account-h' : '';
      history.replaceState(null, '', `${location.pathname}${h}`);
    }
  };
  const favCount = (ctx.favorites ?? []).length;

  return (
    <>
      <h1>Thiết lập kế hoạch</h1>
      <div
        className="seg results-tabs settings-tabs"
        role="group"
        aria-label="Mục thiết lập"
      >
        <button
          type="button"
          aria-pressed={tab === 'plan'}
          onClick={() => selectTab('plan')}
        >
          Kế hoạch{dirty && tab !== 'plan' ? ' •' : ''}
        </button>
        <button
          type="button"
          aria-pressed={tab === 'prefs'}
          onClick={() => selectTab('prefs')}
        >
          Nhắc giờ & Số ruột{favCount > 0 ? ` (${favCount})` : ''}
        </button>
        <button
          type="button"
          aria-pressed={tab === 'account'}
          onClick={() => selectTab('account')}
        >
          Tài khoản
        </button>
      </div>
      {tab === 'plan' && (
        <>
          <section className="section wizard" aria-labelledby="plan-h">
            <h2 id="plan-h">Kế hoạch chơi</h2>
            <p className="meta lede">
              Trả lời 3 câu hỏi, ứng dụng sẽ gợi ý kế hoạch. Bạn có thể chỉnh
              rồi bấm “Áp dụng kế hoạch”. Kế hoạch dùng luôn cho các tháng sau,
              tới khi bạn đổi.
            </p>
            <ol className="steps">
              <li className="step">
                <h3>
                  <span className="step__n">1</span>Mỗi tháng chi tối đa bao
                  nhiêu?
                </h3>
                <div
                  className="chips plain"
                  role="group"
                  aria-label="Ngân sách mỗi tháng"
                >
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
                          Number(e.target.value.replace(/\D/g, '')) || 0,
                        )
                      }
                      aria-label="Ngân sách khác (đ)"
                    />
                    <span className="meta">đ</span>
                  </label>
                </div>
                <div className="pay" style={{ marginTop: 'var(--space-xs)' }}>
                  <span className="meta">Cách trả tiền thường dùng:</span>
                  <div
                    className="seg"
                    role="group"
                    aria-label="Phí thanh toán trong kế hoạch"
                  >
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
                  </div>
                </div>
                <div className="pay" style={{ marginTop: 'var(--space-2xs)' }}>
                  <label className="buy__k">
                    <span className="meta">Bắt đầu tính tiền từ ngày:</span>
                    <input
                      className="input"
                      type="date"
                      value={d.startDate ?? ''}
                      onChange={(e) =>
                        set({ startDate: e.target.value || null })
                      }
                    />
                  </label>
                </div>
                <p className="meta">
                  Đây là số tiền tối đa (đã tính phí nếu chọn MoMo). Ứng dụng
                  không bắt bạn tiêu hết.
                </p>
              </li>
              <li className="step">
                <h3>
                  <span className="step__n">2</span>Bạn thường mua vé lúc nào
                  trong ngày?
                </h3>
                <div className="chips plain" role="group" aria-label="Giờ mua">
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
                      onChange={(e) =>
                        e.target.value && setBuyTime(e.target.value)
                      }
                      aria-label="Giờ mua khác"
                    />
                  </label>
                </div>
                <p className="meta">
                  Mua vào giờ này, tháng {p.m} bạn mua được số kỳ sau:
                </p>
                <div
                  className="reach"
                  aria-label={`Số kỳ mua được trong tháng ${p.m}`}
                >
                  {reach.map(([g, n]) => (
                    <span key={g} className="game" data-game={g}>
                      {GAMES[g].name} <b className="num">{n} kỳ</b>
                    </span>
                  ))}
                </div>
              </li>
              <li className="step">
                <h3>
                  <span className="step__n">3</span>Bạn muốn chơi kiểu nào?
                </h3>
                <div
                  className="choices"
                  role="radiogroup"
                  aria-label="Kiểu chơi"
                >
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
                          {x.st === 'return' && (
                            <span className="tag ok">Gợi ý</span>
                          )}
                        </span>
                        <span className="meta">
                          {x.st === 'return' ? returnText : x.text}
                        </span>
                        <span className="choice__games">
                          {PLAN_ORDER.filter(
                            (g) => suggestPlan(x.st, d.budget)[g]?.on,
                          ).map((g) => (
                            <i
                              key={g}
                              className="dot is-bought"
                              data-game={g}
                              title={GAMES[g].name}
                            />
                          ))}
                        </span>
                        <span className="choice__n">
                          Bỏ 10.000 đ, kỳ vọng nhận lại{' '}
                          <b className="num">{fmtMoney(m.per10k)}</b>
                        </span>
                        <span className="meta">
                          {m.n} vé từ nay đến cuối tháng
                        </span>
                      </label>
                    );
                  })}
                </div>
              </li>
              <li className="step">
                <h3>
                  <span className="step__n">4</span>Kế hoạch của bạn tháng {p.m}
                </h3>
                <ul className="budget" aria-label="Ngân sách đi đâu">
                  {before > 0 && (
                    <li>
                      <span>
                        Đầu tháng, trước ngày bạn bắt đầu (
                        {start
                          .split('-')
                          .reverse()
                          .slice(0, 2)
                          .map(Number)
                          .join('/')}
                        ), không tính
                      </span>
                      <span className="num">{fmtMoney(before)}</span>
                    </li>
                  )}
                  <li>
                    <span>
                      Vé sẽ mua từ nay đến cuối tháng ({sched.length} vé)
                    </span>
                    <span className="num">{fmtMoney(schedCost)}</span>
                  </li>
                  {reserve > 0 && (
                    <li>
                      <span>
                        Để dành cho ngày Lotto chia giải (thường 1–2 lần mỗi
                        tháng, {d.plan.lotto535?.splitTickets ?? 10} vé mỗi lần)
                      </span>
                      <span className="num">{fmtMoney(reserve)}</span>
                    </li>
                  )}
                  <li>
                    <span>
                      Còn dư, không phải tiêu (mỗi kỳ chỉ mua 1 vé; jackpot nhỏ
                      thì bỏ qua)
                    </span>
                    <span className="num">{fmtMoney(spare)}</span>
                  </li>
                  <li className="budget__sum">
                    <span>Tổng số tiền tối đa</span>
                    <span className="num">{fmtMoney(d.budget)}</span>
                  </li>
                </ul>
                <p className="meta">
                  Kỳ vọng toán học mỗi 10.000 đ tiền vé nhận lại{' '}
                  {fmtMoney(Math.round(schedBack * 1000) * 10)}
                  {d.feePct ? ' (chưa tính phí MoMo)' : ''}. Về lâu dài vẫn lỗ.
                </p>
                <div className="done" style={{ margin: 'var(--space-xs) 0' }}>
                  {st ? (
                    <span className="tag ok">
                      Đang theo gợi ý “
                      {STRATEGIES.find((x) => x.st === st)!.name}”
                    </span>
                  ) : (
                    <>
                      <span className="tag wait">
                        {hasManualPins
                          ? 'Bạn đã tự đặt giới hạn vé'
                          : 'Tự chọn trò — đã tự chia số vé theo vốn'}
                      </span>
                      {hasManualPins && (
                        <button
                          className="btn ghost sm"
                          type="button"
                          onClick={autoRebalance}
                        >
                          Tự chia lại số vé theo vốn
                        </button>
                      )}
                      <button
                        className="btn ghost sm"
                        type="button"
                        onClick={() => choose(base)}
                      >
                        Dùng lại gợi ý “
                        {STRATEGIES.find((x) => x.st === base)!.name}”
                      </button>
                    </>
                  )}
                </div>
                <ul className="games" aria-label="Trò chơi trong kế hoạch">
                  {PLAN_ORDER.map((g) => {
                    const ps = d.plan[g] ?? { on: false, target: null };
                    const n = sched.filter((x) => x.g === g).length;
                    const r = expectedReturn(g, cur);
                    const countLabel = !ps.on
                      ? 'không chơi'
                      : n === 0 &&
                          floorNow > 0 &&
                          (g === 'power655' || g === 'mega645')
                        ? 'chờ jackpot'
                        : n === 0 && floorNow > 0 && g === 'lotto535'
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
                          title="Bỏ 10.000 đ, kỳ vọng nhận lại"
                        >
                          <span className="gamerow__bar" aria-hidden="true">
                            <i
                              style={
                                { '--w': Math.min(1, r) } as React.CSSProperties
                              }
                            />
                          </span>
                          <span className="num">kỳ vọng {per10k(r)}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className="meta games__note">
                  Bật hoặc tắt từng trò: hệ thống tự gợi ý lại số vé theo vốn
                  (mỗi kỳ tối đa 1 vé để không nhân lỗ kỳ vọng trên cùng một
                  kỳ). Số vé tính từ hôm nay đến cuối tháng. Thanh cho biết bỏ
                  10.000 đ thì kỳ vọng toán học nhận lại bao nhiêu: thanh càng
                  dài càng ít lỗ, đầy thanh là hòa vốn.
                </p>
                <YearSim mp={mp} cur={cur} />
                <details className="more">
                  <summary>Chỉnh chi tiết (không bắt buộc)</summary>
                  <div className="form">
                    {d.plan.lotto535?.on && (
                      <label className="field">
                        <span>Số vé mua mỗi ngày Lotto chia giải</span>
                        <input
                          className="input num"
                          type="number"
                          min={1}
                          max={100}
                          value={d.plan.lotto535.splitTickets ?? ''}
                          placeholder={String(splitFor(d.budget))}
                          onChange={(e) => setSplitTickets(e.target.value)}
                        />
                      </label>
                    )}
                    {PLAN_ORDER.filter((g) => d.plan[g]?.on).map((g) => {
                      const E = eligibleSlots(g, p.y, p.m, d.buyTime).length;
                      return (
                        <label key={g} className="field">
                          <span>
                            Tối đa bao nhiêu vé {GAMES[g].name} mỗi tháng
                          </span>
                          <input
                            className="input num"
                            type="number"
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
              </li>
            </ol>
            <div className={`done apply${dirty ? ' is-dirty' : ''}`}>
              <button
                className="btn"
                type="button"
                disabled={!dirty}
                onClick={apply}
              >
                Áp dụng kế hoạch
              </button>
              {dirty ? (
                <>
                  <span className="apply__sum num">
                    {sched.length} vé · {fmtMoney(schedCost)}
                  </span>
                  <span className="meta">
                    Bạn đã đổi kế hoạch, chưa áp dụng.
                  </span>
                  <button className="linkish" type="button" onClick={revert}>
                    Bỏ thay đổi
                  </button>
                </>
              ) : (
                <>
                  <span className="meta">Đang dùng kế hoạch này.</span>
                  <button className="linkish" type="button" onClick={share}>
                    Chia sẻ kế hoạch này
                  </button>
                </>
              )}
            </div>
            {note('plan')}
            <details
              className="more hint"
              style={{ marginTop: 'var(--space-md)' }}
            >
              <summary>Vì sao ứng dụng chọn như vậy?</summary>
              <ul className="plain meta">
                <li>
                  Ứng dụng so từng kỳ: bỏ 10.000 đ thì kỳ vọng toán học nhận lại
                  bao nhiêu (đã trừ thuế, và tính cả khả năng phải chia jackpot
                  với người cùng trúng). Max 3D và Bingo18 có giải cố định nên
                  được mua trước.
                </li>
                <li>
                  Power, Mega, Lotto chỉ được mua khi kỳ vọng nhận lại cao hơn
                  Max 3D, Bingo18 (hiện {per10k(returnFloor(d, cur))} mỗi 10.000
                  đ). Điều đó chỉ xảy ra khi jackpot rất lớn.
                </li>
                <li>
                  Ngày Lotto 5/35 chia giải: khi jackpot vượt 12 tỷ mà không ai
                  trúng, kỳ 21:00 hôm sau chia hết tiền jackpot cho các giải
                  nhỏ. Những lần gần đây, kỳ vọng mỗi 10.000 đ nhận lại khoảng{' '}
                  {per10k(expectedReturn('lotto535', cur, true))}, nên ngày đó
                  ứng dụng mua nhiều vé và chọn số đặc biệt ít người đánh.
                </li>
                <li>
                  Power, Mega tránh các bộ số nhiều người hay chọn (ví dụ toàn
                  số dưới 32, dãy số liên tiếp): nếu trúng jackpot thì ít phải
                  chia với người khác.
                </li>
                <li>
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
                        .filter(Boolean)}
                      {cur.lotto535?.split_date
                        ? `; ngày ${cur.lotto535.split_date.split('-').reverse().slice(0, 2).join('/')} Lotto chia giải`
                        : ''}
                      .
                    </>
                  ) : (
                    'Chưa có số jackpot hiện tại.'
                  )}
                </li>
              </ul>
            </details>
          </section>

          <Pause until={ctx.settings.pauseUntil} onSaved={reload} />
        </>
      )}

      {tab === 'prefs' && (
        <>
          <section className="section" aria-labelledby="notify-h">
            <h2 id="notify-h">Nhắc giờ mua và thông báo</h2>
            <div className="form">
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
                  min={0}
                  value={d.reminderMin}
                  onChange={(e) =>
                    set({
                      reminderMin: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                />
              </label>
            </div>
            <div className="done" style={{ marginTop: 'var(--space-md)' }}>
              <button className="btn ghost" type="button" onClick={saveNotify}>
                Lưu
              </button>
            </div>
            <CalendarLink owner={ctx.user!.id} />
            <InstallApp />
            <PushToggle />
            {note('notify')}
          </section>

          <section className="section" aria-labelledby="favs-h">
            <h2 id="favs-h">Bộ số yêu thích</h2>
            <FavoritePicksManager
              favorites={ctx.favorites ?? []}
              onReload={reload}
            />
          </section>
        </>
      )}

      {tab === 'account' && (
        <>
          <section className="section" aria-labelledby="account-h">
            <h2 id="account-h">Cộng đồng</h2>
            <Community profile={ctx.profile} onSaved={reload} />
          </section>

          <details className="more fold-sec">
            <summary>
              <h2>
                {prov && !prov.includes('email')
                  ? 'Đặt mật khẩu'
                  : 'Đổi mật khẩu'}
              </h2>
            </summary>
            <ChangePassword hasPassword={!prov || prov.includes('email')} />
          </details>

          <details className="more fold-sec">
            <summary>
              <h2>Đổi email đăng nhập</h2>
            </summary>
            <ChangeLoginEmail />
          </details>

          <details className="more fold-sec">
            <summary>
              <h2>Sao lưu dữ liệu</h2>
            </summary>
            <p className="meta">
              Tải về một tệp chứa vé và kế hoạch của bạn để cất giữ, hoặc khôi
              phục từ tệp đó. Vé của kỳ đã hết hạn mua không khôi phục được.
            </p>
            <div className="done" style={{ marginTop: 'var(--space-md)' }}>
              <button className="btn ghost" type="button" onClick={exportJson}>
                <Icon name="download" />
                Tải bản sao lưu
              </button>
              {/* biome-ignore format: preserve contract line structure */}
              <label className="btn ghost"><Icon name="upload" />Khôi phục từ tệp<input type="file" accept=".json,application/json" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ''; }} /></label>
            </div>
            {note('account')}
          </details>
          <details className="more fold-sec">
            <summary>
              <h2>Xóa tài khoản</h2>
            </summary>
            <DeleteAccount email={ctx.user!.email} />
          </details>
          <div className="done signout">
            <span className="meta">Đang đăng nhập: {ctx.user!.email}</span>
            {prov && <GoogleLink linked={prov.includes('google')} />}
            <button
              className="btn ghost"
              type="button"
              onClick={() => supabase.auth.signOut({ scope: 'local' })}
            >
              Đăng xuất
            </button>
          </div>
        </>
      )}
      <p className="meta fine links">
        <Link href="/ung-ho">
          <Icon name="coffee" />
          Ủng hộ tác giả
        </Link>
        <Link href="/chinh-sach-rieng-tu">Chính sách quyền riêng tư</Link>
      </p>
    </>
  );
}

/** Nickname (shown in the feed if opted in) and "Chia sẻ khi trúng". No leaderboard: only wins people choose to share. */
function Community({
  profile,
  onSaved,
}: {
  profile: { nickname: string | null; share_wins: boolean };
  onSaved: () => void;
}) {
  const [nick, setNick] = useState(profile.nickname ?? '');
  const [share, setShare] = useState(profile.share_wins);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function save() {
    const nickname = nick.trim() || null;
    if (share && !nickname)
      return setMsg({
        ok: false,
        text: 'Cần đặt biệt danh để chia sẻ khi trúng.',
      });
    const { error } = await supabase
      .from('vietlott_profiles')
      .upsert({ nickname, share_wins: share }, { onConflict: 'owner' });
    if (error)
      return setMsg({
        ok: false,
        text:
          error.code === '23505'
            ? 'Biệt danh này đã có người dùng.'
            : error.code === '23514'
              ? 'Biệt danh dài từ 2 đến 24 ký tự.'
              : error.message,
      });
    setMsg({ ok: true, text: 'Đã lưu.' });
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
        Biệt danh hiện ở mục “Cả nhà trúng thưởng” (trang Kết quả) khi bạn
        trúng, nếu bạn bật “Chia sẻ khi trúng”. Số tiền và vé của bạn không hiện
        ở nơi nào khác.
      </p>
      <div className="form">
        <label className="field">
          <span>Biệt danh (2 đến 24 ký tự)</span>
          <input
            className="input"
            minLength={2}
            maxLength={24}
            value={nick}
            onChange={(e) => setNick(e.target.value)}
          />
        </label>
        <label className="done">
          <input
            type="checkbox"
            checked={share}
            onChange={(e) => setShare(e.target.checked)}
          />
          <span>Chia sẻ khi trúng</span>
        </label>
        <div className="done">
          <button className="btn ghost" type="submit">
            Lưu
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

/** Old password proves identity (re-sign-in), then the new one is set. No email round-trip. */
/** hasPassword false: an account made with Google sets a first password (then email + password signs in too), no old one. */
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
      const check = await supabase.auth.signInWithPassword({
        email: user!.email!,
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

/** Xóa tài khoản: vietlott_delete_me() removes the player's tickets, settings, history, profile, 🎉 and phone subscriptions,
 *  then the Auth user. Typing XÓA guards the button; nothing can be undone, so the backup is offered first. */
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
        Xóa vĩnh viễn tài khoản <b>{email}</b> cùng toàn bộ vé, kế hoạch, biệt
        danh và thông báo của bạn, ngay lập tức. Không khôi phục được. Muốn giữ
        lại dữ liệu, hãy <b>Tải bản sao lưu</b> ở mục trên trước.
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

/** "Tạm nghỉ chơi": no tickets suggested and no buying alerts until a date (pause_until; the player plays again on that
 *  day). Wins are still checked and emailed. Saved at once, apart from the plan's "Áp dụng". */
function Pause({
  until,
  onSaved,
}: {
  until: string | null;
  onSaved: () => void;
}) {
  const today = vnDate(Date.now());
  const [day, setDay] = useState('');
  const [err, setErr] = useState('');
  const paused = isPaused(until, today);
  async function save(v: string | null) {
    const { error } = await saveSettings({ pauseUntil: v });
    if (error) setErr(error.message);
    else {
      setErr('');
      onSaved();
    }
  }
  const plus = (n: number) => {
    const t = new Date(Date.parse(today) + n * 86400_000);
    return t.toISOString().slice(0, 10);
  };
  return (
    <section className="section" aria-labelledby="pause-h">
      <h2 id="pause-h">Tạm nghỉ chơi</h2>
      {paused ? (
        <>
          <p className="notice is-ok">
            <Icon name="check" />
            <span>
              Đang tạm nghỉ đến ngày {until!.split('-').reverse().join('/')}.
              Ứng dụng không gợi ý mua vé và không nhắc mua; vé đã mua vẫn được
              dò.
            </span>
          </p>
          <div className="done" style={{ marginTop: 'var(--space-sm)' }}>
            <button
              className="btn ghost"
              type="button"
              onClick={() => save(null)}
            >
              Chơi lại ngay
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="meta">
            Muốn nghỉ một thời gian? Ứng dụng sẽ không gợi ý mua vé và không
            nhắc mua, tới ngày bạn chọn. Vé đã mua vẫn được dò.
          </p>
          <div className="done" style={{ marginTop: 'var(--space-sm)' }}>
            <button
              className="btn ghost"
              type="button"
              onClick={() => save(plus(7))}
            >
              Nghỉ 1 tuần
            </button>
            <button
              className="btn ghost"
              type="button"
              onClick={() => save(plus(30))}
            >
              Nghỉ 1 tháng
            </button>
            <label className="buy__k">
              <span className="meta">Đến ngày</span>
              <input
                className="input"
                type="date"
                min={plus(1)}
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            </label>
            {day && (
              <button
                className="btn ghost"
                type="button"
                onClick={() => save(day)}
              >
                Nghỉ
              </button>
            )}
          </div>
        </>
      )}
      {err && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{err}</span>
        </p>
      )}
    </section>
  );
}

/** "Nếu chơi như vậy 1 năm thì sao?": this month's plan repeated 12 times, played 400 times with random draws and the real
 *  prize rules (lib/simulate.ts). Runs only while open, so the wizard stays quick. */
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
      const s = G!.slots.filter((x) => !x.released);
      return [
        g,
        { n: s.length * 12, split: s.filter((x) => x.split).length * 12 },
      ];
    }),
  );
  const key = JSON.stringify(plan);
  useEffect(() => {
    if (!open) return;
    setR(null);
    const t = setTimeout(() => setR(simulateYear(plan, cur, 400, 7)), 30);
    return () => clearTimeout(t);
  }, [open, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = (f: number) =>
    r!.got[Math.min(r!.got.length - 1, Math.floor(f * r!.got.length))];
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
            {fmtMoney(r.spent)} (kết quả mô phỏng Monte Carlo 400 lần thử).
          </p>
          <p className="sim__big">
            Trung vị mô phỏng (50% trường hợp): nhận lại khoảng{' '}
            <b className="num">{fmtMoney(q(0.5))}</b>, tức lỗ khoảng{' '}
            <b className="num">{fmtMoney(r.spent - q(0.5))}</b>.
          </p>
          <div
            className="sim__bar"
            role="img"
            aria-label={`Mô phỏng 400 lần: 80% trường hợp (phân vị 10%–90%) nhận lại từ ${fmtMoney(q(0.1))} đến ${fmtMoney(q(0.9))}; tiền vé ${fmtMoney(r.spent)}`}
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
              Khoảng phân vị 10%–90% trong mô phỏng (80% số năm): nhận lại từ{' '}
              {fmtMoney(q(0.1))} đến {fmtMoney(q(0.9))}.
            </li>
            <li>
              Trung bình mô phỏng (tính cả các năm hiếm hoi trúng lớn): nhận lại{' '}
              {fmtMoney(r.mean)}. Mức trung vị thực nghiệm thấp hơn nhiều do
              phân phối giải thưởng lệch về giải độc đắc cực hiếm, khác với kỳ
              vọng lý thuyết giải tích.
            </li>
            <li>Tỷ lệ có lời sau 1 năm mô phỏng: {times(r.pProfit)}.</li>
            <li>
              Trúng ít nhất một giải từ 1 triệu trở lên trong năm:{' '}
              {times(r.pBig)}.
            </li>
            {r.pJackpot > 0 && (
              <li>
                Kỳ vọng xác suất trúng jackpot: khoảng 1 trên{' '}
                {Math.round(1 / r.pJackpot).toLocaleString('vi-VN')}.
              </li>
            )}
          </ul>
          <p className="meta">
            Ứng dụng chạy mô phỏng ngẫu nhiên Monte Carlo 400 năm theo đúng luật
            trả thưởng và jackpot hiện tại để ước lượng phân vị thực nghiệm,
            phân biệt với kỳ vọng toán học lý thuyết dài hạn.
          </p>
        </div>
      )}
    </details>
  );
}

/** An account made with email and password can also sign in with Google: same email or another one. Needs "Allow manual
 *  linking" in Supabase Auth; Google brings the player back to this page. */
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
      <button className="btn ghost google" type="button" onClick={link}>
        <GoogleG />
        Liên kết Google
      </button>
      {err && <span className="error">{err}</span>}
    </>
  );
}

/** Auth email only; the alert email above is a separate setting. Auth is shared with other apps in the Supabase project. */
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
        : `Đã gửi liên kết xác nhận tới ${email}. Mở email và bấm liên kết; trang mở ra sau đó có thể trông lạ, cứ bỏ qua, email vẫn được đổi.`,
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
        Chỉ đổi email dùng để đăng nhập. Email nhận tin trúng thưởng ở mục trên
        là riêng, không bị đổi theo.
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

async function saveSettings(s: Partial<Settings>) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const row: Record<string, unknown> = {};
  if (s.budget != null) row.budget = s.budget;
  if (s.buyTime || (s as any).buy_time)
    row.buy_time = s.buyTime ?? (s as any).buy_time;
  if (s.avoidPopular != null || (s as any).avoid_popular != null)
    row.avoid_popular = s.avoidPopular ?? (s as any).avoid_popular;
  if (s.startDate !== undefined || (s as any).start_date !== undefined)
    row.start_date = s.startDate ?? (s as any).start_date;
  if (s.email !== undefined) row.email = s.email;
  if (s.reminderMin != null || (s as any).reminder_min != null)
    row.reminder_min = s.reminderMin ?? (s as any).reminder_min;
  if (s.pauseUntil !== undefined || (s as any).pause_until !== undefined)
    row.pause_until = s.pauseUntil ?? (s as any).pause_until;
  if (s.plan) row.plan = s.plan;
  const fee = s.feePct ?? (s as any).fee_pct;
  if (fee != null) row.fee_pct = fee;
  return supabase.from('vietlott_settings').update(row).eq('owner', user!.id);
}

/** Accepts this app's export (snake_case rows) and the artifact's export (camelCase, ms timestamps, Max 3D results as a 60-char string). */
async function importBackup(j: any): Promise<string> {
  const out: string[] = [];
  if (j.settings) {
    const { error } = await saveSettings(j.settings);
    if (error) {
      out.push(`thiết lập lỗi (${error.message})`);
    } else {
      try {
        const from =
          j.settings.startDate ?? j.settings.start_date ?? vnDate(Date.now());
        await saveHistory(j.settings, from);
        out.push('đã nhập thiết lập');
      } catch (e) {
        out.push(`thiết lập lỗi (${(e as Error).message})`);
      }
    }
  }
  let ok = 0,
    closed = 0;
  for (const t of j.tickets ?? []) {
    const iso = (v: any) =>
      typeof v === 'number' ? new Date(v).toISOString() : v;
    const row = t.draw_key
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
      `${ok} vé đã nhập${closed ? `, ${closed} vé đã qua giờ khóa không nhập được` : ''}`,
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
    ? out.join('; ') + '.'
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
      (acc[fav.game] ??= []).push(fav);
      return acc;
    },
    {},
  );

  const gamesWithFavs = PLAN_ORDER.filter((g) => (byGame[g]?.length ?? 0) > 0);

  return (
    <div className="fav-manager">
      <p className="meta">
        Các bộ số đã lưu để chọn nhanh khi mua vé. Bạn có thể đổi tên gợi nhớ
        hoặc xóa các bộ số không còn dùng (tối đa {MAX_FAVORITES_PER_GAME} bộ số
        mỗi trò).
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
          Chưa có bộ số yêu thích nào. Khi mua vé ở trang Lịch chơi, bạn có thể
          lưu bộ số tự chọn làm số yêu thích.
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
    } catch (err: any) {
      setErr(err.message ?? 'Không thể đổi tên bộ số.');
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
    } catch (err: any) {
      setErr(err.message ?? 'Không thể xóa bộ số.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="fav-item">
      {editing ? (
        <form className="fav-item__edit" onSubmit={handleRename}>
          <input
            className="input sm"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Tên gợi nhớ (ví dụ: Vé may mắn)"
            maxLength={30}
            autoFocus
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
