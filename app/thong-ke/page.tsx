'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AdminAccountStat, AdminStatsPayload } from '@/lib/admin_stats';
import { fmtMoney, fmtVN, supabase } from '@/lib/app';
import { GAMES } from '@/lib/schedule';
import { Icon } from '../icons';

type SortKey = 'spent' | 'tickets' | 'net' | 'active';

const STRATEGY_LABEL: Record<string, string> = {
  return: 'Theo lợi ích từng kỳ',
  steady: 'Đều tay ít biến động',
  jackpot: 'Săn Jackpot',
};

const TICKET_STATUS_TEXT: Record<string, string> = {
  open: 'Chờ quay',
  unverified: 'Đang đối chiếu',
  provisional: 'Tạm tính',
  settled: 'Đã chốt',
  conflict: 'Chờ đối chiếu lại',
};

function fmtSignedMoney(v: number): string {
  if (v > 0) return `+${fmtMoney(v)}`;
  if (v < 0) return `-${fmtMoney(Math.abs(v))}`;
  return fmtMoney(0);
}

function fmtShortDate(iso: string | null): string {
  if (!iso) return 'Chưa có';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Chưa có';
  return fmtVN(ms);
}

function acctStatusTag(a: AdminAccountStat): {
  label: string;
  cls: string;
} {
  if (a.mode === 'free') return { label: 'Tự do', cls: 'tag open' };
  if (a.mode === 'default') return { label: 'Chưa thiết lập', cls: 'tag' };
  if (a.withinBudgetThisMonth === false) {
    return { label: 'Vượt ngân sách', cls: 'tag admin-tag-over' };
  }
  return { label: 'Trong ngân sách', cls: 'tag win' };
}

export default function AdminStatsPage() {
  const [checking, setChecking] = useState(true);
  const [locked, setLocked] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [data, setData] = useState<AdminStatsPayload | null>(null);
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState('');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('spent');

  const loadExistingSession = useCallback(async () => {
    setChecking(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      const res = await fetch('/api/admin-stats', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: accessToken
          ? { Authorization: `Bearer ${accessToken}` }
          : undefined,
      });
      if (res.status === 401) {
        setLocked(true);
        setData(null);
        return;
      }
      const body = (await res.json()) as {
        ok?: boolean;
        configured?: boolean;
        data?: AdminStatsPayload;
        error?: string;
      };
      if (res.ok && body.ok && body.data) {
        setLocked(false);
        setConfigured(body.configured ?? true);
        setData(body.data);
        setErr('');
      } else {
        setLocked(true);
        setErr(body.error ?? 'Không tải được dữ liệu.');
      }
    } catch {
      setLocked(true);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void loadExistingSession();
  }, [loadExistingSession]);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!password.trim()) {
      setErr('Vui lòng nhập mật khẩu.');
      return;
    }
    setSubmitting(true);
    setErr('');
    try {
      const res = await fetch('/api/admin-stats', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unlock', password }),
      });
      const body = (await res.json()) as {
        ok?: boolean;
        configured?: boolean;
        data?: AdminStatsPayload;
        error?: string;
      };
      if (!res.ok || !body.ok || !body.data) {
        setErr(body.error ?? 'Mật khẩu không đúng.');
        return;
      }
      setPassword('');
      setLocked(false);
      setConfigured(body.configured ?? true);
      setData(body.data);
    } catch {
      setErr('Không kết nối được máy chủ.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    setErr('');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      const res = await fetch('/api/admin-stats', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: accessToken
          ? { Authorization: `Bearer ${accessToken}` }
          : undefined,
      });
      if (res.status === 401) {
        setLocked(true);
        setData(null);
        return;
      }
      const body = (await res.json()) as {
        ok?: boolean;
        configured?: boolean;
        data?: AdminStatsPayload;
        error?: string;
      };
      if (res.ok && body.ok && body.data) {
        setConfigured(body.configured ?? true);
        setData(body.data);
      } else {
        setErr(body.error ?? 'Không làm mới được số liệu.');
      }
    } catch {
      setErr('Không kết nối được máy chủ.');
    } finally {
      setRefreshing(false);
    }
  }

  async function handleLock() {
    try {
      await fetch('/api/admin-stats', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
    } catch {
      // Ignore network errors while clearing local view state
    }
    setLocked(true);
    setData(null);
    setPassword('');
    setErr('');
  }

  const filteredAccounts = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const list = q
      ? data.accounts.filter(
          (a) =>
            a.displayName.toLowerCase().includes(q) ||
            (a.email ?? '').toLowerCase().includes(q) ||
            a.owner.toLowerCase().includes(q),
        )
      : [...data.accounts];
    list.sort((a, b) => {
      if (sortBy === 'tickets') {
        return b.ticketCount - a.ticketCount || b.totalSpent - a.totalSpent;
      }
      if (sortBy === 'net') {
        return b.net - a.net || b.totalReturned - a.totalReturned;
      }
      if (sortBy === 'active') {
        return (b.lastActiveAt ?? '').localeCompare(a.lastActiveAt ?? '');
      }
      return b.totalSpent - a.totalSpent || b.ticketCount - a.ticketCount;
    });
    return list;
  }, [data, query, sortBy]);

  if (checking) {
    return (
      <section className="section admin-gate">
        <h1>Thống kê tất cả tài khoản</h1>
        <p className="loading" role="status">
          Đang kiểm tra phiên truy cập…
        </p>
      </section>
    );
  }

  if (locked || !data) {
    return (
      <section className="section admin-gate" aria-labelledby="admin-gate-h">
        <h1 id="admin-gate-h">Thống kê tất cả tài khoản</h1>
        <p className="meta">
          Khu vực riêng tổng hợp số liệu các tài khoản đang dùng ứng dụng. Nhập
          mật khẩu để mở.
        </p>
        <form
          className="auth admin-gate__form"
          onSubmit={handleUnlock}
          noValidate
        >
          <label htmlFor="admin-pwd-input">
            <span>Mật khẩu truy cập</span>
            <div className="pwd-box">
              <input
                id="admin-pwd-input"
                className="input num"
                type={showPwd ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (err) setErr('');
                }}
                aria-invalid={Boolean(err)}
                aria-describedby={err ? 'admin-pwd-err' : undefined}
              />
              <button
                type="button"
                className="pwd-toggle"
                aria-label={showPwd ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                aria-pressed={showPwd}
                onClick={() => setShowPwd((v) => !v)}
              >
                <Icon name={showPwd ? 'eyeOff' : 'eye'} size={18} />
              </button>
            </div>
          </label>
          {err && (
            <p id="admin-pwd-err" className="error" role="alert">
              {err}
            </p>
          )}
          <button className="btn" type="submit" disabled={submitting}>
            {submitting ? 'Đang kiểm tra…' : 'Mở thống kê'}
          </button>
        </form>
      </section>
    );
  }

  const s = data.summary;

  return (
    <div className="admin-stats">
      <div className="admin-head">
        <div>
          <h1>Thống kê tất cả tài khoản</h1>
          <p className="meta">
            Cập nhật lúc {fmtShortDate(s.generatedAt)}
            {s.lastSyncAt ? ` · Đồng bộ kỳ ${fmtShortDate(s.lastSyncAt)}` : ''}
          </p>
        </div>
        <div className="admin-head__acts">
          <button
            type="button"
            className="btn ghost sm"
            disabled={refreshing}
            onClick={handleRefresh}
          >
            <Icon name="refresh" size={16} />
            {refreshing ? 'Đang tải…' : 'Làm mới'}
          </button>
          <button type="button" className="btn ghost sm" onClick={handleLock}>
            Khóa lại
          </button>
        </div>
      </div>

      {err && (
        <p className="notice is-error" role="alert">
          <Icon name="alert" />
          <span>{err}</span>
        </p>
      )}

      {!configured && (
        <p className="notice" role="status">
          <Icon name="alert" />
          <span>
            Máy chủ chưa cấu hình khóa dịch vụ Supabase nên chưa đọc được dữ
            liệu tài khoản thực.
          </span>
        </p>
      )}

      <section className="section admin-summary" aria-labelledby="admin-sum-h">
        <h2 id="admin-sum-h">Tổng quan toàn hệ thống</h2>
        <ul className="month__facts admin-kpis">
          <li>
            <span className="meta">Tài khoản</span>
            <b className="num">{s.totalAccounts}</b>
            <span className="meta">
              Hôm nay {s.activeToday} · 7 ngày {s.active7d}
            </span>
          </li>
          <li>
            <span className="meta">Tổng vé đã ghi</span>
            <b className="num">{s.totalTickets.toLocaleString('vi-VN')} vé</b>
            <span className="meta">
              {s.wonTickets} trúng · {s.pendingTickets} chờ quay
            </span>
          </li>
          <li>
            <span className="meta">Tổng đã chi</span>
            <b className="num">{fmtMoney(s.totalSpent)}</b>
            <span className="meta">
              Tháng {s.currentMonth.slice(5, 7)}: {fmtMoney(s.monthSpent)}
            </span>
          </li>
          <li>
            <span className="meta">Tổng đã nhận</span>
            <b className={`num${s.totalReturned > 0 ? ' pos' : ''}`}>
              {fmtMoney(s.totalReturned)}
            </b>
            <span className={`meta num ${s.net >= 0 ? 'pos' : 'neg'}`}>
              {s.net >= 0 ? 'Lãi' : 'Lỗ'} {fmtMoney(Math.abs(s.net))}
            </span>
          </li>
        </ul>

        <details className="more admin-games-fold">
          <summary>
            Chi tiết theo trò chơi và vận hành ({s.byGame.length} trò)
          </summary>
          <p className="meta">
            Có vé: {s.accountsWithTickets}/{s.totalAccounts} tài khoản · Thông
            báo đẩy: {s.pushEnabledAccounts}/{s.totalAccounts} · Đúng ngân sách
            tháng: {s.withinBudgetAccounts}/{s.budgetModeAccounts} · Tháng này
            nhận: {fmtMoney(s.monthReturned)} ({s.monthTickets} vé).
          </p>
          {s.byGame.length > 0 && (
            <ul className="admin-game-list">
              {s.byGame.map((g) => (
                <li key={g.game} data-game={g.game}>
                  <span className="game">{GAMES[g.game]?.name ?? g.game}</span>
                  <span className="meta num">
                    {g.tickets} vé ({g.won} trúng)
                  </span>
                  <span className="meta num">
                    Chi {fmtMoney(g.spent)} · Nhận {fmtMoney(g.returned)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </details>
      </section>

      <section className="section" aria-labelledby="admin-accts-h">
        <div className="admin-accts__head">
          <h2 id="admin-accts-h">
            Từng tài khoản ({filteredAccounts.length}/{data.accounts.length})
          </h2>
        </div>

        <div className="admin-toolbar">
          <input
            type="search"
            className="input sm admin-toolbar__search"
            placeholder="Tìm theo tên hoặc email"
            aria-label="Tìm tài khoản theo tên hoặc email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className="input sm admin-toolbar__sort"
            aria-label="Sắp xếp danh sách tài khoản"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
          >
            <option value="spent">Chi nhiều nhất</option>
            <option value="tickets">Nhiều vé nhất</option>
            <option value="net">Lãi cao nhất</option>
            <option value="active">Hoạt động gần nhất</option>
          </select>
        </div>

        {filteredAccounts.length === 0 ? (
          <p className="meta admin-empty" role="status">
            {data.accounts.length === 0
              ? 'Chưa có tài khoản nào trong hệ thống.'
              : 'Không tìm thấy tài khoản phù hợp.'}
          </p>
        ) : (
          <ul className="tks admin-accts">
            {filteredAccounts.map((a) => {
              const badge = acctStatusTag(a);
              const enabledLabels =
                a.enabledGames.length > 0
                  ? a.enabledGames.map((g) => GAMES[g]?.name ?? g).join(', ')
                  : 'Chưa bật trò nào';
              return (
                <li key={a.owner} className="tk admin-acct">
                  <div className="admin-acct__head">
                    <div className="admin-acct__who">
                      <span className="game">{a.displayName}</span>
                      {a.email && (
                        <span className="meta admin-acct__email">
                          {a.email}
                        </span>
                      )}
                    </div>
                    <span className={badge.cls}>{badge.label}</span>
                  </div>
                  <div className="admin-acct__line">
                    <span className="num">{a.ticketCount} vé</span>
                    <span>
                      Chi <b className="num">{fmtMoney(a.totalSpent)}</b>
                    </span>
                    <span>
                      Nhận{' '}
                      <b className={`num${a.totalReturned > 0 ? ' pos' : ''}`}>
                        {fmtMoney(a.totalReturned)}
                      </b>
                    </span>
                    <span
                      className={`num ${a.net > 0 ? 'pos' : a.net < 0 ? 'neg' : ''}`}
                    >
                      {fmtSignedMoney(a.net)}
                    </span>
                  </div>
                  <details className="more admin-acct__more">
                    <summary>Chi tiết tài khoản</summary>
                    <dl className="admin-acct__facts">
                      <div className="is-wide">
                        <dt className="meta">Kế hoạch</dt>
                        <dd className="num">
                          {a.mode === 'free'
                            ? 'Tự do theo trò'
                            : `${fmtMoney(a.budget)}/tháng${a.strategy ? ` · ${STRATEGY_LABEL[a.strategy] ?? a.strategy}` : ''}`}
                        </dd>
                      </div>
                      <div>
                        <dt className="meta">
                          Tháng {s.currentMonth.slice(5, 7)}
                        </dt>
                        <dd className="num">
                          {a.monthTickets} vé · Chi {fmtMoney(a.monthSpent)} ·
                          Nhận {fmtMoney(a.monthReturned)}
                        </dd>
                      </div>
                      <div>
                        <dt className="meta">Thắng / Đã dò / Chờ</dt>
                        <dd className="num">
                          {a.wonCount} / {a.settledCount} / {a.pendingCount}
                        </dd>
                      </div>
                      <div className="is-wide">
                        <dt className="meta">Cài đặt & Nhắc giờ</dt>
                        <dd>
                          Giờ mua {a.buyTime} · Thông báo đẩy:{' '}
                          {a.hasPush ? 'Đang bật' : 'Chưa bật'} · Yêu thích:{' '}
                          {a.favoritesCount}
                          {a.pausedUntil
                            ? ` · Tạm nghỉ tới ${a.pausedUntil}`
                            : ''}
                        </dd>
                      </div>
                      <div className="is-wide">
                        <dt className="meta">Trò chơi đang bật</dt>
                        <dd>{enabledLabels}</dd>
                      </div>
                      <div>
                        <dt className="meta">Hoạt động gần nhất</dt>
                        <dd className="num">{fmtShortDate(a.lastActiveAt)}</dd>
                      </div>
                      <div>
                        <dt className="meta">Tạo tài khoản</dt>
                        <dd className="num">{fmtShortDate(a.createdAt)}</dd>
                      </div>
                    </dl>

                    {a.byGame.length > 0 && (
                      <ul className="admin-game-list admin-acct__games">
                        {a.byGame.map((g) => (
                          <li key={g.game} data-game={g.game}>
                            <span className="game">{GAMES[g.game].name}</span>
                            <span className="meta num">
                              {g.tickets} vé ({g.won} trúng)
                            </span>
                            <span className="meta num">
                              Chi {fmtMoney(g.spent)} · Nhận{' '}
                              {fmtMoney(g.returned)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {a.recentTickets.length > 0 && (
                      <div className="admin-acct__recent">
                        <p className="meta">Vé gần nhất</p>
                        <ul className="admin-recent-list">
                          {a.recentTickets.map((t) => (
                            <li key={t.id}>
                              <span className="num">{t.drawDate}</span>
                              <span>
                                {GAMES[t.game]?.name ?? t.game}
                                {t.drawId ? ` #${t.drawId}` : ''}: {t.pickText}
                              </span>
                              <span className="num meta">
                                {fmtMoney(t.stake + t.fee)} ·{' '}
                                {t.got > 0
                                  ? `+${fmtMoney(t.got)}`
                                  : (t.prizeLabel ??
                                    TICKET_STATUS_TEXT[t.status] ??
                                    t.status)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
