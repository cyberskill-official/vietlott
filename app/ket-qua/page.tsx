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
  const { ctx, err, reload, isSyncing, isWatchingDraw } = useCtx();
  const now = useNow();
  const [viewMode, setViewMode] = useState<'draws' | 'check'>('draws');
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

  function handleDoKyNay(g: GameCode, drawId: number) {
    setViewMode('check');
    setPrefilledDraw({ game: g, drawId, nonce: Date.now() });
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

  async function handleLoadMore() {
    if (!draws || draws.length === 0 || busy) return;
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
          const { data, error } = await supabase
            .from('vietlott_draws')
            .select(
              'draw_id,draw_date,draw_at,draw_time,numbers,status,prizes,jackpot',
            )
            .eq('game', game)
            .eq('draw_id', targetId);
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
          const { data, error } = await supabase
            .from('vietlott_draws')
            .select(
              'draw_id,draw_date,draw_at,draw_time,numbers,status,prizes,jackpot',
            )
            .eq('game', game)
            .eq('draw_date', debouncedDate)
            .order('draw_time', { ascending: false })
            .limit(200);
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
          const { data, error } = await q;
          if (!live) return;
          if (error) throw new Error(error.message);
          const rows = data ?? [];
          setDraws(rows);
          setEnd(rows.length < FIRST);
        }
      } catch (e) {
        if (!live) return;
        setSearchErr((e as Error).message);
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
  // biome-ignore lint/correctness/useExhaustiveDependencies: hasDraws re-runs the scroll after the list above the form loads
  useEffect(() => {
    const syncFromLocation = () => {
      const searchParams = new URLSearchParams(location.search);
      const isCheckView =
        searchParams.has('shared') || searchParams.get('view') === 'check';
      if (
        location.hash === '#check-h' ||
        location.hash === '#do-ve' ||
        isCheckView
      ) {
        setViewMode('check');
        requestAnimationFrame(() => {
          (
            document.getElementById('check-nums-input') as HTMLElement | null
          )?.focus({ preventScroll: true });
        });
      } else if (location.hash === '#draws-h') {
        setViewMode('draws');
      }
    };
    if (typeof window !== 'undefined') {
      syncFromLocation();
      window.addEventListener('hashchange', syncFromLocation);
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
        if (targetId === 'check-h') {
          (
            document.getElementById('check-nums-input') as HTMLElement | null
          )?.focus({ preventScroll: true });
        }
      });
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('hashchange', syncFromLocation);
      }
    };
  }, [hasCtx, hasDraws]);

  if (err) {
    return (
      <div data-game={game}>
        <h1>Kết quả</h1>
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>Không tải được dữ liệu: {err}</span>
        </p>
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
    <div
      data-game={game}
      className={viewMode === 'check' ? 'kq-page is-check-mode' : 'kq-page'}
    >
      <div className="start-head">
        <h1>Kết quả</h1>
        <a className="btn ghost sm jump-check" href="#check-h">
          <Icon name="check" />
          Dò vé
        </a>
      </div>

      <fieldset
        className="seg kq-mode-switch"
        aria-label="Chuyển nhanh chế độ xem Kết quả"
      >
        <button
          type="button"
          aria-pressed={viewMode === 'draws'}
          onClick={() => {
            setViewMode('draws');
            if (typeof window !== 'undefined' && window.location.hash) {
              window.history.replaceState(
                null,
                '',
                window.location.pathname + window.location.search,
              );
            }
          }}
        >
          Kết quả mở thưởng
        </button>
        <button
          type="button"
          aria-pressed={viewMode === 'check'}
          onClick={() => setViewMode('check')}
        >
          Dò vé nhanh
        </button>
      </fieldset>

      <div
        className={`kq-sections${viewMode === 'check' ? ' is-check-first' : ''}`}
      >
        <section className="section" aria-labelledby="draws-h">
          <div className="start-head">
            <h2 id="draws-h">Các kỳ quay</h2>
            {syncing || isSyncing || (isWatchingDraw && missing.length > 0) ? (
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
              <button
                className="linkish sync-btn"
                type="button"
                disabled={syncing}
                onClick={handleSyncNow}
              >
                {syncing ? 'Đang kiểm tra…' : 'Kiểm tra kết quả mới'}
              </button>
            </search>
          </details>

          {searchErr && (
            <p className="notice is-error" role="alert">
              <Icon name="alert" />
              <span>{searchErr}</span>
            </p>
          )}

          {!isFiltered && draws?.[0] && (
            <section
              className="latest"
              key={`${game}_${draws[0].draw_id}`}
              aria-label="Kỳ mới nhất"
            >
              <span className="latest__head">
                <GameLogo game={game} variant="full" height={34} />
                <b>Kỳ mới nhất {fmtId(game, draws[0].draw_id)}</b>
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
              <li className="draws__skeleton is-checking-shimmer" role="status">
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
                      className="linkish do-ky-nay"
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
        </section>

        <div className="kq-check-wrap">
          <Check
            ctx={ctx}
            reload={reload}
            favorites={ctx?.favorites}
            prefilledDraw={prefilledDraw}
          />
        </div>
      </div>

      <PrizeGuide game={game} jackpot={jp} />
    </div>
  );
}
