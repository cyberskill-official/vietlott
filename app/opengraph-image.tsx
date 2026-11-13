import { ImageResponse } from 'next/og';
import { brandIcon } from './brand-icon';

export const runtime = 'nodejs';
export const alt = 'Vietlott Fortune — Chơi Vietlott có kế hoạch';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const BADGES = [
  { label: 'Power 6/55', color: '#e5484d' },
  { label: 'Mega 6/45', color: '#f5902a' },
  { label: 'Lotto 5/35', color: '#30a46c' },
  { label: 'Max 3D / Pro', color: '#3e83e8' },
  { label: 'Bingo18', color: '#c94ca6' },
];

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '64px 72px',
        background: 'linear-gradient(135deg, #f8f6f2 0%, #efeae0 100%)',
        color: '#1b1b1f',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '24px',
        }}
      >
        {brandIcon(84, 0.22)}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div
            style={{
              display: 'flex',
              fontSize: '26px',
              fontWeight: 700,
              color: '#4a49b8',
              letterSpacing: '0.02em',
            }}
          >
            VIETLOTT FORTUNE
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: '22px',
              color: '#5a5a66',
            }}
          >
            Quản lý ngân sách · Chọn kỳ đáng mua · Dò kết quả tự động
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <div
          style={{
            display: 'flex',
            fontSize: '58px',
            fontWeight: 800,
            lineHeight: 1.15,
            color: '#16161c',
          }}
        >
          Chơi Vietlott có kế hoạch và minh bạch
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: '28px',
            lineHeight: 1.4,
            color: '#454552',
          }}
        >
          So sánh kỳ vọng hoàn trả, tránh dãy số đám đông, quét ảnh vé & tính
          thuế TNCN theo Luật 109/2025/QH15.
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: '2px solid rgba(27,27,31,0.1)',
          paddingTop: '28px',
        }}
      >
        <div style={{ display: 'flex', gap: '12px' }}>
          {BADGES.map((b) => (
            <div
              key={b.label}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 18px',
                borderRadius: '999px',
                background: '#ffffff',
                border: '1.5px solid rgba(27,27,31,0.12)',
                fontSize: '20px',
                fontWeight: 700,
                color: '#1b1b1f',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  width: '12px',
                  height: '12px',
                  borderRadius: '999px',
                  background: b.color,
                }}
              />
              <span>{b.label}</span>
            </div>
          ))}
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: '20px',
            fontWeight: 600,
            color: '#4a49b8',
          }}
        >
          vietlott.cyberskill.world
        </div>
      </div>
    </div>,
    size,
  );
}
