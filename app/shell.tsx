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
      <main className="panel">{session === undefined ? <p className="meta">Đang tải…</p> : !session ? <Login /> : session.user.user_metadata?.app === APP ? children : <Register email={session.user.email ?? ''} />}</main>
    </div>
  );
}

/** Auth is shared with other apps in the Supabase project, so "signed in" is not "registered here": registration = this tag in user_metadata. */
const APP = 'vietlott';

function Login() {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  async function run(kind: 'in' | 'up') {
    setBusy(true); setMsg('');
    const { data, error } = kind === 'in' ? await supabase.auth.signInWithPassword({ email, password }) : await supabase.auth.signUp({ email, password, options: { data: { app: APP } } });
    setBusy(false);
    if (error) setMsg(error.message);
    else if (kind === 'up' && data.user?.identities?.length === 0) setMsg('Email này đã có tài khoản (hệ thống đăng nhập dùng chung với ứng dụng khác). Đăng nhập bằng mật khẩu của nó rồi bấm “Đăng ký tài khoản này”.');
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

function Register({ email }: { email: string }) {
  const [msg, setMsg] = useState('');
  async function register() {
    const { error } = await supabase.auth.updateUser({ data: { app: APP } });
    if (error) setMsg(error.message); else await supabase.auth.refreshSession();
  }
  return (
    <div className="stack" style={{ maxWidth: 480 }}>
      <h1>Chưa đăng ký</h1>
      <p className="meta">Tài khoản {email} đăng nhập được vì hệ thống đăng nhập dùng chung với ứng dụng khác, nhưng chưa đăng ký Vietlott Fortune.</p>
      <div className="done">
        <button className="btn" type="button" onClick={register}>Đăng ký tài khoản này</button>
        <button className="btn ghost" type="button" onClick={() => supabase.auth.signOut()}>Đăng xuất</button>
      </div>
      {msg && <p className="error" role="status">{msg}</p>}
    </div>
  );
}
