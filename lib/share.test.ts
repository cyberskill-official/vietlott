// Unit tests for canvas theme styling, font formatting, and share export helpers.

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canvasFont,
  DEFAULT_CANVAS_THEME,
  DEFAULT_SHARE_FALLBACK_MSG,
  downloadBlob,
  formatCanvasFont,
  getCanvasFont,
  getCanvasTheme,
  getCssVar,
  NO_BLOB_ERROR,
  shareImage,
} from './share.ts';

test('canvasFont: generates standardized font strings with default and custom weights', () => {
  assert.equal(
    canvasFont(32),
    '400 32px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  );
  assert.equal(
    canvasFont(40, 600),
    '600 40px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  );
  assert.equal(
    canvasFont(78, 800),
    '800 78px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  );
  assert.equal(
    canvasFont(56, '700'),
    '700 56px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  );
  assert.equal(getCanvasFont(32), canvasFont(32));
  assert.equal(formatCanvasFont(40, 600), canvasFont(40, 600));
});

test('getCanvasTheme & getCssVar: safely fall back when window/document are absent', () => {
  const theme = getCanvasTheme();
  assert.deepEqual(theme, DEFAULT_CANVAS_THEME);

  const cssVar = getCssVar('--color-accent', '#123456');
  assert.equal(cssVar, '#123456');
});

test('getCanvasTheme & getCssVar: resolve tokens from getComputedStyle when present', () => {
  const originalWindow = (globalThis as unknown as { window?: unknown }).window;
  const originalDoc = (globalThis as unknown as { document?: unknown })
    .document;

  try {
    const mockVariables: Record<string, string> = {
      '--color-paper': 'rgb(240, 240, 240) ',
      '--color-card': 'rgb(255, 255, 255)',
      '--color-ink': '#000000',
      '--color-muted': '#888888',
      '--color-success': '#00aa00',
      '--color-warn': '#ffaa00',
      '--color-accent': '#112233',
    };

    const mockRoot = { nodeType: 1 };
    (globalThis as unknown as { window: unknown }).window = {
      getComputedStyle: (_el: unknown) => ({
        getPropertyValue: (name: string) => mockVariables[name] ?? '',
      }),
    };
    (globalThis as unknown as { document: unknown }).document = {
      documentElement: mockRoot,
    };

    const theme = getCanvasTheme();
    assert.equal(theme.paper, 'rgb(240, 240, 240)');
    assert.equal(theme.card, 'rgb(255, 255, 255)');
    assert.equal(theme.ink, '#000000');
    assert.equal(theme.muted, '#888888');
    assert.equal(theme.success, '#00aa00');
    assert.equal(theme.warn, '#ffaa00');
    assert.equal(theme.accent, '#112233');

    assert.equal(getCssVar('--color-accent', '#fallback'), '#112233');
    assert.equal(getCssVar('--missing-var', '#fallback'), '#fallback');
  } finally {
    if (originalWindow !== undefined) {
      (globalThis as unknown as { window: unknown }).window = originalWindow;
    } else {
      delete (globalThis as unknown as { window?: unknown }).window;
    }
    if (originalDoc !== undefined) {
      (globalThis as unknown as { document: unknown }).document = originalDoc;
    } else {
      delete (globalThis as unknown as { document?: unknown }).document;
    }
  }
});

test('downloadBlob: creates anchor, triggers click, and revokes object URL', async () => {
  const originalDoc = (globalThis as unknown as { document?: unknown })
    .document;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;

  let clicked = false;
  let downloadedFileName = '';
  let generatedUrl = '';
  let revokedUrl = '';

  try {
    URL.createObjectURL = (_blob: Blob) => {
      generatedUrl = 'blob:http://localhost/mock-blob-uuid';
      return generatedUrl;
    };
    URL.revokeObjectURL = (url: string) => {
      revokedUrl = url;
    };

    const mockAnchor = {
      href: '',
      download: '',
      click() {
        clicked = true;
        downloadedFileName = this.download;
      },
    };

    (globalThis as unknown as { document: unknown }).document = {
      createElement(tag: string) {
        if (tag === 'a') return mockAnchor;
        throw new Error(`Unexpected element tag: ${tag}`);
      },
    };

    const blob = new Blob(['test content'], { type: 'image/png' });
    downloadBlob(blob, 'test-download.png');

    assert.equal(clicked, true);
    assert.equal(downloadedFileName, 'test-download.png');
    assert.equal(mockAnchor.href, generatedUrl);

    // Wait for setTimeout URL revocation
    await new Promise((resolve) => setTimeout(resolve, 1100));
    assert.equal(revokedUrl, generatedUrl);
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    if (originalDoc !== undefined) {
      (globalThis as unknown as { document: unknown }).document = originalDoc;
    } else {
      delete (globalThis as unknown as { document?: unknown }).document;
    }
  }
});

test('shareImage: returns error when blob is null', async () => {
  const res = await shareImage(null, 'ticket.png', 'Ticket Title');
  assert.equal(res, NO_BLOB_ERROR);

  const resObj = await shareImage({
    blob: null,
    fileName: 'ticket.png',
    title: 'Ticket Title',
  });
  assert.equal(resObj, NO_BLOB_ERROR);
});

test('shareImage: completes successfully via navigator.share and returns empty string', async () => {
  const originalCanShare = navigator.canShare;
  const originalShare = navigator.share;

  let sharedData: unknown = null;
  let canShareChecked = false;

  try {
    Object.defineProperty(navigator, 'canShare', {
      value: (data: unknown) => {
        canShareChecked = true;
        return Boolean(data);
      },
      configurable: true,
      writable: true,
    });

    Object.defineProperty(navigator, 'share', {
      value: async (data: unknown) => {
        sharedData = data;
      },
      configurable: true,
      writable: true,
    });

    const blob = new Blob(['image data'], { type: 'image/png' });
    const result = await shareImage(blob, 'my-card.png', 'My Card');

    assert.equal(result, '');
    assert.equal(canShareChecked, true);
    assert.ok(sharedData);
    assert.equal((sharedData as { title: string }).title, 'My Card');
  } finally {
    if (originalCanShare !== undefined) {
      Object.defineProperty(navigator, 'canShare', {
        value: originalCanShare,
        configurable: true,
        writable: true,
      });
    } else {
      // @ts-expect-error cleanup
      delete navigator.canShare;
    }
    if (originalShare !== undefined) {
      Object.defineProperty(navigator, 'share', {
        value: originalShare,
        configurable: true,
        writable: true,
      });
    } else {
      // @ts-expect-error cleanup
      delete navigator.share;
    }
  }
});

test('shareImage: handles AbortError silently (user dismissed share sheet) and returns empty string without downloading', async () => {
  const originalCanShare = navigator.canShare;
  const originalShare = navigator.share;
  const originalDoc = (globalThis as unknown as { document?: unknown })
    .document;

  let downloadAttempted = false;

  try {
    Object.defineProperty(navigator, 'canShare', {
      value: () => true,
      configurable: true,
      writable: true,
    });

    Object.defineProperty(navigator, 'share', {
      value: async () => {
        const err = new Error('Share canceled by user');
        err.name = 'AbortError';
        throw err;
      },
      configurable: true,
      writable: true,
    });

    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => {
        downloadAttempted = true;
        return { click: () => {}, href: '', download: '' };
      },
    };

    const blob = new Blob(['image data'], { type: 'image/png' });
    const result = await shareImage(
      blob,
      'cancel-test.png',
      'Cancel Test',
      'Fallback message',
    );

    assert.equal(result, '');
    assert.equal(downloadAttempted, false);
  } finally {
    if (originalCanShare !== undefined) {
      Object.defineProperty(navigator, 'canShare', {
        value: originalCanShare,
        configurable: true,
        writable: true,
      });
    } else {
      // @ts-expect-error cleanup
      delete navigator.canShare;
    }
    if (originalShare !== undefined) {
      Object.defineProperty(navigator, 'share', {
        value: originalShare,
        configurable: true,
        writable: true,
      });
    } else {
      // @ts-expect-error cleanup
      delete navigator.share;
    }
    if (originalDoc !== undefined) {
      (globalThis as unknown as { document: unknown }).document = originalDoc;
    } else {
      delete (globalThis as unknown as { document?: unknown }).document;
    }
  }
});

test('shareImage: falls back to download when navigator.share throws non-AbortError', async () => {
  const originalCanShare = navigator.canShare;
  const originalShare = navigator.share;
  const originalDoc = (globalThis as unknown as { document?: unknown })
    .document;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;

  let downloaded = false;
  let downloadedFileName = '';

  try {
    URL.createObjectURL = () => 'blob:test-share-error';
    URL.revokeObjectURL = () => {};

    Object.defineProperty(navigator, 'canShare', {
      value: () => true,
      configurable: true,
      writable: true,
    });

    Object.defineProperty(navigator, 'share', {
      value: async () => {
        const err = new Error('Permission denied');
        err.name = 'NotAllowedError';
        throw err;
      },
      configurable: true,
      writable: true,
    });

    (globalThis as unknown as { document: unknown }).document = {
      createElement: (tag: string) => {
        if (tag === 'a') {
          return {
            href: '',
            download: '',
            click() {
              downloaded = true;
              downloadedFileName = this.download;
            },
          };
        }
        throw new Error(`Unexpected tag: ${tag}`);
      },
    };

    const blob = new Blob(['image data'], { type: 'image/png' });
    const fallbackMsg = 'Custom fallback message.';
    const result = await shareImage(
      blob,
      'fallback-test.png',
      'Fallback Test',
      fallbackMsg,
    );

    assert.equal(downloaded, true);
    assert.equal(downloadedFileName, 'fallback-test.png');
    assert.equal(result, fallbackMsg);
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    if (originalCanShare !== undefined) {
      Object.defineProperty(navigator, 'canShare', {
        value: originalCanShare,
        configurable: true,
        writable: true,
      });
    } else {
      // @ts-expect-error cleanup
      delete navigator.canShare;
    }
    if (originalShare !== undefined) {
      Object.defineProperty(navigator, 'share', {
        value: originalShare,
        configurable: true,
        writable: true,
      });
    } else {
      // @ts-expect-error cleanup
      delete navigator.share;
    }
    if (originalDoc !== undefined) {
      (globalThis as unknown as { document: unknown }).document = originalDoc;
    } else {
      delete (globalThis as unknown as { document?: unknown }).document;
    }
  }
});

test('shareImage: falls back to download when Web Share is unsupported or canShare is false', async () => {
  const originalCanShare = navigator.canShare;
  const originalDoc = (globalThis as unknown as { document?: unknown })
    .document;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;

  let downloaded = false;

  try {
    URL.createObjectURL = () => 'blob:test-no-webshare';
    URL.revokeObjectURL = () => {};

    Object.defineProperty(navigator, 'canShare', {
      value: () => false,
      configurable: true,
      writable: true,
    });

    (globalThis as unknown as { document: unknown }).document = {
      createElement: (tag: string) => {
        if (tag === 'a') {
          return {
            href: '',
            download: '',
            click() {
              downloaded = true;
            },
          };
        }
        throw new Error(`Unexpected tag: ${tag}`);
      },
    };

    const blob = new Blob(['image data'], { type: 'image/png' });
    const result = await shareImage({
      blob,
      fileName: 'no-share.png',
      title: 'No Share',
    });

    assert.equal(downloaded, true);
    assert.equal(result, DEFAULT_SHARE_FALLBACK_MSG);
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    if (originalCanShare !== undefined) {
      Object.defineProperty(navigator, 'canShare', {
        value: originalCanShare,
        configurable: true,
        writable: true,
      });
    } else {
      // @ts-expect-error cleanup
      delete navigator.canShare;
    }
    if (originalDoc !== undefined) {
      (globalThis as unknown as { document: unknown }).document = originalDoc;
    } else {
      delete (globalThis as unknown as { document?: unknown }).document;
    }
  }
});
