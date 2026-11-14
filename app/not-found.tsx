// 404 inside the normal shell (root layout), so it follows the theme and keeps the tabs.
import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon } from './icons';

export const metadata: Metadata = { title: 'Không tìm thấy trang' };

export default function NotFound() {
  return (
    <div className="section empty">
      <h1>Không tìm thấy trang này</h1>
      <p className="meta">
        Địa chỉ bạn mở không có trong ứng dụng. Hãy quay về một trong hai trang
        dưới đây.
      </p>
      <div className="done">
        <Link className="btn" href="/">
          <Icon name="today" />
          Hôm nay
        </Link>
        <Link className="btn ghost" href="/ket-qua">
          <Icon name="results" />
          Kết quả
        </Link>
      </div>
    </div>
  );
}
