'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import {
  copyText,
  fmtId,
  fmtMoney,
  fmtVN,
  paidPrize,
  pickToInputText,
  supabase,
} from '@/lib/app';
import {
  buildGroupShareUrl,
  decodeGroupSharePayload,
  splitGroupMoney,
} from '@/lib/group';
import { afterTax, type Prize, TAX_FREE_THRESHOLD } from '@/lib/prizes';
import { dataGameOf, GAMES } from '@/lib/schedule';
import { BackLink } from '../back-link';
import { Balls, hitsOf, ResultBalls } from '../balls';
import { Fireworks, shareGroupTicketCard } from '../fireworks';
import { Icon } from '../icons';
import { type DrawPrizeItem, DrawPrizes } from '../ket-qua/prize-guide';

type DrawRecord = {
  draw_id: number;
  draw_date: string;
  draw_time?: string | null;
  draw_at: string;
  numbers: (number | string)[];
  status: string;
  prizes?: DrawPrizeItem[] | null;
  jackpot?: number | null;
};

function selectMatchingDraw(
  rows: DrawRecord[],
  drawId?: number | null,
  drawTime?: string,
): DrawRecord | null {
  if (rows.length === 0) return null;
  if (drawId != null) {
    const exactId = rows.find((d) => d.draw_id === drawId);
    if (exactId) return exactId;
  }
  if (drawTime) {
    const exactTime = rows.find((d) =>
      (d.draw_time ?? '').startsWith(drawTime),
    );
    if (exactTime) return exactTime;
  }
  return rows[0];
}

function GroupTicketContent() {
  const params = useSearchParams();
  const token = params.get('v');
  const payload = decodeGroupSharePayload(token);
  const pGame = payload?.game;
  const pDate = payload?.drawDate;
  const pTime = payload?.drawTime;
  const pDrawId = payload?.drawId;

  const [draw, setDraw] = useState<DrawRecord | null>(null);
  const [loading, setLoading] = useState(Boolean(payload));
  const [err, setErr] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [shareMsg, setShareMsg] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const loadDraw = useCallback(async () => {
    if (!pGame || !pDate) {
      setDraw(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr('');
    try {
      const dg = dataGameOf(pGame);
      let q = supabase
        .from('vietlott_draws')
        .select(
          'draw_id,draw_date,draw_time,draw_at,numbers,status,prizes,jackpot',
        )
        .eq('game', dg);
      if (pDrawId != null) {
        q = q.eq('draw_id', pDrawId).limit(5);
      } else {
        q = q
          .eq('draw_date', pDate)
          .order('draw_id', { ascending: false })
          .limit(10);
      }
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      const rows = (data as DrawRecord[] | null) ?? [];
      setDraw(selectMatchingDraw(rows, pDrawId, pTime));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [pGame, pDate, pTime, pDrawId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadNonce triggers manual re-check of public draw results
  useEffect(() => {
    void loadDraw();
  }, [loadDraw, reloadNonce]);

  if (!payload) {
    return (
      <div className="group-view">
        <BackLink />
        <h1>Phiếu mua chung</h1>
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>
            Liên kết phiếu mua chung không hợp lệ hoặc đã bị thiếu dữ liệu. Hãy
            nhờ người tạo nhóm gửi lại link mới từ Sổ vé hoặc Lịch chơi.
          </span>
        </p>
        <p className="group-view__back">
          <Link className="btn ghost" href="/">
            Về trang chủ
          </Link>
        </p>
      </div>
    );
  }

  const g = dataGameOf(payload.game);
  const totalCost = payload.stake * payload.picks.length + (payload.fee ?? 0);
  const isConflict = draw?.status === 'conflict';
  const hasOfficialResult = Boolean(
    draw &&
      !isConflict &&
      Array.isArray(draw.numbers) &&
      draw.numbers.length > 0,
  );

  const settledLines: {
    prize: Prize;
    net: number;
    won: boolean;
  }[] = payload.picks.map((pk) => {
    if (!hasOfficialResult || !draw) {
      return {
        prize: { label: '', amount: 0 },
        net: 0,
        won: false,
      };
    }
    const prize = paidPrize(payload.game, pk, draw, payload.stake);
    const won = prize.label !== 'Không trúng';
    const net =
      prize.amount == null || prize.amount <= 0
        ? 0
        : afterTax(prize.amount, true, draw.draw_date || payload.drawDate);
    return { prize, net, won };
  });

  const totalNet = settledLines.reduce((sum, item) => sum + item.net, 0);
  const anyWon = settledLines.some((item) => item.won);
  const anyUnknownJackpot = settledLines.some(
    (item) => item.won && item.prize.amount == null,
  );
  const split = splitGroupMoney(totalCost, totalNet, payload.members);
  const hit = hasOfficialResult && draw ? hitsOf(g, draw.numbers) : undefined;
  const drawAtMs = draw?.draw_at
    ? Date.parse(draw.draw_at)
    : Date.parse(`${payload.drawDate}T${payload.drawTime ?? '18:00'}:00+07:00`);
  const effectiveDrawId = draw?.draw_id ?? payload.drawId ?? null;

  const statusTag = loading
    ? { cls: 'wait', text: 'Đang kiểm tra kết quả…' }
    : isConflict
      ? { cls: 'wait', text: 'Đang đối chiếu kết quả' }
      : !hasOfficialResult
        ? { cls: 'wait', text: 'Đang chờ quay thưởng' }
        : anyWon
          ? { cls: 'win', text: 'Nhóm trúng thưởng!' }
          : { cls: '', text: 'Chưa trúng kỳ này' };

  return (
    <div className="group-view" data-game={payload.game}>
      <BackLink />
      <h1>Phiếu mua chung</h1>
      <p className="lede">
        Bản xem chỉ-đọc từ dữ liệu mã hóa trong liên kết. Không chứa tài khoản
        hay email cá nhân; kết quả được dò tự động từ kỳ mở thưởng công khai.
      </p>

      <section
        className="section group-view__summary"
        aria-labelledby="gv-summary-h"
      >
        {anyWon && hasOfficialResult && <Fireworks />}
        <div className="group-view__head">
          <h2 id="gv-summary-h">
            <span className="game" data-game={payload.game}>
              {GAMES[payload.game].name}
            </span>
          </h2>
          <span className="tag group-tag">
            <Icon name="users" />
            Nhóm {payload.members} người
            {payload.name ? ` · ${payload.name}` : ''}
          </span>
          <span className={`tag ${statusTag.cls}`}>
            {anyWon && hasOfficialResult && <span aria-hidden="true">🎉 </span>}
            {statusTag.text}
          </span>
        </div>

        <p className="meta num">
          Ngày quay: {payload.drawDate.split('-').reverse().join('/')}
          {payload.drawTime ? ` · ${payload.drawTime}` : ''}
          {effectiveDrawId != null
            ? ` · Kỳ ${fmtId(payload.game, effectiveDrawId)}`
            : ''}
        </p>

        {err && (
          <p className="notice is-error" role="alert">
            <Icon name="alert" />
            <span>Không tải được kết quả kỳ quay: {err}</span>
          </p>
        )}

        <div className="group-view__stats">
          <div className="group-view__stat">
            <span className="meta">Tổng tiền ({payload.picks.length} dãy)</span>
            <strong className="num">{fmtMoney(totalCost)}</strong>
          </div>
          <div className="group-view__stat">
            <span className="meta">Mỗi người góp (÷{payload.members})</span>
            <strong className="num">{fmtMoney(split.costEach)}</strong>
          </div>
          {hasOfficialResult && (
            <>
              <div className="group-view__stat">
                <span className="meta">Tổng nhận sau thuế</span>
                <strong className={`num${anyWon ? ' is-win-num' : ''}`}>
                  {anyUnknownJackpot && totalNet === 0
                    ? 'Đang chờ mức chia'
                    : fmtMoney(totalNet)}
                </strong>
              </div>
              <div className="group-view__stat">
                <span className="meta">Mỗi người nhận</span>
                <strong className={`num${anyWon ? ' is-win-num' : ''}`}>
                  {anyUnknownJackpot && split.gotEach === 0
                    ? '—'
                    : fmtMoney(split.gotEach)}
                </strong>
              </div>
            </>
          )}
        </div>

        <div className="group-view__actions">
          <button
            className="btn ghost sm"
            type="button"
            disabled={loading}
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            <Icon name="refresh" />
            {loading ? 'Đang dò…' : 'Cập nhật kết quả'}
          </button>
          <button
            className="btn ghost sm"
            type="button"
            onClick={async () => {
              setShareMsg('');
              const msg = await shareGroupTicketCard({
                id: `${payload.game}-${payload.drawDate}`,
                game: payload.game,
                drawId: effectiveDrawId,
                at: Number.isFinite(drawAtMs) ? drawAtMs : Date.now(),
                picks: payload.picks,
                totalCost,
                statusText: statusTag.text,
                got: totalNet,
                won: anyWon,
                group: { members: payload.members, name: payload.name ?? null },
              });
              if (msg) setShareMsg(msg);
            }}
          >
            <Icon name="upload" />
            Tải ảnh phiếu nhóm
          </button>
          <button
            className="btn ghost sm"
            type="button"
            onClick={async () => {
              const url =
                typeof window !== 'undefined'
                  ? buildGroupShareUrl(window.location.origin, {
                      game: payload.game,
                      drawDate: payload.drawDate,
                      drawTime: payload.drawTime,
                      drawId: effectiveDrawId,
                      picks: payload.picks,
                      stake: payload.stake,
                      fee: payload.fee,
                      members: payload.members,
                      name: payload.name,
                    })
                  : '';
              if (!url) return;
              const ok = await copyText(url);
              if (ok) {
                setCopiedLink(true);
                setShareMsg('Đã sao chép liên kết xem phiếu nhóm.');
                setTimeout(() => setCopiedLink(false), 2000);
              }
            }}
          >
            <Icon name={copiedLink ? 'check' : 'copy'} />
            {copiedLink ? 'Đã chép link nhóm' : 'Chép link nhóm'}
          </button>
        </div>

        {shareMsg && (
          <p className="meta" role="status">
            {shareMsg}
          </p>
        )}
      </section>

      <section className="section" aria-labelledby="gv-picks-h">
        <h2 id="gv-picks-h">Bộ số của nhóm ({payload.picks.length} dãy)</h2>
        <ol className="group-view__lines">
          {payload.picks.map((pk, idx) => {
            const lineRes = settledLines[idx];
            const labelLetter =
              idx < 26 ? String.fromCharCode(65 + idx) : String(idx + 1);
            return (
              <li
                key={`${pickToInputText(pk)}-${labelLetter}`}
                className={`group-view__line${lineRes?.won ? ' is-win' : ''}`}
              >
                <span className="split__l">{labelLetter}</span>
                <Balls pick={pk} mini hit={hit} />
                {hasOfficialResult && lineRes && (
                  <span className={`tag${lineRes.won ? ' win' : ''}`}>
                    {lineRes.won
                      ? `${lineRes.prize.label}${lineRes.net > 0 ? ` · ${fmtMoney(lineRes.net)}` : ''}`
                      : 'Không trúng'}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      {hasOfficialResult && draw && (
        <section className="section" aria-labelledby="gv-draw-h">
          <h2 id="gv-draw-h">Kết quả mở thưởng chính thức</h2>
          <p className="meta num">
            Kỳ {fmtId(payload.game, draw.draw_id)} ·{' '}
            {fmtVN(Date.parse(draw.draw_at))}
          </p>
          <ResultBalls game={g} r={draw.numbers} />
          <DrawPrizes game={g} prizes={draw.prizes} />
          <p className="meta">
            Thuế TNCN 10% áp dụng trên phần vượt{' '}
            <b className="num">{fmtMoney(TAX_FREE_THRESHOLD)}</b> mỗi vé trúng
            từ 01/07/2026 (Luật 109/2025/QH15).
          </p>
        </section>
      )}
    </div>
  );
}

export default function GroupSharePage() {
  return (
    <Suspense
      fallback={
        <div className="group-view">
          <BackLink />
          <h1>Phiếu mua chung</h1>
          <p className="meta">Đang tải thông tin phiếu nhóm…</p>
        </div>
      }
    >
      <GroupTicketContent />
    </Suspense>
  );
}
