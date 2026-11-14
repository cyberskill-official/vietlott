'use client';
import { type CSSProperties, useEffect, useState } from 'react';
import { supabase } from '@/lib/app';
import { registerOutboxAutoFlush, saveSoveCache } from '@/lib/outbox';
import { Balls, hitsOf } from '../balls';
import { openAuth, useCtx, useNow } from '../hooks';
import { Icon } from '../icons';
import { MyTickets } from '../ket-qua/mine';
import { NeedsLogin } from '../shell';

const SAMPLE_WIN_PICK = { nums: [5, 14, 23, 38, 44, 51] };
const SAMPLE_WIN_DRAW = [5, 14, 23, 38, 44, 52, 19];
const SAMPLE_SPLIT_PICK = { nums: [4, 13, 19, 28, 34], special: 8 };

export default function TicketsLedgerPage() {
  const { ctx, err, reload } = useCtx();
  const now = useNow();
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const updateOnlineStatus = () => {
      setIsOffline(
        typeof navigator !== 'undefined' && navigator.onLine === false,
      );
    };
    updateOnlineStatus();
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    return () => {
      window.removeEventListener('online', updateOnlineStatus);
      window.removeEventListener('offline', updateOnlineStatus);
    };
  }, []);

  useEffect(() => {
    return registerOutboxAutoFlush(supabase, reload);
  }, [reload]);

  useEffect(() => {
    if (
      ctx &&
      !ctx.isOffline &&
      typeof navigator !== 'undefined' &&
      navigator.onLine
    ) {
      saveSoveCache(ctx.tickets, ctx.settlements);
    }
  }, [ctx]);

  const showOfflineBanner = Boolean(isOffline || ctx?.isOffline);

  if (err && !ctx) {
    return (
      <>
        <h1>Sổ vé của tôi</h1>
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>Không tải được dữ liệu: {err}</span>
        </p>
      </>
    );
  }

  if (!ctx) {
    return (
      <>
        <h1>Sổ vé của tôi</h1>
        <p className="loading" role="status">
          Đang tải sổ vé…
        </p>
      </>
    );
  }

  if (!ctx.user) {
    return (
      <>
        <h1>Sổ vé của tôi</h1>
        {showOfflineBanner && (
          <div className="offline-banner notice is-warning" role="alert">
            <Icon name="alert" />
            <span>Đang xem dữ liệu ngoại tuyến (50 vé gần nhất)</span>
          </div>
        )}
        <NeedsLogin text="Lưu các vé đã mua, dán nhanh SMS hoặc quét ảnh vé, tự động dò thưởng, chia tiền nhóm mua chung và theo dõi vốn — lời/lỗ từng tháng." />
        <section
          className="section ledger-preview"
          aria-labelledby="ledger-preview-h"
        >
          <div className="start-head">
            <h2 id="ledger-preview-h">Xem trước giao diện Sổ vé</h2>
            <span className="tag wait">Mẫu minh họa</span>
          </div>
          <p className="meta">
            Dưới đây là ví dụ bảng tổng kết ngân sách và danh sách vé sau khi
            đăng nhập (dữ liệu thật của bạn được đồng bộ riêng tư trên tài
            khoản).
          </p>
          <div className="ledger-preview__summary">
            <div className="ledger-preview__stats">
              <div>
                <span className="meta">Ngân sách tháng</span>
                <strong className="num">500.000 đ</strong>
              </div>
              <div>
                <span className="meta">Đã mua</span>
                <strong className="num">12 vé (120.000 đ)</strong>
              </div>
              <div>
                <span className="meta">Nhận thưởng sau thuế</span>
                <strong className="num ok">+38.030.000 đ</strong>
              </div>
            </div>
            <div className="meter__b" aria-hidden="true">
              <i style={{ '--w': 0.24 } as CSSProperties} />
            </div>
          </div>
          <ul className="tks ledger-preview__list">
            <li className="tk is-win" data-game="power655">
              <div className="tk__head">
                <span className="game">Power 6/55</span>
                <span className="meta num">18:00 · Kỳ #01425</span>
                <span className="tag win">
                  <Icon name="sparkles" />
                  Trúng 5/6 · Giải Nhất
                </span>
              </div>
              <div className="tk__body">
                <span className="tk__pick">
                  <Balls
                    pick={SAMPLE_WIN_PICK}
                    mini
                    hit={hitsOf('power655', SAMPLE_WIN_DRAW)}
                  />
                  <span className="tag group-tag">
                    <Icon name="users" />
                    Nhóm 4 người · Phòng IT
                  </span>
                </span>
                <span className="tk__money">
                  <span className="meta">Chi</span>{' '}
                  <span className="num">10.000 đ</span>
                  <span className="meta">, nhận</span>{' '}
                  <b className="num ok">38.000.000 đ</b>{' '}
                  <span className="meta">(mỗi người 9.500.000 đ sau thuế)</span>
                </span>
              </div>
            </li>
            <li className="tk" data-game="lotto535">
              <div className="tk__head">
                <span className="game">Lotto 5/35</span>
                <span className="meta num">21:00 · Kỳ chia giải</span>
                <span className="tag open">Chờ quay</span>
              </div>
              <div className="tk__body">
                <span className="tk__pick">
                  <Balls pick={SAMPLE_SPLIT_PICK} mini />
                </span>
                <span className="tk__money">
                  <span className="meta">Chi</span>{' '}
                  <span className="num">10.000 đ</span>
                </span>
              </div>
            </li>
          </ul>
          <div className="done" style={{ marginTop: 'var(--space-sm)' }}>
            <button className="btn" type="button" onClick={openAuth}>
              Bắt đầu ghi sổ vé miễn phí
            </button>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <h1>Sổ vé của tôi</h1>
      {showOfflineBanner && (
        <div className="offline-banner notice is-warning" role="alert">
          <Icon name="alert" />
          <span>Đang xem dữ liệu ngoại tuyến (50 vé gần nhất)</span>
        </div>
      )}
      <MyTickets ctx={ctx} reload={reload} now={now} />
    </>
  );
}
