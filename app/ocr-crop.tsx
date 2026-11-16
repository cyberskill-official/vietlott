'use client';
// 100% client-side crop & rotate modal for raw Vietlott ticket photos before on-device OCR.
import { useEffect, useRef, useState } from 'react';
import type { OcrRotation } from '@/lib/ocr';
import { Icon } from './icons';

export interface CropBox {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const DEFAULT_CROP: CropBox = { top: 15, bottom: 85, left: 6, right: 94 };

function clampBox(b: CropBox): CropBox {
  const left = Math.max(0, Math.min(84, b.left));
  const right = Math.max(left + 14, Math.min(100, b.right));
  const top = Math.max(0, Math.min(84, b.top));
  const bottom = Math.max(top + 14, Math.min(100, b.bottom));
  return { top, bottom, left, right };
}

function drawRotatedSource(
  img: HTMLImageElement,
  rotation: OcrRotation,
  maxEdge: number,
): HTMLCanvasElement | null {
  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  if (!nw || !nh) return null;
  const scale = Math.min(1, maxEdge / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale));
  const h = Math.max(1, Math.round(nh * scale));
  const swap = rotation === 90 || rotation === 270;
  const canvas = document.createElement('canvas');
  canvas.width = swap ? h : w;
  canvas.height = swap ? w : h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  if (rotation === 90) {
    ctx.translate(h, 0);
    ctx.rotate(Math.PI / 2);
  } else if (rotation === 180) {
    ctx.translate(w, h);
    ctx.rotate(Math.PI);
  } else if (rotation === 270) {
    ctx.translate(0, w);
    ctx.rotate(-Math.PI / 2);
  }
  ctx.drawImage(img, 0, 0, w, h);
  ctx.restore();
  return canvas;
}

export function OcrCropDialog({
  file,
  onClose,
  onConfirm,
}: {
  file: File | null;
  onClose: () => void;
  onConfirm: (croppedCanvas: HTMLCanvasElement, rotation: OcrRotation) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const lastFocusRef = useRef<HTMLElement | null>(null);

  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState('');
  const [rotation, setRotation] = useState<OcrRotation>(0);
  const [box, setBox] = useState<CropBox>(DEFAULT_CROP);
  const boxRef = useRef<CropBox>(DEFAULT_CROP);
  boxRef.current = box;

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (file) {
      lastFocusRef.current = document.activeElement as HTMLElement | null;
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
    return () => {
      if (dlg.open) dlg.close();
      lastFocusRef.current?.focus();
    };
  }, [file]);

  useEffect(() => {
    if (!file) {
      imgRef.current = null;
      setReady(false);
      return;
    }
    setReady(false);
    setLoadErr('');
    setRotation(0);
    setBox(DEFAULT_CROP);
    const url = URL.createObjectURL(file);
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      imgRef.current = img;
      setReady(true);
    };
    img.onerror = () => {
      if (cancelled) return;
      setLoadErr('Không đọc được tệp ảnh để cắt.');
    };
    img.src = url;
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // Draw live crop preview whenever image/rotation/box updates
  useEffect(() => {
    if (!ready || !imgRef.current || !canvasRef.current) return;
    const rotated = drawRotatedSource(imgRef.current, rotation, 720);
    if (!rotated) return;
    const preview = canvasRef.current;
    preview.width = rotated.width;
    preview.height = rotated.height;
    const ctx = preview.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(rotated, 0, 0);
    const rx = Math.round((box.left / 100) * preview.width);
    const ry = Math.round((box.top / 100) * preview.height);
    const rw = Math.max(
      12,
      Math.round(((box.right - box.left) / 100) * preview.width),
    );
    const rh = Math.max(
      12,
      Math.round(((box.bottom - box.top) / 100) * preview.height),
    );

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.beginPath();
    ctx.rect(0, 0, preview.width, preview.height);
    ctx.rect(rx, ry, rw, rh);
    ctx.fill('evenodd');
    ctx.restore();

    const accent =
      getComputedStyle(document.documentElement)
        .getPropertyValue('--color-accent')
        .trim() || '#e11d48';
    const strokeW = Math.max(2, Math.round(preview.width / 220));
    ctx.strokeStyle = accent;
    ctx.lineWidth = strokeW;
    ctx.strokeRect(rx, ry, rw, rh);

    // Draw 4 corner handles so touch users clearly see draggable edges
    const handleR = Math.max(6, Math.round(preview.width / 64));
    ctx.fillStyle = accent;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    for (const [cx, cy] of [
      [rx, ry],
      [rx + rw, ry],
      [rx, ry + rh],
      [rx + rw, ry + rh],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, handleR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }, [ready, rotation, box]);

  // Pointer drag selection directly on canvas: supports corner/edge resize, interior pan, and outside redraw
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !ready) return;
    type DragState =
      | {
          mode: 'resize';
          init: CropBox;
          left: boolean;
          right: boolean;
          top: boolean;
          bottom: boolean;
        }
      | {
          mode: 'move';
          init: CropBox;
          startX: number;
          startY: number;
        }
      | {
          mode: 'new';
          startX: number;
          startY: number;
        };
    let drag: DragState | null = null;
    const toPct = (ev: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return { x: 50, y: 50 };
      return {
        x: Math.max(
          0,
          Math.min(100, ((ev.clientX - rect.left) / rect.width) * 100),
        ),
        y: Math.max(
          0,
          Math.min(100, ((ev.clientY - rect.top) / rect.height) * 100),
        ),
      };
    };
    const onDown = (ev: PointerEvent) => {
      const pt = toPct(ev);
      const curBox = boxRef.current;
      const tol = 8.5;
      const nearLeft =
        Math.abs(pt.x - curBox.left) <= tol &&
        pt.y >= curBox.top - tol &&
        pt.y <= curBox.bottom + tol;
      const nearRight =
        Math.abs(pt.x - curBox.right) <= tol &&
        pt.y >= curBox.top - tol &&
        pt.y <= curBox.bottom + tol;
      const nearTop =
        Math.abs(pt.y - curBox.top) <= tol &&
        pt.x >= curBox.left - tol &&
        pt.x <= curBox.right + tol;
      const nearBottom =
        Math.abs(pt.y - curBox.bottom) <= tol &&
        pt.x >= curBox.left - tol &&
        pt.x <= curBox.right + tol;

      if (nearLeft || nearRight || nearTop || nearBottom) {
        drag = {
          mode: 'resize',
          init: { ...curBox },
          left: nearLeft && !nearRight,
          right: nearRight,
          top: nearTop && !nearBottom,
          bottom: nearBottom,
        };
      } else if (
        pt.x > curBox.left &&
        pt.x < curBox.right &&
        pt.y > curBox.top &&
        pt.y < curBox.bottom
      ) {
        drag = {
          mode: 'move',
          init: { ...curBox },
          startX: pt.x,
          startY: pt.y,
        };
      } else {
        drag = { mode: 'new', startX: pt.x, startY: pt.y };
      }
      canvas.setPointerCapture?.(ev.pointerId);
    };
    const onMove = (ev: PointerEvent) => {
      if (!drag) return;
      const cur = toPct(ev);
      if (drag.mode === 'resize') {
        const next: CropBox = { ...drag.init };
        if (drag.left) next.left = Math.round(Math.min(cur.x, next.right - 14));
        if (drag.right)
          next.right = Math.round(Math.max(cur.x, next.left + 14));
        if (drag.top) next.top = Math.round(Math.min(cur.y, next.bottom - 14));
        if (drag.bottom)
          next.bottom = Math.round(Math.max(cur.y, next.top + 14));
        setBox(clampBox(next));
      } else if (drag.mode === 'move') {
        const w = drag.init.right - drag.init.left;
        const h = drag.init.bottom - drag.init.top;
        const dx = cur.x - drag.startX;
        const dy = cur.y - drag.startY;
        const left = Math.round(
          Math.max(0, Math.min(100 - w, drag.init.left + dx)),
        );
        const top = Math.round(
          Math.max(0, Math.min(100 - h, drag.init.top + dy)),
        );
        setBox({ left, right: left + w, top, bottom: top + h });
      } else {
        if (
          Math.abs(cur.x - drag.startX) < 4 ||
          Math.abs(cur.y - drag.startY) < 4
        ) {
          return;
        }
        setBox(
          clampBox({
            left: Math.round(Math.min(drag.startX, cur.x)),
            right: Math.round(Math.max(drag.startX, cur.x)),
            top: Math.round(Math.min(drag.startY, cur.y)),
            bottom: Math.round(Math.max(drag.startY, cur.y)),
          }),
        );
      }
    };
    const onUp = () => {
      drag = null;
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    return () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
    };
  }, [ready]);

  function handleConfirm() {
    if (!imgRef.current) return;
    const source = drawRotatedSource(imgRef.current, rotation, 1600);
    if (!source) return;
    const sx = Math.round((box.left / 100) * source.width);
    const sy = Math.round((box.top / 100) * source.height);
    const sw = Math.max(
      20,
      Math.round(((box.right - box.left) / 100) * source.width),
    );
    const sh = Math.max(
      20,
      Math.round(((box.bottom - box.top) / 100) * source.height),
    );
    const cropped = document.createElement('canvas');
    cropped.width = sw;
    cropped.height = sh;
    const ctx = cropped.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sw, sh);
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
    onConfirm(cropped, 0);
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal ocr-crop"
      aria-labelledby="ocr-crop-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="sheet-drag-handle" aria-hidden="true" />
      <button
        className="iconbtn modal__x"
        type="button"
        onClick={onClose}
        aria-label="Đóng khung cắt ảnh"
      >
        <Icon name="close" />
      </button>
      <div className="ocr-crop__head">
        <h2 id="ocr-crop-title">Cắt vùng số trên vé</h2>
      </div>
      <div className="ocr-crop__body">
        <p className="meta">
          Kéo 4 góc để chỉnh mép, kéo giữa khung để dịch chuyển hoặc chọn vùng
          nhanh bên dưới.
        </p>
        {loadErr ? (
          <p className="notice is-error" role="alert">
            <Icon name="alert" />
            <span>{loadErr}</span>
          </p>
        ) : (
          <div className="ocr-crop__stage">
            <canvas
              ref={canvasRef}
              className="ocr-crop__canvas"
              aria-label="Xem trước vùng cắt ảnh vé"
            />
          </div>
        )}
        <div className="ocr-crop__presets">
          <fieldset className="chips plain" aria-label="Vùng cắt nhanh">
            <button
              type="button"
              onClick={() =>
                setBox({ top: 18, bottom: 82, left: 6, right: 94 })
              }
            >
              Giữa vé
            </button>
            <button
              type="button"
              onClick={() => setBox({ top: 4, bottom: 54, left: 5, right: 95 })}
            >
              Nửa trên
            </button>
            <button
              type="button"
              onClick={() =>
                setBox({ top: 44, bottom: 96, left: 5, right: 95 })
              }
            >
              Nửa dưới
            </button>
            <button
              type="button"
              onClick={() =>
                setBox({ top: 0, bottom: 100, left: 0, right: 100 })
              }
            >
              Toàn ảnh
            </button>
          </fieldset>
          <button
            className="btn ghost sm"
            type="button"
            disabled={!ready}
            onClick={() => setRotation(((rotation + 90) % 360) as OcrRotation)}
          >
            <Icon name="refresh" />
            <span>Xoay 90°</span>
          </button>
        </div>
        <details className="more">
          <summary>Chỉnh mép chi tiết</summary>
          <div className="ocr-crop__sliders">
            <label className="field">
              <span className="num">Mép trên ({box.top}%)</span>
              <input
                type="range"
                min={0}
                max={80}
                step={2}
                value={box.top}
                onChange={(e) =>
                  setBox((b) => clampBox({ ...b, top: Number(e.target.value) }))
                }
              />
            </label>
            <label className="field">
              <span className="num">Mép dưới ({box.bottom}%)</span>
              <input
                type="range"
                min={20}
                max={100}
                step={2}
                value={box.bottom}
                onChange={(e) =>
                  setBox((b) =>
                    clampBox({ ...b, bottom: Number(e.target.value) }),
                  )
                }
              />
            </label>
            <label className="field">
              <span className="num">Mép trái ({box.left}%)</span>
              <input
                type="range"
                min={0}
                max={80}
                step={2}
                value={box.left}
                onChange={(e) =>
                  setBox((b) =>
                    clampBox({ ...b, left: Number(e.target.value) }),
                  )
                }
              />
            </label>
            <label className="field">
              <span className="num">Mép phải ({box.right}%)</span>
              <input
                type="range"
                min={20}
                max={100}
                step={2}
                value={box.right}
                onChange={(e) =>
                  setBox((b) =>
                    clampBox({ ...b, right: Number(e.target.value) }),
                  )
                }
              />
            </label>
          </div>
        </details>
      </div>
      <div className="done ocr-crop__foot">
        <button className="btn ghost" type="button" onClick={onClose}>
          Hủy
        </button>
        <button
          className="btn"
          type="button"
          disabled={!ready}
          onClick={handleConfirm}
        >
          <Icon name="check" />
          Quét vùng đã chọn
        </button>
      </div>
    </dialog>
  );
}
