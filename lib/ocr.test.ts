import assert from 'node:assert/strict';
import test from 'node:test';

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'x';

const {
  binarizeGrayscale,
  classifyGlyph,
  enhanceThermalContrast,
  extractTicketFromOcrText,
  getDefaultGlyphTemplates,
  recognizeBinaryImage,
  rgbaToGrayscale,
  rotateGrayImage,
  scanGrayImage,
} = await import('./ocr.ts');

/** Renders uppercase ASCII strings onto a synthetic RGBA bitmap using the 16x24 default glyph templates. */
function renderSyntheticTextRgba(
  lines: string[],
  opts?: { darkMode?: boolean; scale?: number },
): { rgba: Uint8ClampedArray; width: number; height: number } {
  const templates = getDefaultGlyphTemplates();
  const byChar = new Map(templates.map((t) => [t.char, t]));
  const scale = opts?.scale ?? 2;
  const charW = 16 * scale;
  const charH = 24 * scale;
  const charGap = 4 * scale;
  const spaceGap = 14 * scale;
  const lineGap = 14 * scale;
  const pad = 20 * scale;

  const maxChars = Math.max(...lines.map((l) => l.length), 1);
  const width = pad * 2 + maxChars * (charW + charGap);
  const height = pad * 2 + lines.length * (charH + lineGap);

  const bg = opts?.darkMode ? 22 : 248;
  const fg = opts?.darkMode ? 240 : 18;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    rgba[p] = bg;
    rgba[p + 1] = bg;
    rgba[p + 2] = bg;
    rgba[p + 3] = 255;
  }

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    let curX = pad;
    const baseY = pad + li * (charH + lineGap);
    for (const ch of line) {
      if (ch === ' ') {
        curX += spaceGap;
        continue;
      }
      const tmpl = byChar.get(ch.toUpperCase());
      if (!tmpl) {
        curX += charW + charGap;
        continue;
      }
      for (let ty = 0; ty < 24; ty++) {
        for (let tx = 0; tx < 16; tx++) {
          if (!tmpl.bitmap[ty * 16 + tx]) continue;
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              const x = curX + tx * scale + sx;
              const y = baseY + ty * scale + sy;
              if (x >= width || y >= height) continue;
              const p = (y * width + x) * 4;
              rgba[p] = fg;
              rgba[p + 1] = fg;
              rgba[p + 2] = fg;
            }
          }
        }
      }
      curX += charW + charGap;
    }
  }

  return { rgba, width, height };
}

test('rgbaToGrayscale and binarizeGrayscale handle light paper and dark-mode UI screenshots', () => {
  const light = renderSyntheticTextRgba(['POWER 6/55', '03 14 22 31 44 52']);
  const grayLight = rgbaToGrayscale(light.rgba, light.width, light.height);
  const binLight = binarizeGrayscale(grayLight);
  const recLight = recognizeBinaryImage(binLight);
  assert.ok(
    recLight.confidence > 0.75,
    `expected high light confidence, got ${recLight.confidence}`,
  );
  const parsedLight = extractTicketFromOcrText(recLight.text);
  assert.equal(parsedLight.game, 'power655');
  assert.equal(parsedLight.picks.length, 1);
  assert.equal(parsedLight.inputText, '03 14 22 31 44 52');

  const dark = renderSyntheticTextRgba(['LOTTO 5/35', '02 09 17 25 33 / 08'], {
    darkMode: true,
  });
  const grayDark = rgbaToGrayscale(dark.rgba, dark.width, dark.height);
  const binDark = binarizeGrayscale(grayDark);
  const recDark = recognizeBinaryImage(binDark);
  assert.ok(
    recDark.confidence > 0.75,
    `expected high dark confidence, got ${recDark.confidence}`,
  );
  const parsedDark = extractTicketFromOcrText(recDark.text);
  assert.equal(parsedDark.game, 'lotto535');
  assert.equal(parsedDark.picks.length, 1);
  assert.equal(parsedDark.inputText, '02 09 17 25 33 ĐB 08');
});

test('getDefaultGlyphTemplates self-classifies every glyph in the bank', () => {
  const templates = getDefaultGlyphTemplates();
  for (const t of templates) {
    const pred = classifyGlyph(t, templates);
    assert.equal(
      pred.char,
      t.char,
      `Expected template '${t.char}' to self-classify, got '${pred.char}'`,
    );
  }
});

test('recognizeBinaryImage + extractTicketFromOcrText extracts Max 3D+ and SMS metadata', () => {
  const sms = renderSyntheticTextRgba([
    'MAX 3D+',
    'KY #00825 13/11/2026',
    'A: 123 456',
    'B: 789 012',
    '20000D',
  ]);
  const bin = binarizeGrayscale(
    rgbaToGrayscale(sms.rgba, sms.width, sms.height),
  );
  const rec = recognizeBinaryImage(bin);
  const parsed = extractTicketFromOcrText(rec.text);
  assert.equal(parsed.game, 'max3dplus');
  assert.equal(parsed.drawId, 825);
  assert.deepEqual(parsed.drawDate, { date: '2026-11-13' });
  assert.equal(parsed.stake, 20000);
  assert.equal(parsed.picks.length, 2);
  assert.equal(parsed.inputText, '123 456 ; 789 012');
});

test('extractTicketFromOcrText repairs common OCR digit confusables in ball tokens', () => {
  const noisy = [
    'Power 6/55 Kỳ #01340 Ngày 14/11/2026',
    'A: O5 I4 22 3I 44 S2',
    'B: 06 11 19 28 3B 49',
  ].join('\n');
  const out = extractTicketFromOcrText(noisy);
  assert.equal(out.game, 'power655');
  assert.equal(out.drawId, 1340);
  assert.deepEqual(out.drawDate, { date: '2026-11-14' });
  assert.equal(out.inputText, '05 14 22 31 44 52 ; 06 11 19 28 38 49');
});

test('deskew + shadow-resilient binarization reads tilted physical paper tickets', () => {
  const base = renderSyntheticTextRgba(
    [
      'POWER 6/55',
      'KY #01342 15/11/2026',
      'A: 04 15 23 34 45 54',
      'B: 07 12 29 38 41 51',
    ],
    { scale: 2 },
  );
  // Rotate +6 deg around center and apply a strong diagonal hand-shadow gradient (242 -> 98)
  const w = base.width;
  const h = base.height + 80;
  const skewed = new Uint8ClampedArray(w * h * 4);
  const rad = (-6 * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = w / 2;
  const cy = h / 2;
  const srcCy = base.height / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const rx = x - cx;
      const ry = y - cy;
      const sx = Math.round(rx * cos - ry * sin + cx);
      const sy = Math.round(rx * sin + ry * cos + srcCy);
      const isInk =
        sx >= 0 &&
        sx < base.width &&
        sy >= 0 &&
        sy < base.height &&
        base.rgba[(sy * base.width + sx) * 4] < 120;
      const paperL = Math.round(242 - ((x + y) / (w + h)) * 144);
      const lum = isInk ? Math.max(12, paperL - 62) : paperL;
      const p = (y * w + x) * 4;
      skewed[p] = lum;
      skewed[p + 1] = lum;
      skewed[p + 2] = lum;
      skewed[p + 3] = 255;
    }
  }

  const bin = binarizeGrayscale(rgbaToGrayscale(skewed, w, h));
  const rec = recognizeBinaryImage(bin);
  const parsed = extractTicketFromOcrText(rec.text);
  assert.equal(parsed.game, 'power655');
  assert.equal(parsed.drawId, 1342);
  assert.deepEqual(parsed.drawDate, { date: '2026-11-15' });
  assert.equal(parsed.inputText, '04 15 23 34 45 54 ; 07 12 29 38 41 51');
});

test('bridgeThermalDots recovers dot-matrix perforated thermal printer digits', () => {
  const base = renderSyntheticTextRgba(
    ['MEGA 6/45', 'A: 03 11 19 26 35 42', 'B: 06 14 21 28 33 45'],
    { scale: 2 },
  );
  // Punch periodic 1px horizontal/vertical perforations in ink strokes like low-DPI thermal heads
  const dotMatrix = new Uint8ClampedArray(base.rgba);
  for (let y = 0; y < base.height; y++) {
    for (let x = 0; x < base.width; x++) {
      const p = (y * base.width + x) * 4;
      if (dotMatrix[p] < 120 && y % 3 === 1 && x % 2 === 1) {
        dotMatrix[p] = 235;
        dotMatrix[p + 1] = 235;
        dotMatrix[p + 2] = 235;
      }
    }
  }
  const bin = binarizeGrayscale(
    rgbaToGrayscale(dotMatrix, base.width, base.height),
  );
  const rec = recognizeBinaryImage(bin);
  const parsed = extractTicketFromOcrText(rec.text);
  assert.equal(parsed.game, 'mega645');
  assert.equal(parsed.inputText, '03 11 19 26 35 42 ; 06 14 21 28 33 45');
});

test('rotateGrayImage & scanGrayImage auto-orient 90/180/270-degree rotated tickets', () => {
  const power = renderSyntheticTextRgba(
    ['POWER 6/55', 'KY #01342 15/11/2026', 'A: 04 15 23 34 45 54'],
    { scale: 2 },
  );
  const gray0 = rgbaToGrayscale(power.rgba, power.width, power.height);

  // Dimension + pixel-for-pixel round-trips
  const g90 = rotateGrayImage(gray0, 90);
  assert.equal(g90.width, gray0.height);
  assert.equal(g90.height, gray0.width);
  const g360 = rotateGrayImage(
    rotateGrayImage(rotateGrayImage(g90, 90), 90),
    90,
  );
  assert.equal(g360.width, gray0.width);
  assert.equal(g360.height, gray0.height);
  assert.deepEqual(g360.data, gray0.data);

  const g180 = rotateGrayImage(gray0, 180);
  assert.deepEqual(rotateGrayImage(g180, 180).data, gray0.data);

  // Auto-orient a 90°-clockwise rotated POWER 6/55 ticket (corrected by 270°)
  const resFrom90 = scanGrayImage(g90);
  assert.equal(resFrom90.game, 'power655');
  assert.equal(resFrom90.drawId, 1342);
  assert.deepEqual(resFrom90.drawDate, { date: '2026-11-15' });
  assert.equal(resFrom90.inputText, '04 15 23 34 45 54');
  assert.equal(resFrom90.rotation, 270);

  // Explicit rotation=270 with autoRotate=false decodes the 90°-rotated image directly
  const manual270 = scanGrayImage(g90, { rotation: 270, autoRotate: false });
  assert.equal(manual270.rotation, 270);
  assert.equal(manual270.inputText, '04 15 23 34 45 54');

  // Auto-orient a 180°-rotated LOTTO 5/35 ticket
  const lotto = renderSyntheticTextRgba(
    ['LOTTO 5/35', 'A: 02 09 17 25 33 / 08'],
    { scale: 2 },
  );
  const lotto180 = rotateGrayImage(
    rgbaToGrayscale(lotto.rgba, lotto.width, lotto.height),
    180,
  );
  const resFrom180 = scanGrayImage(lotto180);
  assert.equal(resFrom180.game, 'lotto535');
  assert.equal(resFrom180.inputText, '02 09 17 25 33 ĐB 08');
  assert.equal(resFrom180.rotation, 180);
});

test('extractTicketFromOcrText parses multi-draw counts and Vé Bao 7+ lines', () => {
  const multiDraw = extractTicketFromOcrText(
    'POWER 6/55\nKY #01200-#01203\nA: 04 15 23 34 45 54',
  );
  assert.equal(multiDraw.game, 'power655');
  assert.equal(multiDraw.drawId, 1200);
  assert.equal(multiDraw.drawCount, 4);
  assert.equal(multiDraw.inputText, '04 15 23 34 45 54');

  const bao7 = extractTicketFromOcrText(
    'MEGA 6/45\nBAO 7\n03 11 19 26 35 42 45',
  );
  assert.equal(bao7.game, 'mega645');
  assert.equal(bao7.drawCount, 1);
  assert.equal(bao7.inputText, '03 11 19 26 35 42 45');
});

test('enhanceThermalContrast stretches dynamic range of low-contrast washed-out thermal receipt', () => {
  // Create a low contrast image where ink is 160 and paper is 190 (delta only 30 levels)
  const w = 100;
  const h = 100;
  const data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) {
    data[i] = i % 10 === 0 ? 160 : 190;
  }

  const enhanced = enhanceThermalContrast({ width: w, height: h, data });
  assert.equal(enhanced.width, w);
  assert.equal(enhanced.height, h);

  // Dynamic range should now span roughly 0 to 255
  let min = 255;
  let max = 0;
  for (let i = 0; i < enhanced.data.length; i++) {
    const v = enhanced.data[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  assert.equal(min, 0);
  assert.equal(max, 255);
});

test('enhanceThermalContrast handles uniform pure white or black image without NaN', () => {
  // Uniform black image
  const blackData = new Uint8Array(50 * 50).fill(0);
  const enhancedBlack = enhanceThermalContrast({
    width: 50,
    height: 50,
    data: blackData,
  });
  for (let i = 0; i < enhancedBlack.data.length; i++) {
    assert.equal(Number.isNaN(enhancedBlack.data[i]), false);
    assert.equal(enhancedBlack.data[i], 0);
  }

  // Uniform white image
  const whiteData = new Uint8Array(50 * 50).fill(255);
  const enhancedWhite = enhanceThermalContrast({
    width: 50,
    height: 50,
    data: whiteData,
  });
  for (let i = 0; i < enhancedWhite.data.length; i++) {
    assert.equal(Number.isNaN(enhancedWhite.data[i]), false);
    assert.equal(enhancedWhite.data[i], 255);
  }
});

test('enhanceThermalContrast integrates into scanGrayImage to decode washed-out faint thermal tickets', () => {
  // Render a faint ticket where text is low-contrast (washed-out POS thermal print)
  const syn = renderSyntheticTextRgba(
    ['POWER 6/55', 'KY #01342 15/11/2026', 'A: 04 15 23 34 45 54'],
    { scale: 2 },
  );
  const gray = rgbaToGrayscale(syn.rgba, syn.width, syn.height);

  // Wash out the contrast: compress pixel values into a narrow high-luminance band [140, 200]
  const faintData = new Uint8Array(gray.data.length);
  for (let i = 0; i < gray.data.length; i++) {
    const normalized = gray.data[i] / 255; // 0 (ink) to 1 (paper)
    faintData[i] = Math.round(140 + normalized * 60); // ink ≈ 144, paper ≈ 198
  }

  const faintGray = { width: gray.width, height: gray.height, data: faintData };
  const scan = scanGrayImage(faintGray);
  assert.equal(scan.game, 'power655');
  assert.equal(scan.inputText, '04 15 23 34 45 54');
  assert.equal(scan.picks.length, 1);
});
