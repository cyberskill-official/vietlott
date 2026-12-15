'use client';
import { useEffect, useRef, useState } from 'react';
import {
  DATA_GAMES,
  type DataGame,
  fmtId,
  fmtTy,
  fmtVN,
  jackpotsAt,
  missingDraws,
  spokenResult,
  supabase,
  withTimeout,
} from '@/lib/app';
import type { GameCode } from '@/lib/picks';
import { mainJackpot } from '@/lib/planner';
import { GAME_START_DATES, GAMES, vnDate } from '@/lib/schedule';
import { ResultBalls } from '../balls';
import { GameLogo } from '../game-logo';
import { triggerSyncLatest, useCtx, useNow } from '../hooks';
import { Icon } from '../icons';
import { SpeakButton } from '../speak';
import { Check } from './check';
import { type DrawPrizeItem, DrawPrizes, PrizeGuide } from './prize-guide';

type Draw = {
  draw_id: number;
  draw_date: string;
  draw_at: string;
  draw_time?: string;
  numbers: (number | string)[];
  status: string;
  prizes?: DrawPrizeItem[] | null;
  jackpot?: number | null;
};

const PENDING = 'Đang kiểm tra';
const PAGE = 30;
// The first screen shows a short list; "Xem thêm" loads PAGE more.
const FIRST = 10;

export default function Results() {
  const { ctx, err, reload, retry, isSyncing, isWatchingDraw } = useCtx();
  const now = useNow();
  const [activeTab, setActiveTab] = useState<'draws' | 'check' | 'guide'>(
    'draws',
  );
  const [isNarrow, setIsNarrow] = useState(false);
  const [game, setGame] = useState<DataGame>('power655');
  const [draws, setDraws] = useState<Draw[] | null>(null);
  const [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const [prefilledDraw, setPrefilledDraw] = useState<{
    game: GameCode;
    drawId: number;
    nonce: number;
  } | null>(null);
  const drawsOutRef = useRef<HTMLDivElement>(null);

  function selectTab(nextTab: 'draws' | 'check' | 'guide', focusCheck = false) {
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (nextTab === 'draws') params.delete('view');
      else params.set('view', nextTab);
      const q = params.toString();
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${q ? `?${q}` : ''}`,
      );
    }
    if (focusCheck && nextTab === 'check') {
      requestAnimationFrame(() => {
        const heading = document.getElementById('check-h');
        heading?.scrollIntoView({
          block: 'start',
          behavior:
            typeof window !== 'undefined' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
              ? 'auto'
              : 'smooth',
        });
        const input = document.getElementById(
          'check-nums-input',
        ) as HTMLInputElement | null;
        input?.focus({ preventScroll: true });
      });
    } else if (nextTab === 'guide') {
      requestAnimationFrame(() => {
        const guideEl = document.querySelector<HTMLElement>(
          '.kq-panel--guide .prize-guide',
        );
        guideEl?.scrollIntoView({ block: 'nearest' });
      });
    }
  }

  function handleDoKyNay(g: GameCode, drawId: number) {
    setPrefilledDraw({ game: g, drawId, nonce: Date.now() });
    selectTab('check', true);
  }

  const [drawIdInput, setDrawIdInput] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [debouncedDrawId, setDebouncedDrawId] = useState('');
  const [debouncedDate, setDebouncedDate] = useState('');

  const today = vnDate(now);
  const minDate = GAME_START_DATES[game];
  const isFiltered = Boolean(debouncedDrawId || debouncedDate);
  const prevSyncRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedDrawId(drawIdInput.trim());
      setDebouncedDate(dateFilter);
    }, 300);
    return () => clearTimeout(timer);
  }, [drawIdInput, dateFilter]);

  function handleDrawIdChange(val: string) {
    setDrawIdInput(val);
    if (val && dateFilter) setDateFilter('');
  }

  function handleDateChange(val: string) {
    setDateFilter(val);
    if (val && drawIdInput) setDrawIdInput('');
  }

  function clearFilters() {
    setDrawIdInput('');
    setDateFilter('');
    setDebouncedDrawId('');
    setDebouncedDate('');
    setSearchErr(null);
  }

  function handleSelectGame(g: DataGame) {
    if (g !== game) {
      setDraws(null);
      setGame(g);
      setDrawIdInput('');
      setDateFilter('');
      setDebouncedDrawId('');
      setDebouncedDate('');
      setSearchErr(null);
    }
  }

  async function handleSyncNow() {
    setSyncing(true);
    try {
      await triggerSyncLatest(true);
      await reload();
      setRefreshNonce((n) => n + 1);
    } finally {
      setSyncing(false);
    }
  }

  const loadingMoreRef = useRef(false);

  async function handleLoadMore() {
    if (!draws || draws.length === 0 || busy || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    const lastDraw = draws[draws.length - 1];
    setBusy(true);
    try {
      const q = supabase
        .from('vietlott_draws')
        .select(
          'draw_id,draw_date,draw_at,draw_time,numbers,status,prizes,jackpot',
        )
        .eq('game', game)
        .order('draw_id', { ascending: false })
        .lt('draw_id', lastDraw.draw_id)
        .limit(PAGE);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      const rows = data ?? [];
      setDraws((prev) => {
        if (!prev) return rows;
        const seen = new Set(prev.map((d) => d.draw_id));
        const fresh = rows.filter((d) => !seen.has(d.draw_id));
        return [...prev, ...fresh];
      });
      setEnd(rows.length < PAGE);
    } catch (e) {
      setSearchErr((e as Error).message);
    } finally {
      loadingMoreRef.current = false;
      setBusy(false);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshNonce explicitly triggers re-fetch after sync
  useEffect(() => {
    let live = true;
    setBusy(true);
    setSearchErr(null);
    (async () => {
      try {
        if (debouncedDrawId) {
          const targetId = parseInt(debouncedDrawId, 10);
          if (Number.isNaN(targetId) || targetId <= 0) {
            if (!live) return;
            setDraws([]);
            setEnd(true);
            setBusy(false);
            setSearchErr('Mã kỳ quay không hợp lệ.');
            return;
          }
          const { data, error } = await withTimeout(
            supabase
              .from('vietlott_draws')
              .select(
                'draw_id,draw_date,draw_at,draw_time,numbers,status,prizes,jackpot',
              )
              .eq('game', game)
              .eq('draw_id', targetId),
            6_000,
          );
          if (!live) return;
          if (error) throw new Error(error.message);
          const rows = data ?? [];
          setDraws(rows);
          setEnd(true);
          if (rows.length === 0) {
            setSearchErr(
              `Không tìm thấy kỳ quay #${targetId} của ${GAMES[game].name}. Vui lòng kiểm tra lại số kỳ trên vé.`,
            );
          }
        } else if (debouncedDate) {
          const { data, error } = await withTimeout(
            supabase
              .from('vietlott_draws')
              .select(
                'draw_id,draw_date,draw_at,draw_time,numbers,status,prizes,jackpot',
              )
              .eq('game', game)
              .eq('draw_date', debouncedDate)
              .order('draw_time', { ascending: false })
              .limit(200),
            6_000,
          );
          if (!live) return;
          if (error) throw new Error(error.message);
          const rows = data ?? [];
          setDraws(rows);
          setEnd(true);
          if (rows.length === 0) {
            const d = debouncedDate.split('-').reverse().join('/');
            setSearchErr(
              `Không tìm thấy kỳ quay ${GAMES[game].name} nào vào ngày ${d}.`,
            );
          }
        } else {
          const q = supabase
            .from('vietlott_draws')
            .select(
              'draw_id,draw_date,draw_at,draw_time,numbers,status,prizes,jackpot',
            )
            .eq('game', game)
            .order('draw_id', { ascending: false })
            .limit(FIRST);
          const { data, error } = await withTimeout(q, 6_000);
          if (!live) return;
          if (error) throw new Error(error.message);
          const rows = data ?? [];
          setDraws(rows);
          setEnd(rows.length < FIRST);
        }
      } catch (e) {
        if (!live) return;
        setSearchErr((e as Error).message);
        setDraws((prev) => prev ?? []);
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [game, debouncedDrawId, debouncedDate, refreshNonce]);

  useEffect(() => {
    if (!ctx?.lastSync) return;
    if (prevSyncRef.current === undefined) {
      prevSyncRef.current = ctx.lastSync;
      return;
    }
    if (ctx.lastSync === prevSyncRef.current) return;
    prevSyncRef.current = ctx.lastSync;
    if (!debouncedDrawId && !debouncedDate) {
      let live = true;
      (async () => {
        const { data, error } = await supabase
          .from('vietlott_draws')
          .select(
            'draw_id,draw_date,draw_at,draw_time,numbers,status,prizes,jackpot',
          )
          .eq('game', game)
          .order('draw_id', { ascending: false })
          .limit(FIRST);
        if (!live || error || !data) return;
        const oldest = data.at(-1)?.draw_id ?? 0;
        setDraws((prev) => [
          ...data,
          ...(prev ?? []).filter((d) => d.draw_id < oldest),
        ]);
      })();
      return () => {
        live = false;
      };
    }
  }, [ctx?.lastSync, game, debouncedDrawId, debouncedDate]);

  const hasCtx = Boolean(ctx);
  const hasDraws = Boolean(draws);
  const didInitialViewFocusRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 55.99rem)');
    const syncMq = () => setIsNarrow(mq.matches);
    syncMq();
    mq.addEventListener('change', syncMq);
    return () => mq.removeEventListener('change', syncMq);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: hasDraws re-runs the scroll after the list above the form loads
  useEffect(() => {
    const syncFromLocation = (forceFocus = false) => {
      const searchParams = new URLSearchParams(location.search);
      const view = searchParams.get('view');
      const isCheckView =
        searchParams.has('shared') ||
        searchParams.has('sms') ||
        view === 'check';
      if (view === 'guide' || location.hash === '#prize-guide-h') {
        setActiveTab('guide');
      } else if (
        location.hash === '#check-h' ||
        location.hash === '#do-ve' ||
        isCheckView
      ) {
        setActiveTab('check');
        if (forceFocus || !didInitialViewFocusRef.current) {
          didInitialViewFocusRef.current = true;
          requestAnimationFrame(() => {
            (
              document.getElementById('check-nums-input') as HTMLElement | null
            )?.focus({ preventScroll: true });
          });
        }
      } else if (location.hash === '#draws-h' || view === 'draws') {
        setActiveTab('draws');
      }
    };
    const onHashChange = () => syncFromLocation(true);
    if (typeof window !== 'undefined') {
      syncFromLocation(false);
      window.addEventListener('hashchange', onHashChange);
    }
    if (
      hasCtx &&
      (location.hash === '#check-h' ||
        location.hash === '#do-ve' ||
        location.hash === '#draws-h')
    ) {
      const targetId =
        location.hash === '#do-ve' ? 'check-h' : location.hash.slice(1);
      requestAnimationFrame(() => {
        document.getElementById(targetId)?.scrollIntoView({ block: 'start' });
        if (targetId === 'check-h' && !didInitialViewFocusRef.current) {
          didInitialViewFocusRef.current = true;
          (
            document.getElementById('check-nums-input') as HTMLElement | null
          )?.focus({ preventScroll: true });
        }
      });
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('hashchange', onHashChange);
      }
    };
  }, [hasCtx, hasDraws]);

  const filteredResultKey = `${searchErr ?? ''}|${draws?.length ?? -1}`;
  useEffect(() => {
    if (!isFiltered || busy || !filteredResultKey) return;
    if (typeof window === 'undefined' || window.innerWidth >= 896) return;
    requestAnimationFrame(() => {
      const target =
        drawsOutRef.current?.querySelector<HTMLElement>(
          '.notice.is-error, ol.draws',
        ) ?? drawsOutRef.current;
      target?.scrollIntoView({
        block: 'nearest',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      });
    });
  }, [isFiltered, busy, filteredResultKey]);

  if (err) {
    return (
      <div>
        <h1>Kết quả</h1>
        <div className="notice is-error err-box" role="alert">
          <Icon name="alert" />
          <div className="err-box__body">
            <span>Không kết nối được máy chủ kết quả lúc này.</span>
            <p className="meta">Chi tiết: {err}</p>
            <div className="done">
              <button
                className="btn sm"
                type="button"
                onClick={() => {
                  retry();
                  setRefreshNonce((n) => n + 1);
                }}
              >
                Thử lại
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const missing =
    ctx && game !== 'bingo18' ? missingDraws(game, ctx.last[game], now) : [];
  const jp =
    ctx && (game === 'power655' || game === 'mega645' || game === 'lotto535')
      ? mainJackpot(game, jackpotsAt(ctx)(now))
      : null;

  return (
    <div className={`kq-page is-tab-${activeTab}`}>
      <div className="start-head">
        <h1>Kết quả</h1>
      </div>

      <fieldset className="seg kq-mode-switch" aria-label="Chế độ xem Kết quả">
        <button
          type="button"
          aria-pressed={
            isNarrow ? activeTab === 'draws' : activeTab !== 'guide'
          }
          onClick={() => selectTab('draws')}
        >
          Mở thưởng
          <span className="kq-tab-desktop-ext"> &amp; Dò vé</span>
        </button>
        <button
          type="button"
          className="kq-tab-mobile-only"
          aria-pressed={activeTab === 'check'}
          onClick={() => selectTab('check', true)}
        >
          Dò vé
        </button>
        <button
          type="button"
          aria-pressed={activeTab === 'guide'}
          onClick={() => selectTab('guide')}
        >
          Giải & Thuế
        </button>
      </fieldset>

      <div className="kq-sections">
        <section
          className={`section kq-panel kq-panel--draws${activeTab === 'draws' ? ' is-active' : ''}`}
          aria-labelledby="draws-h"
        >
          <div className="start-head">
            <h2 id="draws-h">Các kỳ quay</h2>
            <div className="draws__head-meta">
              {syncing ||
              isSyncing ||
              (isWatchingDraw && missing.length > 0) ? (
                <span className="live-pill" role="status">
                  <span className="live-dot" aria-hidden="true" />
                  {syncing || isSyncing
                    ? 'Đang kiểm tra kết quả mới…'
                    : 'Đang trong giờ mở thưởng'}
                </span>
              ) : (
                ctx?.lastSync && (
                  <span className="meta">
                    Cập nhật {fmtVN(Date.parse(ctx.lastSync))}
                  </span>
                )
              )}
              <button
                className="linkish sync-btn"
                type="button"
                disabled={syncing}
                onClick={handleSyncNow}
              >
                {syncing ? 'Đang kiểm tra…' : 'Kiểm tra kết quả mới'}
              </button>
            </div>
          </div>
          <fieldset className="chips" aria-label="Lọc kết quả theo trò chơi">
            {DATA_GAMES.map((g) => (
              <button
                key={g}
                type="button"
                data-game={g}
                aria-pressed={game === g}
                onClick={() => handleSelectGame(g)}
              >
                {GAMES[g].name}
                {g === 'max3d' ? ', 3D+' : ''}
              </button>
            ))}
          </fieldset>

          <details className="more draws__find">
            <summary>Tìm kỳ khác</summary>
            <search className="draws__search" aria-label="Tìm kỳ quay">
              <label className="field">
                <span>Mã kỳ</span>
                <input
                  className="input num"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  placeholder="VD: 1150"
                  value={drawIdInput}
                  onChange={(e) => handleDrawIdChange(e.target.value)}
                  aria-label="Mã kỳ quay"
                />
              </label>
              <label className="field">
                <span>Ngày quay</span>
                <input
                  className="input"
                  type="date"
                  min={minDate}
                  max={today}
                  value={dateFilter}
                  onChange={(e) => handleDateChange(e.target.value)}
                  aria-label="Ngày quay"
                />
              </label>
              <button
                className="btn ghost sm"
                type="button"
                onClick={clearFilters}
                disabled={!drawIdInput && !dateFilter && !isFiltered}
              >
                Xóa bộ lọc
              </button>
            </search>
          </details>

          <div ref={drawsOutRef} className="draws__out">
            {searchErr && (
              <div className="notice is-error err-box" role="alert">
                <Icon name="alert" />
                <div className="err-box__body">
                  <span>{searchErr}</span>
                  {!isFiltered && (
                    <div className="done">
                      <button
                        className="btn ghost sm"
                        type="button"
                        onClick={() => setRefreshNonce((n) => n + 1)}
                      >
                        Thử lại
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {!isFiltered && draws?.[0] && (
              <section
                className="latest"
                data-game={game}
                key={`${game}_${draws[0].draw_id}`}
                aria-label="Kỳ mới nhất"
              >
                <span className="latest__head">
                  <GameLogo game={game} variant="full" height={34} />
                  <b className="num">
                    Kỳ mới nhất {fmtId(game, draws[0].draw_id)}
                  </b>
                  <SpeakButton
                    text={() =>
                      spokenResult(game, draws[0].draw_id, draws[0].numbers)
                    }
                    label="Đọc to kết quả"
                  />
                  <button
                    type="button"
                    className="btn ghost sm do-ky-nay"
                    onClick={() => handleDoKyNay(game, draws[0].draw_id)}
                  >
                    <Icon name="check" />
                    Dò kỳ này
                  </button>
                  <span className="meta num">
                    {fmtVN(Date.parse(draws[0].draw_at))}
                  </span>
                </span>
                {draws[0].status === 'conflict' ? (
                  <span className="live-pill" role="status">
                    <span className="live-dot" aria-hidden="true" />
                    {PENDING}
                  </span>
                ) : (
                  <>
                    <ResultBalls game={game} r={draws[0].numbers} />
                    <DrawPrizes game={game} prizes={draws[0].prizes} />
                  </>
                )}
                {jp != null && (
                  <span className="meta">
                    Jackpot kỳ tới khoảng <b className="num">{fmtTy(jp)}</b>
                  </span>
                )}
              </section>
            )}
            <ol
              className="draws"
              data-game={game}
              aria-label={
                isFiltered
                  ? `Kết quả tìm kiếm ${GAMES[game].name}`
                  : `Các kỳ ${GAMES[game].name} trước`
              }
            >
              {!isFiltered &&
                missing.map((m) => {
                  const isLiveNow =
                    now >= m.drawAt && now - m.drawAt <= 60 * 60_000;
                  return (
                    <li
                      key={m.key}
                      className="draws__pending is-checking-shimmer"
                    >
                      <span className="draws__id">
                        <strong className="num">
                          {fmtId(game, m.expectedId)}
                        </strong>
                        <span className="meta num">{fmtVN(m.drawAt)}</span>
                      </span>
                      <span className="live-pill" role="status">
                        <span className="live-dot" aria-hidden="true" />
                        {isLiveNow
                          ? 'Đang mở thưởng · tự động cập nhật'
                          : 'Đang chờ cập nhật kết quả'}
                      </span>
                    </li>
                  );
                })}
              {draws === null ? (
                <li
                  className="draws__skeleton is-checking-shimmer"
                  role="status"
                >
                  <span className="live-dot" aria-hidden="true" />
                  <span>Đang tải kết quả mở thưởng…</span>
                </li>
              ) : draws.length === 0 ? (
                // A search miss is already announced once by the alert above.
                !searchErr && (
                  <li className="meta">Chưa có kết quả {GAMES[game].name}.</li>
                )
              ) : (
                (isFiltered ? draws : draws.slice(1)).map((d) => (
                  <li key={d.draw_id}>
                    <span className="draws__id">
                      <strong className="num">{fmtId(game, d.draw_id)}</strong>
                      <span className="meta num">
                        {fmtVN(Date.parse(d.draw_at))}
                      </span>
                      {isFiltered && draws.length === 1 && (
                        <SpeakButton
                          text={() => spokenResult(game, d.draw_id, d.numbers)}
                          label="Đọc to kết quả"
                        />
                      )}
                      <button
                        type="button"
                        className="btn ghost sm do-ky-nay"
                        onClick={() => handleDoKyNay(game, d.draw_id)}
                      >
                        <Icon name="check" />
                        Dò kỳ này
                      </button>
                    </span>
                    {d.status === 'conflict' ? (
                      <span className="live-pill" role="status">
                        <span className="live-dot" aria-hidden="true" />
                        {PENDING}
                      </span>
                    ) : (
                      <ResultBalls
                        game={game}
                        r={d.numbers}
                        mini={!isFiltered || draws.length > 1}
                      />
                    )}
                    {d.status !== 'conflict' && (
                      <DrawPrizes game={game} prizes={d.prizes} />
                    )}
                  </li>
                ))
              )}
            </ol>
            {!isFiltered && draws && draws.length > 0 && !end && (
              <button
                className="btn ghost more-btn"
                type="button"
                disabled={busy}
                onClick={handleLoadMore}
              >
                {busy ? 'Đang tải…' : `Xem thêm ${PAGE} kỳ trước`}
              </button>
            )}
          </div>
        </section>

        <div
          className={`kq-check-wrap kq-panel kq-panel--check${activeTab === 'check' ? ' is-active' : ''}`}
        >
          <Check
            ctx={ctx}
            reload={reload}
            favorites={ctx?.favorites}
            prefilledDraw={prefilledDraw}
          />
        </div>

        <div
          className={`kq-panel kq-panel--guide${activeTab === 'guide' ? ' is-active' : ''}`}
        >
          <PrizeGuide
            game={game}
            jackpot={jp}
            standalone={isNarrow || activeTab === 'guide'}
            open={!isNarrow && activeTab === 'guide' ? true : undefined}
          />
        </div>
      </div>
    </div>
  );
}
