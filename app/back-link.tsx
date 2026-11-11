'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon } from './icons';

/** Top breadcrumb for secondary pages (/ung-ho, /chinh-sach-rieng-tu) so standalone PWA users are never stranded. */
export function BackLink() {
  const router = useRouter();
  return (
    <nav className="back-nav" aria-label="Điều hướng phụ">
      <Link
        className="linkish back-link"
        href="/"
        onClick={(e) => {
          if (
            typeof window !== 'undefined' &&
            window.history.length > 1 &&
            document.referrer.startsWith(window.location.origin)
          ) {
            e.preventDefault();
            router.back();
          }
        }}
      >
        <Icon name="left" />
        Quay lại
      </Link>
    </nav>
  );
}
