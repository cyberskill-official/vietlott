// Shared canvas theme resolution and Web Share / export helpers.

export interface CanvasTheme {
  paper: string;
  card: string;
  ink: string;
  muted: string;
  success: string;
  warn: string;
  accent: string;
}

export const DEFAULT_CANVAS_THEME: CanvasTheme = {
  paper: '#f7f4ee',
  card: '#ffffff',
  ink: '#1b1b1f',
  muted: '#6b6b75',
  success: '#1f7a4c',
  warn: '#c47600',
  accent: '#3b3fa8',
};

export const NO_BLOB_ERROR = 'Máy này không tạo được ảnh.';
export const DEFAULT_SHARE_FALLBACK_MSG =
  'Đã tải ảnh về máy để gửi qua Zalo hoặc Facebook.';

/** Reads a CSS variable from document/element with a fallback value. */
export function getCssVar(
  name: string,
  fallback: string,
  el?: Element | null,
): string {
  if (typeof window === 'undefined' || typeof document === 'undefined')
    return fallback;
  const target = el ?? document.documentElement;
  if (!target) return fallback;
  try {
    const getStyle =
      typeof window !== 'undefined' &&
      typeof window.getComputedStyle === 'function'
        ? window.getComputedStyle
        : typeof getComputedStyle === 'function'
          ? getComputedStyle
          : null;
    if (!getStyle) return fallback;
    const css = getStyle(target);
    return css.getPropertyValue(name).trim() || fallback;
  } catch {
    return fallback;
  }
}

/** Resolves theme CSS variables for canvas drawing with safe defaults. */
export function getCanvasTheme(el?: Element | null): CanvasTheme {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { ...DEFAULT_CANVAS_THEME };
  }
  const target = el ?? document.documentElement;
  if (!target) return { ...DEFAULT_CANVAS_THEME };
  try {
    const getStyle =
      typeof window !== 'undefined' &&
      typeof window.getComputedStyle === 'function'
        ? window.getComputedStyle
        : typeof getComputedStyle === 'function'
          ? getComputedStyle
          : null;
    if (!getStyle) return { ...DEFAULT_CANVAS_THEME };
    const css = getStyle(target);
    const v = (n: string, f: string) => css.getPropertyValue(n).trim() || f;
    return {
      paper: v('--color-paper', DEFAULT_CANVAS_THEME.paper),
      card: v('--color-card', DEFAULT_CANVAS_THEME.card),
      ink: v('--color-ink', DEFAULT_CANVAS_THEME.ink),
      muted: v('--color-muted', DEFAULT_CANVAS_THEME.muted),
      success: v('--color-success', DEFAULT_CANVAS_THEME.success),
      warn: v('--color-warn', DEFAULT_CANVAS_THEME.warn),
      accent: v('--color-accent', DEFAULT_CANVAS_THEME.accent),
    };
  } catch {
    return { ...DEFAULT_CANVAS_THEME };
  }
}

/** Formats standard font string for HTML5 Canvas 2D context. */
export function canvasFont(px: number, wt: number | string = 400): string {
  return `${wt} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
}

export const getCanvasFont = canvasFont;
export const formatCanvasFont = canvasFont;

/** Triggers an automatic anchor download for a Blob and cleans up the object URL. */
export function downloadBlob(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const triggerDownload = downloadBlob;

export interface ShareImageOptions {
  blob: Blob | null;
  fileName: string;
  title: string;
  fallbackMessage?: string;
}

/**
 * Shares an image Blob via Web Share API if supported, or triggers anchor download fallback.
 * Handles AbortError silently (user canceled share sheet) and returns an empty string.
 * Returns a status message string on fallback download or failure.
 */
export async function shareImage(
  blobOrOptions: Blob | null | ShareImageOptions,
  fileName?: string,
  title?: string,
  fallbackMessage?: string,
): Promise<string> {
  let blob: Blob | null;
  let fileTitle: string;
  let targetFileName: string;
  let fallback: string;

  if (
    blobOrOptions &&
    typeof blobOrOptions === 'object' &&
    'fileName' in blobOrOptions
  ) {
    blob = blobOrOptions.blob;
    targetFileName = blobOrOptions.fileName;
    fileTitle = blobOrOptions.title;
    fallback = blobOrOptions.fallbackMessage ?? DEFAULT_SHARE_FALLBACK_MSG;
  } else {
    blob = blobOrOptions as Blob | null;
    targetFileName = fileName ?? 'vietlott-fortune.png';
    fileTitle = title ?? 'Vietlott Fortune';
    fallback = fallbackMessage ?? DEFAULT_SHARE_FALLBACK_MSG;
  }

  if (!blob) return NO_BLOB_ERROR;

  const file =
    typeof File !== 'undefined'
      ? new File([blob], targetFileName, { type: 'image/png' })
      : null;

  if (
    file &&
    typeof navigator !== 'undefined' &&
    navigator.canShare?.({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title: fileTitle });
      return '';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return '';
    }
  }

  downloadBlob(blob, targetFileName);
  return fallback;
}

export const exportImage = shareImage;
export const shareOrDownloadImage = shareImage;
export const executeShareExport = shareImage;
