'use client';

import { useState } from 'react';
import { APP_HANDOFFS, copyText, handleAppLaunch } from '@/lib/app';
import { Icon } from '../icons';

export const MOMO_CREDENTIALS = {
  account: 'PSP2612713400000310',
  name: 'TRINH THAI ANH',
};

export function MomoActions() {
  const [copied, setCopied] = useState<'account' | 'name' | null>(null);

  async function handleCopy(text: string, field: 'account' | 'name') {
    const ok = await copyText(text);
    if (ok) {
      setCopied(field);
      setTimeout(() => {
        setCopied((cur) => (cur === field ? null : cur));
      }, 1500);
    }
  }

  return (
    <div className="support__momo">
      <div
        className="visually-hidden"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {copied === 'account'
          ? 'Đã chép số tài khoản'
          : copied === 'name'
            ? 'Đã chép tên người nhận'
            : ''}
      </div>
      <a
        className="btn ghost"
        href={APP_HANDOFFS.momo.deepLink}
        onClick={(e) =>
          handleAppLaunch(
            e,
            APP_HANDOFFS.momo.deepLink,
            APP_HANDOFFS.momo.fallbackUrl,
          )
        }
      >
        <Icon name="coffee" />
        Mở ứng dụng MoMo
      </a>
      <div className="support__creds">
        <div className="support__cred">
          <div className="support__cred-info">
            <span className="meta">Số tài khoản VietQR (MoMo)</span>
            <strong>{MOMO_CREDENTIALS.account}</strong>
          </div>
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => handleCopy(MOMO_CREDENTIALS.account, 'account')}
            aria-label={
              copied === 'account'
                ? 'Đã chép số tài khoản'
                : 'Sao chép số tài khoản'
            }
          >
            <Icon name={copied === 'account' ? 'check' : 'copy'} />
            {copied === 'account' ? 'Đã chép' : 'Sao chép'}
          </button>
        </div>
        <div className="support__cred">
          <div className="support__cred-info">
            <span className="meta">Người nhận</span>
            <strong>{MOMO_CREDENTIALS.name}</strong>
          </div>
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => handleCopy(MOMO_CREDENTIALS.name, 'name')}
            aria-label={
              copied === 'name'
                ? 'Đã chép tên người nhận'
                : 'Sao chép tên người nhận'
            }
          >
            <Icon name={copied === 'name' ? 'check' : 'copy'} />
            {copied === 'name' ? 'Đã chép' : 'Sao chép'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default MomoActions;
