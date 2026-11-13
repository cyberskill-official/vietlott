'use client';
// "Dò vé": any ticket (paper, bought for someone, not in the plan) against one of the last 30 draws of its game.
// For everyone, guests too; nothing is saved. Prize rules: lib/prizes.ts (same as the crawler's settlement).
// "Dò với mọi kỳ" (bộ số ruột): the same numbers on every draw ever stored (Bingo18: the newest 5.000), against 20
// random picks on the same draws (historyCheck in lib/backtest.ts).
import { useEffect, useRef, useState } from 'react';
import {
  type FavoritePick,
  fetchHistoricalDraws,
  fmtId,
  fmtMoney,
  fmtVN,
  isMatrixGame,
  PICK_HINT,
  paidPrize,
  parsePick,
  parsePicks,
  parseSmsDrawId,
  parseSmsGame,
  parseSmsStake,
  pickText,
  pickToInputText,
  resolveDrawResult,
  resolveTargetDraw,
  supabase,
} from '@/lib/app';
import { historyCheck } from '@/lib/backtest';
import { scanTicketImage } from '@/lib/ocr';
import type { GameCode, Pick } from '@/lib/picks';
import { afterTax, type Prize } from '@/lib/prizes';
import { addDays, dataGameOf, GAME_ORDER, GAMES, vnDate } from '@/lib/schedule';
import { Balls, hitsOf, NumberGrid, ResultBalls } from '../balls';
import { Fireworks, shareWinCard } from '../fireworks';
import { Icon } from '../icons';

type Draw = {
  draw_id: number;
  draw_date?: string;
  draw_at: string;
  numbers: (number | string)[];
  prizes?: { tier: string; winners?: number; value?: number }[] | null;
};

export function Check({ favorites = [] }: { favorites?: FavoritePick[] }) {
  const [game, setGame] = useState<GameCode>('power655');
  const [draws, setDraws] = useState<Draw[]>([]);
  const [id, setId] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [res, setRes] = useState<{
    picks: { pick: Pick; prize: Prize }[];
    d: Draw;
  } | null>(null);
  const [hist, setHist] = useState<
    (ReturnType<typeof historyCheck> & { first: string; last: string }) | null
  >(null);
  const [busy, setBusy] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrMsg, setOcrMsg] = useState('');
  const [fwKey, setFwKey] = useState(0);
  const [shareMsg, setShareMsg] = useState('');

  const [dateFilter, setDateFilter] = useState('');
  const [drawIdInput, setDrawIdInput] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [customDrawId, setCustomDrawId] = useState<number | null>(null);
  const [fetchingDraw, setFetchingDraw] = useState(false);

  const today = vnDate(Date.now());
  const minDate = addDays(today, -60);

  async function fetchDraw(targetGame: GameCode, targetId: number) {
    const { data, error } = await supabase
      .from('vietlott_draws')
      .select('draw_id,draw_date,draw_at,numbers,prizes,status')
      .eq('game', dataGameOf(targetGame))
      .eq('draw_id', targetId)
      .maybeSingle();
    if (error) return { ok: false as const, err: error.message };
    return resolveDrawResult(GAMES[targetGame].name, targetId, data);
  }

  async function checkAll() {
    if (busy) return;
    const gTarget = parseSmsGame(text) ?? game;
    if (gTarget !== game) setGame(gTarget);
    const picks = parsePicks(gTarget, text),
      pick = picks?.[0] ?? null;
    if (!pick) return setErr(`Số chưa đúng: cần ${PICK_HINT[gTarget]}.`);
    setErr('');
    setRes(null);
    setHist(null);
    setShareMsg('');
    setBusy(true);
    try {
      const g = dataGameOf(gTarget);
      const all = await fetchHistoricalDraws(g, supabase);
      setHist({
        ...historyCheck(gTarget, pick, all),
        first: all[all.length - 1]?.draw_date ?? '',
        last: all[0]?.draw_date ?? '',
      });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function loadRecentDraws(targetGame: GameCode = game) {
    setDateFilter('');
    setDrawIdInput('');
    setCustomDrawId(null);
    setErr('');
    setRes(null);
    setShareMsg('');
    const { data, error } = await supabase
      .from('vietlott_draws')
      .select('draw_id,draw_date,draw_at,numbers,prizes')
      .eq('game', dataGameOf(targetGame))
      .neq('status', 'conflict')
      .order('draw_id', { ascending: false })
      .limit(30);
    if (error) {
      setErr(error.message);
      return;
    }
    const rows = data ?? [];
    setDraws(rows);
    const smsDid = parseSmsDrawId(text);
    setId(
      (smsDid != null && rows.some((x) => x.draw_id === smsDid)
        ? smsDid
        : rows[0]?.draw_id) ?? null,
    );
  }

  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => {
    let live = true;
    setDateFilter('');
    setDrawIdInput('');
    setCustomDrawId(null);
    setRes(null);
    setErr('');
    setHist(null);
    setShareMsg('');
    supabase
      .from('vietlott_draws')
      .select('draw_id,draw_date,draw_at,numbers,prizes')
      .eq('game', dataGameOf(game))
      .neq('status', 'conflict')
      .order('draw_id', { ascending: false })
      .limit(30)
      .then(({ data, error }) => {
        if (!live) return;
        if (error) {
          setErr(error.message);
          return;
        }
        const rows = data ?? [];
        setDraws(rows);
        const smsDid = parseSmsDrawId(textRef.current);
        setId(
          (smsDid != null && rows.some((x) => x.draw_id === smsDid)
            ? smsDid
            : rows[0]?.draw_id) ?? null,
        );
      });
    return () => {
      live = false;
    };
  }, [game]);

  async function handleDateChange(val: string) {
    setDateFilter(val);
    setCustomDrawId(null);
    setRes(null);
    setShareMsg('');
    if (!val) {
      loadRecentDraws(game);
      return;
    }
    if (val < minDate) {
      setErr('Chỉ hỗ trợ tra cứu trong vòng 60 ngày gần nhất.');
      return;
    }
    if (val > today) {
      setErr('Ngày chọn không được ở tương lai.');
      return;
    }
    setErr('');
    setLookupBusy(true);
    try {
      const { data, error } = await supabase
        .from('vietlott_draws')
        .select('draw_id,draw_date,draw_at,numbers,prizes')
        .eq('game', dataGameOf(game))
        .eq('draw_date', val)
        .neq('status', 'conflict')
        .order('draw_id', { ascending: false })
        .limit(160);
      if (error) throw new Error(error.message);
      const rows = data ?? [];
      setDraws(rows);
      if (!rows.length) {
        setId(null);
        const d = val.split('-').reverse().join('/');
        setErr(`Không tìm thấy kỳ quay ${GAMES[game].name} nào vào ngày ${d}.`);
      } else {
        const smsDid = parseSmsDrawId(text);
        setId(
          (smsDid != null && rows.some((x) => x.draw_id === smsDid)
            ? smsDid
            : rows[0]?.draw_id) ?? null,
        );
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLookupBusy(false);
    }
  }

  async function lookupDrawId() {
    const raw = drawIdInput.trim();
    if (!raw) return;
    const targetId = parseInt(raw, 10);
    if (Number.isNaN(targetId) || targetId <= 0) {
      setErr('Mã kỳ quay không hợp lệ.');
      return;
    }
    setLookupBusy(true);
    try {
      const queryRes = await fetchDraw(game, targetId);
      if (!queryRes.ok) {
        setErr(queryRes.err);
        return;
      }
      const d = queryRes.draw;
      setErr('');
      setRes(null);
      setShareMsg('');
      setCustomDrawId(d.draw_id);
      setId(d.draw_id);
      setDraws((prev) =>
        prev.some((x) => x.draw_id === d.draw_id) ? prev : [d, ...prev],
      );
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLookupBusy(false);
    }
  }

  function updateText(next: string) {
    setText(next);
    setRes(null);
    setHist(null);
    setShareMsg('');
    const gSms = parseSmsGame(next);
    if (gSms && gSms !== game) {
      setDraws([]);
      setId(null);
      setGame(gSms);
      return;
    }
    const smsDid = parseSmsDrawId(next);
    if (smsDid != null && draws.some((x) => x.draw_id === smsDid))
      setId(smsDid);
  }

  async function check(overrideText?: string, overrideGame?: GameCode) {
    if (fetchingDraw) return;
    const checkText = overrideText ?? text;
    const gTarget = overrideGame ?? parseSmsGame(checkText) ?? game;
    if (gTarget !== game) setGame(gTarget);

    const picks = parsePicks(gTarget, checkText);
    if (!picks) {
      setRes(null);
      setErr(
        `Số chưa đúng: cần ${PICK_HINT[gTarget]} (nhiều dãy cách nhau bằng dấu ; hoặc dán từ SMS).`,
      );
      return;
    }

    const smsDid = parseSmsDrawId(checkText);
    const cachedForGame = gTarget === game ? draws : [];
    const resolution = resolveTargetDraw(smsDid, id, cachedForGame);

    let d: Draw;
    if (resolution.source === 'cache') {
      d = resolution.draw;
    } else if (resolution.source === 'fetch') {
      setFetchingDraw(true);
      setErr('');
      try {
        const queryRes = await fetchDraw(gTarget, resolution.drawId);
        if (!queryRes.ok) {
          setRes(null);
          setErr(queryRes.err);
          return;
        }
        d = queryRes.draw;
        setCustomDrawId(d.draw_id);
        setDraws((prev) =>
          prev.some((x) => x.draw_id === d.draw_id) ? prev : [d, ...prev],
        );
      } catch (e) {
        setRes(null);
        setErr((e as Error).message);
        return;
      } finally {
        setFetchingDraw(false);
      }
    } else {
      setRes(null);
      setErr(resolution.err);
      return;
    }

    if (id !== d.draw_id) setId(d.draw_id);
    setErr('');
    setShareMsg('');
    setFwKey((k) => k + 1);
    const stake = parseSmsStake(checkText) ?? GAMES[gTarget].stake;
    setRes({
      d,
      picks: picks.map((pick) => ({
        pick,
        prize: paidPrize(gTarget, pick, d, stake),
      })),
    });
  }
  const g = dataGameOf(game),
    drawDay =
      res?.d.draw_date ??
      (res?.d.draw_at ? vnDate(Date.parse(res.d.draw_at)) : undefined),
    wonPicks = res?.picks.filter((p) => p.prize.amount !== 0) ?? [],
    won = wonPicks.length > 0;
  const totalRule = wonPicks.reduce((a, p) => a + (p.prize.amount ?? 0), 0);
  const got = wonPicks.reduce(
    (a, p) =>
      a +
      (p.prize.amount != null && p.prize.amount > 0
        ? afterTax(p.prize.amount, true, drawDay)
        : 0),
    0,
  );
  const hasJackpotSplit = wonPicks.some((p) => p.prize.amount == null);
  const bestWon = wonPicks.reduce<(typeof wonPicks)[number] | null>(
    (b, p) =>
      !b || (p.prize.amount ?? Infinity) > (b.prize.amount ?? Infinity) ? p : b,
    null,
  );
  const isFiltered = Boolean(dateFilter) || customDrawId != null;
  const gameFavorites = favorites.filter((f) => f.game === game);

  async function handleScanFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setOcrBusy(true);
    setOcrMsg('');
    setErr('');
    try {
      const scan = await scanTicketImage(file, { fallbackGame: game });
      if (scan.picks.length === 0) {
        setErr(
          'Chưa nhận diện rõ bộ số trên ảnh. Hãy chụp thẳng, đủ sáng hoặc nhập/dán số bên dưới.',
        );
        return;
      }
      const nextGame = scan.game ?? game;
      const nextText = scan.inputText;
      if (nextGame !== game) setGame(nextGame);
      setText(nextText);
      setRes(null);
      setHist(null);
      setShareMsg('');
      const metaParts = [
        GAMES[nextGame].name,
        `${scan.picks.length} dãy số`,
        scan.drawId != null ? `kỳ #${scan.drawId}` : null,
      ].filter(Boolean);
      setOcrMsg(
        `Đã đọc ${metaParts.join(' · ')} từ ảnh — vui lòng kiểm tra lại số trước khi dò.`,
      );
      if (scan.drawId != null || nextGame === game) {
        await check(nextText, nextGame);
      }
    } catch (ex) {
      setErr((ex as Error).message || 'Không đọc được ảnh vé.');
    } finally {
      setOcrBusy(false);
    }
  }

  return (
    <section className="section check-sec" aria-labelledby="check-h">
      <h2 id="check-h">Dò vé nhanh</h2>
      <p className="meta">
        Dán tin nhắn SMS Vietlott, chọn trên bảng số, quét ảnh vé hoặc nhập bộ
        số (nhiều dãy A–F cách nhau bằng dấu ;) để dò ngay. Không lưu lại gì.
      </p>
      <div className="check__assist">
        <div className="check__tools">
          {isMatrixGame(game) && (
            <button
              type="button"
              className="btn ghost sm"
              aria-expanded={showGrid}
              onClick={() => setShowGrid((v) => !v)}
            >
              <Icon name="grid" />
              <span>{showGrid ? 'Ẩn bảng chọn số' : 'Chọn trên bảng số'}</span>
            </button>
          )}
          <label className="btn ghost sm">
            <Icon name="camera" />
            <span>{ocrBusy ? 'Đang đọc ảnh…' : 'Quét ảnh vé'}</span>
            <input
              type="file"
              accept="image/*"
              className="visually-hidden"
              disabled={ocrBusy}
              onChange={handleScanFile}
              aria-label="Quét ảnh vé hoặc ảnh chụp màn hình"
            />
          </label>
        </div>
        {ocrMsg && (
          <p
            className="meta ok check__ocr-msg"
            role="status"
            aria-live="polite"
          >
            <Icon name="check" />
            <span>{ocrMsg}</span>
          </p>
        )}
        {gameFavorites.length > 0 && (
          <fieldset className="fav-picks" aria-label="Số ruột đã lưu">
            <span className="meta">Số ruột đã lưu:</span>
            <div className="chips plain">
              {gameFavorites.map((f) => {
                const inputVal = pickToInputText(f.pick);
                const isSel = text.trim() === inputVal.trim();
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={isSel}
                    onClick={() => {
                      if (parsePick(game, inputVal)) {
                        updateText(inputVal);
                      }
                    }}
                  >
                    {f.label ? <strong>{f.label}: </strong> : null}
                    <span>{pickText(f.pick)}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        {showGrid && isMatrixGame(game) && (
          <NumberGrid
            game={game}
            value={text}
            onChange={updateText}
            showInput={false}
          />
        )}
      </div>
      <div className="check">
        <form
          className="check__form"
          onSubmit={(e) => {
            e.preventDefault();
            check();
          }}
        >
          <label className="field">
            <span>Trò chơi</span>
            <select
              className="input"
              value={game}
              onChange={(e) => {
                setGame(e.target.value as GameCode);
                setText('');
              }}
            >
              {[...GAME_ORDER].reverse().map((x) => (
                <option key={x} value={x}>
                  {GAMES[x].name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Kỳ quay</span>
            <select
              className="input"
              value={id ?? ''}
              onChange={(e) => {
                setId(Number(e.target.value));
                setRes(null);
                setShareMsg('');
              }}
            >
              {draws.map((d, i) => (
                <option key={d.draw_id} value={d.draw_id}>
                  {fmtId(g, d.draw_id)},{' '}
                  {fmtVN(Date.parse(d.draw_at)).slice(0, 16)}
                  {i === 0 && !isFiltered ? ' (mới nhất)' : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="field check__nums">
            <span>Số trên vé</span>
            <input
              className="input num"
              inputMode="numeric"
              value={text}
              placeholder={PICK_HINT[game]}
              onPaste={async (e) => {
                const clip = e.clipboardData?.getData('text');
                if (clip) {
                  e.preventDefault();
                  const cleaned = clip.trim().replace(/\s*[\r\n]+\s*/g, ' ; ');
                  const gSms = parseSmsGame(cleaned);
                  const targetGame = gSms ?? game;
                  if (gSms && gSms !== game) setGame(gSms);
                  updateText(cleaned);
                  const smsDid = parseSmsDrawId(cleaned);
                  if (smsDid != null && parsePicks(targetGame, cleaned)) {
                    await check(cleaned, targetGame);
                  }
                }
              }}
              onChange={(e) => updateText(e.target.value)}
            />
          </label>
          <div className="check__btns">
            <button
              className="btn"
              type="submit"
              disabled={
                fetchingDraw ||
                (!draws.length && parseSmsDrawId(text) == null) ||
                !text.trim()
              }
              aria-busy={fetchingDraw}
            >
              {fetchingDraw ? 'Đang tải kỳ quay…' : 'Dò'}
            </button>
            {/* biome-ignore format: preserve backtest button signature for a11y test */}
            <button className="btn ghost" type="button" disabled={!text.trim()} aria-disabled={busy} onClick={checkAll}>{busy ? 'Đang dò…' : 'Dò với mọi kỳ'}</button>
          </div>
        </form>
        {err && (
          <p className="notice is-error" role="alert">
            <Icon name="alert" />
            <span>{err}</span>
          </p>
        )}
        {hist && <History h={hist} game={game} />}
        {res && (
          <div className={`check__res${won ? ' is-win' : ''}`} data-game={game}>
            {won && <Fireworks replayKey={fwKey} />}
            {res.picks.length === 1 ? (
              <div className="check__row">
                <span className="meta">Vé của bạn</span>
                <Balls
                  pick={res.picks[0].pick}
                  mini
                  hit={hitsOf(g, res.d.numbers)}
                />
              </div>
            ) : (
              res.picks.map((p, i) => (
                <div
                  key={`${'ABCDEF'[i] ?? i + 1}-${pickText(p.pick)}`}
                  className="check__row"
                >
                  <span className="meta">Dãy {'ABCDEF'[i] ?? i + 1}</span>
                  <Balls pick={p.pick} mini hit={hitsOf(g, res.d.numbers)} />
                  {p.prize.amount !== 0 && (
                    <span className="tag win">
                      {p.prize.label.replace(/^Trúng /, '')}
                      {p.prize.amount ? ` · ${fmtMoney(p.prize.amount)}` : ''}
                    </span>
                  )}
                </div>
              ))
            )}
            <div className="check__row">
              <span className="meta">Kỳ {fmtId(g, res.d.draw_id)} ra</span>
              <ResultBalls game={g} r={res.d.numbers} mini />
            </div>
            {/* biome-ignore format: preserve button signature for celebration replay test */}
            <div className="check__foot" role="status" aria-live="polite">
              <p className={`check__verdict ${won ? 'is-win' : ''}`}>
                {won && <span aria-hidden="true">🎉 </span>}
                {res.picks.length === 1
                  ? res.picks[0].prize.amount === 0
                    ? 'Không trúng.'
                    : res.picks[0].prize.amount == null
                      ? `${res.picks[0].prize.label}! Tiền thưởng chia đều cho những người cùng trúng; xem số tiền ở bảng giải của kỳ này.`
                      : `Trúng ${res.picks[0].prize.label.replace(/^Trúng /, '')}: ${fmtMoney(res.picks[0].prize.amount)}${got < res.picks[0].prize.amount ? ` (sau thuế còn khoảng ${fmtMoney(got)})` : ''}.`
                  : !won
                    ? `Cả ${res.picks.length} dãy đều không trúng.`
                    : hasJackpotSplit
                      ? `Trúng ${wonPicks.length}/${res.picks.length} dãy (${wonPicks.map((p) => p.prize.label.replace(/^Trúng /, '')).join(', ')})! Tiền thưởng chia đều cho những người cùng trúng.`
                      : `Trúng ${wonPicks.length}/${res.picks.length} dãy (${wonPicks.map((p) => p.prize.label.replace(/^Trúng /, '')).join(', ')}): tổng ${fmtMoney(totalRule)}${got < totalRule ? ` (sau thuế còn khoảng ${fmtMoney(got)})` : ''}.`}
              </p>
              {won && (
                <button className="linkish tk__replay" type="button" onClick={() => setFwKey((k) => k + 1)}>
                  <Icon name="sparkles" />Bắn lại pháo hoa
                </button>
              )}
              {won && bestWon && (
                <button
                  className="linkish tk__share"
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    setShareMsg('');
                    const msg = await shareWinCard({
                      id: `${game}-${res.d.draw_id}`,
                      game,
                      drawId: res.d.draw_id,
                      at: Date.parse(res.d.draw_at),
                      pick: bestWon.pick,
                      label:
                        wonPicks.length > 1
                          ? `${wonPicks.length} dãy trúng (${bestWon.prize.label.replace(/^Trúng /, '')})`
                          : bestWon.prize.label,
                      got,
                    });
                    if (msg) setShareMsg(msg);
                  }}
                >
                  <Icon name="upload" />
                  Khoe vé trúng
                </button>
              )}
            </div>
            {shareMsg && (
              <p className="meta tk__note" role="status">
                {shareMsg}
              </p>
            )}
          </div>
        )}
      </div>
      <div className="check__lookup">
        <label className="field">
          <span>Dò kỳ cũ theo ngày (60 ngày)</span>
          <input
            className="input sm"
            type="date"
            min={minDate}
            max={today}
            value={dateFilter}
            onChange={(e) => handleDateChange(e.target.value)}
          />
        </label>
        <form
          className="field"
          onSubmit={(e) => {
            e.preventDefault();
            lookupDrawId();
          }}
        >
          <span>Hoặc nhập mã kỳ</span>
          <div className="check__id-group">
            <input
              className="input sm num"
              type="number"
              inputMode="numeric"
              placeholder="VD: 195219"
              value={drawIdInput}
              onChange={(e) => setDrawIdInput(e.target.value)}
            />
            <button
              className="btn ghost sm"
              type="submit"
              disabled={lookupBusy || !drawIdInput.trim()}
            >
              {lookupBusy ? 'Đang tìm…' : 'Tìm kỳ'}
            </button>
          </div>
        </form>
        {isFiltered && (
          <button
            className="btn ghost sm check__reset"
            type="button"
            onClick={() => loadRecentDraws(game)}
          >
            30 kỳ gần nhất
          </button>
        )}
      </div>
    </section>
  );
}

/** The result of "Dò với mọi kỳ": what the numbers would have won on every draw, set against random numbers. */
function History({
  h,
  game,
}: {
  h: ReturnType<typeof historyCheck> & { first: string; last: string };
  game: GameCode;
}) {
  const d = (x: string) => x.split('-').reverse().join('/'),
    per = (v: number) => fmtMoney(Math.round((v / h.spent) * 1000) * 10);
  const where =
    h.got > h.others.max
      ? 'cao hơn cả 20 bộ số ngẫu nhiên. Đó là may mắn trong quá khứ: kỳ sau mọi bộ số vẫn có cơ hội như nhau.'
      : h.got < h.others.min
        ? 'thấp hơn cả 20 bộ số ngẫu nhiên, nhưng kỳ sau nó vẫn có cơ hội như mọi bộ số khác.'
        : 'nằm trong khoảng của các bộ số ngẫu nhiên: bộ số ruột không trúng nhiều hơn số bất kỳ.';
  const won = Object.entries(h.won).sort((a, b) => a[1] - b[1]);
  // biome-ignore format: preserve History container signature for a11y test
  return (
    <div className="check__res check__hist" data-game={game} role="status" aria-live="polite">
      <p>
        Nếu mua bộ số này ở cả{' '}
        <b className="num">{h.n.toLocaleString('vi-VN')}</b> kỳ{' '}
        {GAMES[game].name} (từ {d(h.first)} đến {d(h.last)}): chi{' '}
        <b className="num">{fmtMoney(h.spent)}</b>, nhận{' '}
        <b className="num">{fmtMoney(h.got)}</b> ({per(h.got)} mỗi 10.000 đ).
      </p>
      <p className="meta">
        {won.length
          ? `Trúng: ${won.map(([l, n]) => `${l.replace(/^Trúng /, '')} ${n} lần`).join(', ')}.`
          : 'Chưa trúng lần nào.'}
        {h.best
          ? ` Lớn nhất: ${h.best.label.replace(/^Trúng /, '')} ${fmtMoney(h.best.amount)}, ngày ${d(h.best.draw.draw_date)}.`
          : ''}
      </p>
      <p className="meta">
        20 bộ số ngẫu nhiên trên cùng các kỳ nhận từ {fmtMoney(h.others.min)}{' '}
        đến {fmtMoney(h.others.max)} (trung bình {per(h.others.mean)} mỗi 10.000
        đ). Bộ số của bạn {where}
      </p>
    </div>
  );
}
