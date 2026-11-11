'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DATA_GAMES,
  type DataGame,
  fmtId,
  fmtVN,
  ledger,
  missingDraws,
  spokenResult,
  supabase,
} from '@/lib/app';
import { GAME_START_DATES, GAMES, vnDate } from '@/lib/schedule';
import { ResultBalls } from '../balls';
import { Wins } from '../community';
import { useCtx, useNow } from '../hooks';
import { Icon } from '../icons';
import { SpeakButton } from '../speak';
import { Check } from './check';
import { MyTickets } from './mine';

type Draw = {
  draw_id: number;
  draw_date: string;
  draw_at: string;
  draw_time?: string;
  numbers: any[];
  status: string;
};
/** Sources and verification status are internal (crawler, members' manual entry); a player sees the numbers, or "đang xác minh"
 *  while sources disagree, since the stored numbers of a conflicting draw may be the wrong version. */
const PENDING = 'đang kiểm tra';
const PAGE = 30;

export default function Results() {
  const { ctx, err, reload } = useCtx();
  const now = useNow();
  const [game, setGame] = useState<DataGame>('power655');
  const [draws, setDraws] = useState<Draw[] | null>(null);
  const [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);

  // Search filter states
  const [drawIdInput, setDrawIdInput] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [debouncedDrawId, setDebouncedDrawId] = useState('');
  const [debouncedDate, setDebouncedDate] = useState('');

  const today = vnDate(now);
  const minDate = GAME_START_DATES[game];
  const isFiltered = Boolean(debouncedDrawId || debouncedDate);
  const led = useMemo(() => (ctx?.user ? ledger(ctx, now) : null), [ctx, now]);
  const prevSyncRef = useRef<string | null | undefined>(undefined);

  // 300ms debounce on search inputs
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

  async function handleLoadMore() {
    if (!draws || draws.length === 0 || busy) return;
    const lastDraw = draws[draws.length - 1];
    setBusy(true);
    try {
      const q = supabase
        .from('vietlott_draws')
        .select('draw_id,draw_date,draw_at,draw_time,numbers,status')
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

  useEffect(() => {
    let live = true;
    setBusy(true);
    setSearchErr(null);
    (async () => {
      try {
        if (debouncedDrawId) {
          const targetId = parseInt(debouncedDrawId, 10);
          if (isNaN(targetId) || targetId <= 0) {
            if (!live) return;
            setDraws([]);
            setEnd(true);
            setBusy(false);
            setSearchErr('Mã kỳ quay không hợp lệ.');
            return;
          }
          const { data, error } = await supabase
            .from('vietlott_draws')
            .select('draw_id,draw_date,draw_at,draw_time,numbers,status')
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
            .select('draw_id,draw_date,draw_at,draw_time,numbers,status')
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
            .select('draw_id,draw_date,draw_at,draw_time,numbers,status')
            .eq('game', game)
            .order('draw_id', { ascending: false })
            .limit(PAGE);
          const { data, error } = await q;
          if (!live) return;
          if (error) throw new Error(error.message);
          const rows = data ?? [];
          setDraws(rows);
          setEnd(rows.length < PAGE);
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
  }, [game, debouncedDrawId, debouncedDate]);

  // When a crawler sync finishes while on this page, refresh the latest draws without duplicating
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
          .select('draw_id,draw_date,draw_at,draw_time,numbers,status')
          .eq('game', game)
          .order('draw_id', { ascending: false })
          .limit(PAGE);
        if (!live || error) return;
        setDraws(data ?? []);
      })();
      return () => {
        live = false;
      };
    }
  }, [ctx?.lastSync, game, debouncedDrawId, debouncedDate]);

  // opened from the "Dò vé" shortcut (manifest) or hash link: switch tab and scroll there
  const [tab, setTab] = useState<'mine' | 'draws' | 'check'>('mine');
  useEffect(() => {
    const syncHash = () => {
      if (location.hash === '#check-h') setTab('check');
      else if (location.hash === '#draws-h') setTab('draws');
    };
    syncHash();
    addEventListener('hashchange', syncHash);
    return () => removeEventListener('hashchange', syncHash);
  }, []);
  useEffect(() => {
    if (ctx && location.hash === '#check-h')
      requestAnimationFrame(() =>
        document.getElementById('check-h')?.scrollIntoView({ block: 'start' }),
      );
  }, [!!ctx, tab]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err)
    return (
      <div data-game={game}>
        <h1>Kết quả xổ số</h1>
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>Không tải được dữ liệu: {err}</span>
        </p>
      </div>
    );
  const missing =
    ctx && game !== 'bingo18' ? missingDraws(game, ctx.last[game], now) : [];
  const isMember = Boolean(ctx?.user);
  const showMine = isMember && tab === 'mine';
  const showCheck = !isMember || tab === 'check';
  const showDraws = !isMember || tab === 'draws';

  return (
    <div data-game={game}>
      <h1>Kết quả xổ số</h1>
      {isMember && (
        <div
          className="seg results-tabs"
          role="group"
          aria-label="Chuyên mục kết quả"
        >
          <button
            type="button"
            aria-pressed={tab === 'mine'}
            onClick={() => setTab('mine')}
          >
            Vé của tôi
          </button>
          <button
            type="button"
            aria-pressed={tab === 'draws'}
            onClick={() => setTab('draws')}
          >
            Kết quả kỳ quay
          </button>
          <button
            type="button"
            aria-pressed={tab === 'check'}
            onClick={() => setTab('check')}
          >
            Dò vé
          </button>
        </div>
      )}
      {showMine && ctx && (
        <MyTickets ctx={ctx} reload={reload} now={now} led={led ?? undefined} />
      )}
      {showDraws && ctx && <Wins ctx={ctx} reload={reload} />}
      {showCheck && <Check />}
      {showDraws && (
        <>
          <h2 id="draws-h">Kết quả các kỳ quay</h2>
          <p className="meta">
            Tự động cập nhật mỗi 30 phút sau giờ quay
            {ctx?.lastSync
              ? `, lần gần nhất: ${fmtVN(Date.parse(ctx.lastSync))}`
              : ''}
            .
          </p>
          <div
            className="chips"
            role="group"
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
          </div>

          <div
            className="draws__search"
            role="search"
            aria-label="Tra cứu kỳ quay"
          >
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
          </div>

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
                  <ResultBalls game={game} r={draws[0].numbers} />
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
              <li className="meta">
                {searchErr ?? `Chưa có kết quả ${GAMES[game].name}.`}
              </li>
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
        </>
      )}
    </div>
  );
}
