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
import { mainJackpot } from '@/lib/planner';
import { GAME_START_DATES, GAMES, vnDate } from '@/lib/schedule';
import { ResultBalls } from '../balls';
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

const PENDING = 'đang kiểm tra';
const PAGE = 30;
// The first screen shows a short list; "Xem thêm" loads PAGE more.
const FIRST = 10;

export default function Results() {
  const { ctx, err, reload } = useCtx();
  const now = useNow();
  const [game, setGame] = useState<DataGame>('power655');
  const [draws, setDraws] = useState<Draw[] | null>(null);
  const [overview, setOverview] = useState<Partial<Record<DataGame, Draw>>>({});
  const [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [searchErr, setSearchErr] = useState<string | null>(null);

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

  // Load 1 newest draw per game for the 6-game overview grid
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshNonce explicitly triggers re-fetch after sync
  useEffect(() => {
    let live = true;
    Promise.all(
      DATA_GAMES.map((g) =>
        supabase
          .from('vietlott_draws')
          .select('draw_id,draw_date,draw_at,draw_time,numbers,status')
          .eq('game', g)
          .order('draw_id', { ascending: false })
          .limit(1)
          .then(({ data }) => [g, data?.[0]] as const),
      ),
    ).then((entries) => {
      if (!live) return;
      const next: Partial<Record<DataGame, Draw>> = {};
      for (const [g, row] of entries) {
        if (row) next[g] = row;
      }
      setOverview(next);
    });
    return () => {
      live = false;
    };
  }, [ctx?.lastSync, refreshNonce]);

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
          if (rows[0]) {
            setOverview((prev) => ({ ...prev, [game]: rows[0] }));
          }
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
    if (!hasCtx) return;
    if (location.hash === '#check-h' || location.hash === '#draws-h') {
      const targetId = location.hash.slice(1);
      requestAnimationFrame(() =>
        document.getElementById(targetId)?.scrollIntoView({ block: 'start' }),
      );
    }
  }, [hasCtx, hasDraws]);

  if (err) {
    return (
      <div data-game={game}>
        <h1>Kết quả xổ số</h1>
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>Không tải được dữ liệu: {err}</span>
        </p>
      </div>
    );
  }

  const missing =
    ctx && game !== 'bingo18' ? missingDraws(game, ctx.last[game], now) : [];
  const curJk = ctx ? jackpotsAt(ctx)(now) : null;

  return (
    <div data-game={game}>
      <div className="start-head">
        <h1>Kết quả xổ số</h1>
        <a className="btn ghost sm" href="#check-h">
          <Icon name="check" />
          Dò vé
        </a>
      </div>

      <section className="section overview-sec" aria-labelledby="overview-h">
        <div className="start-head">
          <h2 id="overview-h">Tổng hợp kỳ mới nhất</h2>
          {ctx?.lastSync && (
            <span className="meta">
              Cập nhật: {fmtVN(Date.parse(ctx.lastSync))}
            </span>
          )}
        </div>
        <div className="overview-grid scroll">
          {DATA_GAMES.map((g) => {
            const d = overview[g];
            const jp =
              g === 'power655' || g === 'mega645' || g === 'lotto535'
                ? mainJackpot(g, curJk)
                : null;
            return (
              <article
                key={g}
                className={`overview-card${game === g ? ' is-sel' : ''}`}
                data-game={g}
              >
                <div className="overview-card__head">
                  <span className="game" data-game={g}>
                    {GAMES[g].name}
                    {g === 'max3d' ? ', 3D+' : ''}
                  </span>
                  {jp != null && <span className="tag wait">{fmtTy(jp)}</span>}
                </div>
                {!d ? (
                  <p className="meta">Chưa có kỳ quay</p>
                ) : (
                  <>
                    <p className="meta num overview-card__meta">
                      Kỳ {fmtId(g, d.draw_id)} ·{' '}
                      {fmtVN(Date.parse(d.draw_at)).slice(0, 16)}
                    </p>
                    {d.status === 'conflict' ? (
                      <span className="tag wait">{PENDING}</span>
                    ) : g === 'max3d' || g === 'max3dpro' ? (
                      <div className="overview-card__3d">
                        <span className="meta">Giải ĐB:</span>
                        <span className="num overview-card__stubs">
                          {(d.numbers ?? []).slice(0, 2).join(' · ')}
                        </span>
                      </div>
                    ) : (
                      <ResultBalls game={g} r={d.numbers} mini />
                    )}
                  </>
                )}
                <button
                  className="linkish overview-card__more"
                  type="button"
                  onClick={() => {
                    handleSelectGame(g);
                    document
                      .getElementById('draws-h')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  Xem lịch sử {GAMES[g].name} →
                </button>
              </article>
            );
          })}
        </div>
      </section>

      <section className="section" aria-labelledby="draws-h">
        <div className="start-head">
          <h2 id="draws-h">Kết quả các kỳ quay</h2>
          <button
            className="btn ghost sm sync-btn"
            type="button"
            disabled={syncing}
            onClick={handleSyncNow}
          >
            <Icon name="clock" />
            {syncing ? 'Đang kiểm tra…' : 'Kiểm tra kết quả mới'}
          </button>
        </div>
        <p className="meta">
          Tự động cập nhật ngay sau giờ quay và đối chiếu từ ít nhất 2 nguồn độc
          lập
          {ctx?.lastSync
            ? `, lần gần nhất: ${fmtVN(Date.parse(ctx.lastSync))}`
            : ''}
          .
        </p>
        <fieldset
          className="chips"
          aria-label="Trò chơi"
          style={{ marginTop: 'var(--space-sm)' }}
        >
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

        <search className="draws__search" aria-label="Tra cứu kỳ quay">
          <label className="field">
            <span>Tìm theo mã kỳ</span>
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
            <span>Tìm theo ngày</span>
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
            aria-label="Xóa bộ lọc"
          >
            Xóa bộ lọc
          </button>
        </search>

        {searchErr && (
          <p className="notice is-error" role="alert">
            <Icon name="alert" />
            <span>{searchErr}</span>
          </p>
        )}

        {!isFiltered && draws?.[0] && (
          <section
            className="next latest"
            key={`${game}_${draws[0].draw_id}`}
            aria-label="Kỳ mới nhất"
          >
            <div className="next__info">
              <span className="next__t latest__head">
                Mới nhất: kỳ {fmtId(game, draws[0].draw_id)}, quay{' '}
                {fmtVN(Date.parse(draws[0].draw_at))}{' '}
                <SpeakButton
                  text={() =>
                    spokenResult(game, draws[0].draw_id, draws[0].numbers)
                  }
                  label="Đọc to kết quả"
                />
              </span>
              {draws[0].status === 'conflict' ? (
                <span className="tag wait">{PENDING}</span>
              ) : (
                <>
                  <ResultBalls game={game} r={draws[0].numbers} />
                  <DrawPrizes game={game} prizes={draws[0].prizes} />
                </>
              )}
            </div>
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
            missing.map((m) => (
              <li key={m.key} className="dim">
                <span className="draws__id">
                  <strong className="num">{fmtId(game, m.expectedId)}</strong>
                  <span className="meta num">{fmtVN(m.drawAt)}</span>
                </span>
                <span className="tag open">chưa có kết quả</span>
              </li>
            ))}
          {draws === null ? (
            <li className="meta">Đang tải…</li>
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
                </span>
                {d.status === 'conflict' ? (
                  <span className="tag wait">{PENDING}</span>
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

      <Check favorites={ctx?.favorites} />

      <PrizeGuide game={game} />
    </div>
  );
}
