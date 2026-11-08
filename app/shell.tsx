'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/app';

const TABS = [['/', 'Hôm nay'], ['/so-ve', 'Sổ vé'], ['/ket-qua', 'Kết quả'], ['/phuong-phap', 'Phương pháp'], ['/thiet-lap', 'Thiết lập']] as const;

export default function Shell({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const path = usePathname();
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <div className="container">
      <header className="topbar">
        <span className="wordmark">Vietlott Fortune</span>
        {session && (
          <span className="meta">
            {session.user.email}{' '}
            <button className="linkish" type="button" onClick={() => supabase.auth.signOut()}>Đăng xuất</button>
          </span>
        )}
      </header>
      {session && (
        <nav className="tabs" aria-label="Khu vực">
          {TABS.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{label}</Link>)}
        </nav>
      )}
      <main className="panel">{session === undefined ? <p className="meta">Đang tải…</p> : session ? children : <Login />}</main>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  async function run(kind: 'in' | 'up') {
    setBusy(true); setMsg('');
    const { data, error } = kind === 'in' ? await supabase.auth.signInWithPassword({ email, password }) : await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (error) setMsg(error.message);
    else if (kind === 'up' && !data.session) setMsg('Đã tạo tài khoản. Mở email xác nhận (bỏ qua trang mà liên kết mở ra), rồi quay lại đây đăng nhập.');
  }
  return (
    <form className="stack" style={{ maxWidth: 360 }} onSubmit={(e) => { e.preventDefault(); run('in'); }}>
      <h1>Đăng nhập</h1>
      <label className="field"><span>Email</span><input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="field"><span>Mật khẩu</span><input className="input" type="password" autoComplete="current-password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <div className="done">
        <button className="btn" type="submit" disabled={busy}>Đăng nhập</button>
        <button className="btn ghost" type="button" disabled={busy} onClick={() => run('up')}>Tạo tài khoản</button>
      </div>
      {msg && <p className="meta" role="status">{msg}</p>}
    </form>
  );
}
