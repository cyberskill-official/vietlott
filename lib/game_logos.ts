// Official 6-mode Vietlott vector emblems (NO "HOT" tag on Power 6/55).
// Pure TypeScript module shared by `app/game-logo.tsx`, `app/layout.tsx`, and unit tests.
import type { GameCode } from './picks.ts';

const encodeSvg = (svg: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    svg.replace(/\s{2,}/g, ' ').trim(),
  )}`;

export const BADGE_SVG: Record<GameCode, string> = {
  power655: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
    <defs>
      <radialGradient id="g" cx="35%" cy="28%" r="70%">
        <stop offset="0%" stop-color="#FFF2B2"/>
        <stop offset="45%" stop-color="#E5AF42"/>
        <stop offset="100%" stop-color="#9A620B"/>
      </radialGradient>
      <radialGradient id="c" cx="50%" cy="40%" r="55%">
        <stop offset="0%" stop-color="#F05528"/>
        <stop offset="100%" stop-color="#991B0C"/>
      </radialGradient>
    </defs>
    <circle cx="20" cy="20" r="18.5" fill="url(#g)" stroke="#7B4B06" stroke-width="1.2"/>
    <circle cx="20" cy="20" r="13" fill="url(#c)" stroke="#F8D87C" stroke-width="1"/>
    <rect x="2" y="13.5" width="36" height="11" rx="2.2" fill="url(#g)" stroke="#7B4B06" stroke-width="1.1"/>
    <text x="20" y="21.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="8.2" fill="#8C180B" letter-spacing="-0.2">POWER</text>
    <text x="20" y="33.2" text-anchor="middle" font-family="Georgia,system-ui,serif" font-style="italic" font-weight="900" font-size="8.5" fill="#FFF7D1" stroke="#6E3F04" stroke-width="0.4">6/55</text>
  </svg>`,

  mega645: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
    <defs>
      <radialGradient id="r" cx="32%" cy="26%" r="72%">
        <stop offset="0%" stop-color="#FF7A7A"/>
        <stop offset="38%" stop-color="#E31E26"/>
        <stop offset="100%" stop-color="#7D070F"/>
      </radialGradient>
    </defs>
    <circle cx="9" cy="8" r="3.4" fill="#FF8A1E"/>
    <circle cx="4.5" cy="13" r="2.2" fill="#FFD426"/>
    <circle cx="15" cy="5" r="2" fill="#5ED138"/>
    <circle cx="22" cy="22" r="16.5" fill="url(#r)"/>
    <ellipse cx="16.5" cy="13.5" rx="6" ry="3.2" transform="rotate(-24 16.5 13.5)" fill="#fff" fill-opacity="0.34"/>
    <text x="16.5" y="28" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="18" fill="#fff">6</text>
    <text x="29" y="27.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="10.2" fill="#FFE8E8">45</text>
  </svg>`,

  bingo18: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
    <defs>
      <radialGradient id="o" cx="34%" cy="26%" r="72%">
        <stop offset="0%" stop-color="#FFD07F"/>
        <stop offset="42%" stop-color="#FF7F14"/>
        <stop offset="100%" stop-color="#C43E00"/>
      </radialGradient>
    </defs>
    <path d="M3 29 C10 36, 26 35, 37 22 C28 31, 13 31, 6 24 Z" fill="#FFD21E"/>
    <circle cx="21" cy="19.5" r="16" fill="url(#o)"/>
    <polygon points="31,10 32.4,13.2 35.8,13.5 33.2,15.7 34,19 31,17.2 28,19 28.8,15.7 26.2,13.5 29.6,13.2" fill="#FFF3B0" fill-opacity="0.75"/>
    <text x="20.5" y="25.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="16.5" fill="#fff">18</text>
  </svg>`,

  max3d: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
    <defs>
      <radialGradient id="m" cx="32%" cy="26%" r="72%">
        <stop offset="0%" stop-color="#FF9AD2"/>
        <stop offset="42%" stop-color="#E61C87"/>
        <stop offset="100%" stop-color="#8A074B"/>
      </radialGradient>
    </defs>
    <circle cx="10" cy="7.5" r="3.5" fill="#FF7B1A"/>
    <circle cx="5" cy="13" r="2.5" fill="#2396E6"/>
    <circle cx="16" cy="4.5" r="2" fill="#6CD436"/>
    <circle cx="22" cy="22" r="16.5" fill="url(#m)"/>
    <ellipse cx="16.5" cy="13.5" rx="6" ry="3" transform="rotate(-24 16.5 13.5)" fill="#fff" fill-opacity="0.32"/>
    <text x="17" y="28" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="17.5" fill="#fff">3</text>
    <text x="28.5" y="27.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="11.5" fill="#FFE6F4">D</text>
  </svg>`,

  max3dplus: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
    <defs>
      <radialGradient id="mp" cx="32%" cy="26%" r="72%">
        <stop offset="0%" stop-color="#FF9AD2"/>
        <stop offset="42%" stop-color="#E61C87"/>
        <stop offset="100%" stop-color="#8A074B"/>
      </radialGradient>
    </defs>
    <circle cx="9.5" cy="7.5" r="3.4" fill="#FF7B1A"/>
    <circle cx="4.8" cy="13" r="2.4" fill="#2396E6"/>
    <circle cx="22" cy="22" r="16.5" fill="url(#mp)"/>
    <text x="15.5" y="28" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="16" fill="#fff">3</text>
    <text x="26" y="27.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="10.5" fill="#FFE6F4">D</text>
    <text x="33.2" y="18.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="9.5" fill="#FFE97D">+</text>
  </svg>`,

  max3dpro: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
    <defs>
      <radialGradient id="p" cx="32%" cy="25%" r="74%">
        <stop offset="0%" stop-color="#B05AA8"/>
        <stop offset="42%" stop-color="#5B1458"/>
        <stop offset="100%" stop-color="#220324"/>
      </radialGradient>
    </defs>
    <circle cx="9.5" cy="7.5" r="3.4" fill="#FF7B1A"/>
    <circle cx="4.8" cy="13" r="2.4" fill="#2396E6"/>
    <circle cx="22" cy="22" r="16.5" fill="url(#p)" stroke="#D9A8D9" stroke-width="0.8"/>
    <polygon points="28,8.5 29.8,12.5 34.2,12.9 30.8,15.7 31.8,20 28,17.7 24.2,20 25.2,15.7 21.8,12.9 26.2,12.5" fill="#E6BBE8" fill-opacity="0.72"/>
    <text x="17.2" y="24.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="14.5" fill="#fff">3</text>
    <text x="27.8" y="24.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="10.2" fill="#F9E3FA">D</text>
    <text x="22.2" y="33.2" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="6.8" fill="#FFDDF4" letter-spacing="0.4">PRO</text>
  </svg>`,

  lotto535: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
    <defs>
      <radialGradient id="l" cx="32%" cy="26%" r="72%">
        <stop offset="0%" stop-color="#C8F774"/>
        <stop offset="42%" stop-color="#4DB83B"/>
        <stop offset="100%" stop-color="#14632B"/>
      </radialGradient>
    </defs>
    <circle cx="10" cy="7.5" r="3.4" fill="#1C8CE6"/>
    <circle cx="5" cy="12.8" r="2.3" fill="#FFD124"/>
    <circle cx="15.5" cy="5" r="1.9" fill="#FF7B1A"/>
    <circle cx="22" cy="22" r="16.5" fill="url(#l)"/>
    <polygon points="29.5,9.5 31,12.8 34.6,13.1 31.8,15.4 32.6,18.9 29.5,17 26.4,18.9 27.2,15.4 24.4,13.1 28,12.8" fill="#FFFBE0" fill-opacity="0.82"/>
    <text x="16.5" y="28" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="17.5" fill="#fff">5</text>
    <text x="28.8" y="27.8" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="10" fill="#F2FFE8">35</text>
  </svg>`,
};

export const FULL_SVG: Record<GameCode, string> = {
  power655: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 132 56">
    <defs>
      <linearGradient id="pg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#FCE49C"/>
        <stop offset="48%" stop-color="#DDA235"/>
        <stop offset="100%" stop-color="#8F5707"/>
      </linearGradient>
      <radialGradient id="pc" cx="50%" cy="40%" r="55%">
        <stop offset="0%" stop-color="#F25A29"/>
        <stop offset="100%" stop-color="#8E1609"/>
      </radialGradient>
    </defs>
    <circle cx="66" cy="28" r="25.5" fill="url(#pg)" stroke="#754504" stroke-width="1.4"/>
    <circle cx="66" cy="28" r="18.5" fill="url(#pc)" stroke="#FCE397" stroke-width="1.1"/>
    <rect x="11" y="18.5" width="110" height="17" rx="3" fill="url(#pg)" stroke="#754504" stroke-width="1.3"/>
    <rect x="13.2" y="20.5" width="105.6" height="13" rx="1.8" fill="none" stroke="#FFF2BE" stroke-width="0.8"/>
    <text x="66" y="31.3" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="14.5" fill="#8C180B" stroke="#FFF4C7" stroke-width="0.45" letter-spacing="0.6">POWER</text>
    <text x="66" y="48.2" text-anchor="middle" font-family="Georgia,system-ui,serif" font-style="italic" font-weight="900" font-size="13.5" fill="#FFF8D9" stroke="#683B03" stroke-width="0.6">6/55</text>
  </svg>`,

  mega645: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 148 56">
    <defs>
      <radialGradient id="mr" cx="32%" cy="26%" r="72%">
        <stop offset="0%" stop-color="#FF8282"/>
        <stop offset="40%" stop-color="#DF1B23"/>
        <stop offset="100%" stop-color="#7A060E"/>
      </radialGradient>
    </defs>
    <circle cx="91" cy="11" r="6" fill="#FF8418"/>
    <circle cx="79" cy="18.5" r="4.2" fill="#FFD426"/>
    <circle cx="69.5" cy="15.5" r="3" fill="#63D438"/>
    <circle cx="67.5" cy="21.5" r="2" fill="#20A4E8"/>
    <text x="6" y="36" font-family="Arial Black,system-ui,sans-serif" font-style="italic" font-weight="900" font-size="24" fill="#B5121B" letter-spacing="-0.6">Mega</text>
    <text x="12" y="46.5" font-family="system-ui,sans-serif" font-style="italic" font-weight="700" font-size="6.8" fill="#B5121B">XỔ SỐ TỰ CHỌN</text>
    <circle cx="114" cy="31" r="20.5" fill="url(#mr)"/>
    <ellipse cx="107" cy="20.5" rx="7.5" ry="3.8" transform="rotate(-24 107 20.5)" fill="#fff" fill-opacity="0.34"/>
    <text x="106.5" y="39" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="23" fill="#fff">6</text>
    <text x="123" y="38.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="12.5" fill="#FFEAEA">45</text>
  </svg>`,

  bingo18: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 148 56">
    <defs>
      <radialGradient id="bo" cx="34%" cy="26%" r="72%">
        <stop offset="0%" stop-color="#FFD488"/>
        <stop offset="42%" stop-color="#FF7B12"/>
        <stop offset="100%" stop-color="#C23C00"/>
      </radialGradient>
    </defs>
    <path d="M10 38 C28 50, 78 48, 126 28 C92 42, 42 43, 16 32 Z" fill="#FFD422"/>
    <circle cx="88" cy="11.5" r="2.8" fill="#63D438"/>
    <circle cx="94" cy="43.5" r="3.4" fill="#C91822"/>
    <circle cx="24" cy="46.5" r="2.6" fill="#209CE8"/>
    <g transform="rotate(-8 52 32)">
      <text x="8" y="36" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="22" fill="#1687D9">B</text>
      <text x="25" y="36" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="22" fill="#1CA64C">I</text>
      <text x="35" y="36" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="22" fill="#62B62F">N</text>
      <text x="53" y="36" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="22" fill="#E87D14">G</text>
      <text x="71" y="36" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="22" fill="#6E267B">O</text>
    </g>
    <circle cx="115" cy="24.5" r="19.5" fill="url(#bo)"/>
    <polygon points="127,13 128.8,17 133,17.4 129.8,20.1 130.7,24.2 127,22 123.3,24.2 124.2,20.1 121,17.4 125.2,17" fill="#FFF4B8" fill-opacity="0.78"/>
    <text x="114" y="32" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="20.5" fill="#fff">18</text>
    <text x="64" y="51" text-anchor="middle" font-family="system-ui,sans-serif" font-style="italic" font-weight="700" font-size="6.8" fill="#D94E14">XỔ SỐ TỰ CHỌN</text>
  </svg>`,

  max3d: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 56">
    <defs>
      <radialGradient id="m3" cx="32%" cy="26%" r="72%">
        <stop offset="0%" stop-color="#FF9ED4"/>
        <stop offset="42%" stop-color="#E61B86"/>
        <stop offset="100%" stop-color="#8A064A"/>
      </radialGradient>
    </defs>
    <circle cx="84" cy="11.5" r="6.5" fill="#FF7914"/>
    <circle cx="71" cy="20" r="4.6" fill="#1C92E6"/>
    <circle cx="61.5" cy="16.5" r="3" fill="#68D235"/>
    <circle cx="58" cy="22" r="2.2" fill="#FFD324"/>
    <text x="6" y="38" font-family="Arial Black,system-ui,sans-serif" font-style="italic" font-weight="900" font-size="25" fill="#D8167D" letter-spacing="-0.5">Max</text>
    <text x="8" y="48" font-family="system-ui,sans-serif" font-style="italic" font-weight="700" font-size="6.8" fill="#B8126A">XỔ SỐ TỰ CHỌN</text>
    <circle cx="110" cy="31.5" r="20.5" fill="url(#m3)"/>
    <ellipse cx="103" cy="21" rx="7.5" ry="3.8" transform="rotate(-24 103 21)" fill="#fff" fill-opacity="0.32"/>
    <text x="103.5" y="39.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="22" fill="#fff">3</text>
    <text x="118.5" y="39" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="14.5" fill="#FFEAF5">D</text>
  </svg>`,

  max3dplus: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 148 56">
    <defs>
      <radialGradient id="m3p" cx="32%" cy="26%" r="72%">
        <stop offset="0%" stop-color="#FF9ED4"/>
        <stop offset="42%" stop-color="#E61B86"/>
        <stop offset="100%" stop-color="#8A064A"/>
      </radialGradient>
    </defs>
    <circle cx="84" cy="11.5" r="6.5" fill="#FF7914"/>
    <circle cx="71" cy="20" r="4.6" fill="#1C92E6"/>
    <circle cx="61.5" cy="16.5" r="3" fill="#68D235"/>
    <text x="6" y="38" font-family="Arial Black,system-ui,sans-serif" font-style="italic" font-weight="900" font-size="25" fill="#D8167D" letter-spacing="-0.5">Max</text>
    <text x="8" y="48" font-family="system-ui,sans-serif" font-style="italic" font-weight="700" font-size="6.8" fill="#B8126A">XỔ SỐ TỰ CHỌN</text>
    <circle cx="112" cy="31.5" r="20.5" fill="url(#m3p)"/>
    <text x="103.5" y="39.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="20.5" fill="#fff">3</text>
    <text x="117" y="39" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="13.5" fill="#FFEAF5">D</text>
    <text x="126.5" y="27" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="12" fill="#FFE97D">+</text>
  </svg>`,

  max3dpro: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 148 56">
    <defs>
      <radialGradient id="mp3" cx="32%" cy="25%" r="74%">
        <stop offset="0%" stop-color="#B058A8"/>
        <stop offset="42%" stop-color="#5B1458"/>
        <stop offset="100%" stop-color="#210323"/>
      </radialGradient>
    </defs>
    <circle cx="84" cy="11" r="6.5" fill="#FF7914"/>
    <circle cx="71" cy="19.5" r="4.6" fill="#1C92E6"/>
    <circle cx="61.5" cy="16" r="3" fill="#68D235"/>
    <circle cx="57.5" cy="21.5" r="2.2" fill="#FFD324"/>
    <text x="6" y="37" font-family="Arial Black,system-ui,sans-serif" font-style="italic" font-weight="900" font-size="25" fill="#D8167D" letter-spacing="-0.5">Max</text>
    <text x="8" y="47" font-family="system-ui,sans-serif" font-style="italic" font-weight="700" font-size="6.8" fill="#8E1A75">XỔ SỐ TỰ CHỌN</text>
    <circle cx="112" cy="31" r="21" fill="url(#mp3)" stroke="#DBAAD9" stroke-width="1"/>
    <polygon points="119,12.5 121.4,17.8 127.2,18.4 122.8,22 124,27.6 119,24.6 114,27.6 115.2,22 110.8,18.4 116.6,17.8" fill="#E8BFE9" fill-opacity="0.72"/>
    <text x="105.5" y="34.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="19" fill="#fff">3</text>
    <text x="119.5" y="34.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="13.5" fill="#F9E3FA">D</text>
    <text x="112.5" y="45.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="8.6" fill="#FFE0F5" letter-spacing="0.6">PRO</text>
  </svg>`,

  lotto535: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 148 56">
    <defs>
      <radialGradient id="lg" cx="32%" cy="26%" r="72%">
        <stop offset="0%" stop-color="#CAF878"/>
        <stop offset="42%" stop-color="#4CB73B"/>
        <stop offset="100%" stop-color="#14622A"/>
      </radialGradient>
    </defs>
    <circle cx="96" cy="11.5" r="6" fill="#1C8CE6"/>
    <circle cx="85" cy="19" r="4" fill="#FFD124"/>
    <circle cx="77" cy="15.5" r="2.8" fill="#FF7B1A"/>
    <circle cx="74.5" cy="21" r="2" fill="#D92323"/>
    <text x="5" y="38" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="24.5" fill="#1D8A3B" letter-spacing="-0.6">Lotto</text>
    <text x="6" y="48" font-family="system-ui,sans-serif" font-style="italic" font-weight="700" font-size="6.2" fill="#1D8A3B">MỞ THƯỞNG 2 LẦN/NGÀY</text>
    <circle cx="116" cy="31.5" r="20" fill="url(#lg)"/>
    <polygon points="124,15.5 126,19.8 130.5,20.2 127,23.2 128,27.6 124,25.2 120,27.6 121,23.2 117.5,20.2 122,19.8" fill="#FFFCE2" fill-opacity="0.82"/>
    <text x="109" y="39.5" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="22" fill="#fff">5</text>
    <text x="124.5" y="39" text-anchor="middle" font-family="Arial Black,system-ui,sans-serif" font-weight="900" font-size="12.2" fill="#F2FFE8">35</text>
  </svg>`,
};

export const GAME_BADGE_URI: Record<GameCode, string> = {
  power655: encodeSvg(BADGE_SVG.power655),
  mega645: encodeSvg(BADGE_SVG.mega645),
  bingo18: encodeSvg(BADGE_SVG.bingo18),
  max3d: encodeSvg(BADGE_SVG.max3d),
  max3dplus: encodeSvg(BADGE_SVG.max3dplus),
  max3dpro: encodeSvg(BADGE_SVG.max3dpro),
  lotto535: encodeSvg(BADGE_SVG.lotto535),
};

export const GAME_FULL_URI: Record<GameCode, string> = {
  power655: encodeSvg(FULL_SVG.power655),
  mega645: encodeSvg(FULL_SVG.mega645),
  bingo18: encodeSvg(FULL_SVG.bingo18),
  max3d: encodeSvg(FULL_SVG.max3d),
  max3dplus: encodeSvg(FULL_SVG.max3dplus),
  max3dpro: encodeSvg(FULL_SVG.max3dpro),
  lotto535: encodeSvg(FULL_SVG.lotto535),
};

/** CSS custom properties injecting each game's 3D emblem badge onto `[data-game]` scopes. */
export const GAME_BADGE_CSS = (Object.keys(GAME_BADGE_URI) as GameCode[])
  .map((g) => `[data-game="${g}"]{--game-badge:url("${GAME_BADGE_URI[g]}")}`)
  .join('');
