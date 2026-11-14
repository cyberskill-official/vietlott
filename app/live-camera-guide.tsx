'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

/** getUserMedia failures (DOMException.name) in the user's words; anything unlisted gets `other`. */
const CAMERA_ERROR_VI: Record<string, string> = {
  NotAllowedError:
    'Máy ảnh chưa được cho phép. Hãy cho phép ứng dụng dùng máy ảnh trong cài đặt trình duyệt, hoặc chọn ảnh từ thư viện.',
  NotFoundError:
    'Không tìm thấy máy ảnh trên thiết bị này. Hãy chọn ảnh từ thư viện.',
  NotReadableError:
    'Máy ảnh đang được ứng dụng khác dùng. Hãy đóng ứng dụng đó rồi thử lại, hoặc chọn ảnh từ thư viện.',
  other: 'Không mở được máy ảnh. Hãy thử lại, hoặc chọn ảnh từ thư viện.',
};

export interface LiveCameraGuideProps {
  open: boolean;
  onClose: () => void;
  onCapture: (canvas: HTMLCanvasElement) => void;
}

export function LiveCameraGuide({
  open,
  onClose,
  onCapture,
}: LiveCameraGuideProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setHasTorch(false);
  }, []);

  const handleClose = () => {
    stopStream();
    dialogRef.current?.close();
    onClose();
  };

  useEffect(() => {
    let active = true;
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      setCameraError(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraError(
          'Thiết bị hoặc trình duyệt không hỗ trợ truy cập máy ảnh trực tiếp.',
        );
        return;
      }

      navigator.mediaDevices
        .getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        })
        .then((stream) => {
          if (!active) {
            for (const track of stream.getTracks()) {
              track.stop();
            }
            return;
          }
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(() => {});
          }

          const track = stream.getVideoTracks()[0];
          if (track) {
            // biome-ignore lint/suspicious/noExplicitAny: MediaTrackCapabilities torch extension
            const caps = track.getCapabilities?.() as any;
            const torchSupported = Boolean(caps?.torch);
            setHasTorch(torchSupported);
          }
        })
        .catch((err: unknown) => {
          if (!active) return;
          const name = err instanceof Error ? err.name : '';
          setCameraError(CAMERA_ERROR_VI[name] ?? CAMERA_ERROR_VI.other);
        });
    } else {
      stopStream();
      if (dialog.open) {
        dialog.close();
      }
    }

    return () => {
      active = false;
      stopStream();
    };
  }, [open, stopStream]);

  const toggleTorch = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;
    const nextState = !torchOn;
    try {
      // biome-ignore lint/suspicious/noExplicitAny: torch constraint
      await (track as any).applyConstraints({
        advanced: [{ torch: nextState }],
      });
      setTorchOn(nextState);
    } catch (e) {
      console.warn('Cannot apply torch constraints:', e);
    }
  };

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video) return;

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;

    // Crop to the rectangular guide overlay (inset 15% top/bottom, 6% left/right)
    const sx = Math.round(vw * 0.06);
    const sy = Math.round(vh * 0.15);
    const sw = Math.round(vw * 0.88);
    const sh = Math.round(vh * 0.7);

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);
    }

    try {
      onCapture(canvas);
    } finally {
      handleClose();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal live-camera-guide"
      aria-label="Khung ngắm máy ảnh trực tiếp"
      onCancel={handleClose}
      onClose={handleClose}
    >
      <div className="sheet-drag-handle" aria-hidden="true" />
      <button
        type="button"
        className="iconbtn modal__x live-camera__close"
        aria-label="Đóng"
        onClick={handleClose}
      >
        <Icon name="close" />
      </button>

      <div className="live-camera__content">
        <h2 className="live-camera__title">Quét vé trực tiếp</h2>
        {!cameraError && (
          <p className="meta live-camera__hint">
            Căn chỉnh hàng chữ và số trên vé vào khung chữ nhật bên dưới.
          </p>
        )}

        {cameraError ? (
          <div className="notice is-error camera-error" role="alert">
            <Icon name="alert" />
            <span>{cameraError}</span>
          </div>
        ) : (
          <div className="live-camera__viewfinder">
            <video
              ref={videoRef}
              className="live-camera__video"
              playsInline
              autoPlay
              muted
            />
            <div
              className="live-camera__guide guide-box camera-overlay"
              aria-hidden="true"
            >
              <div className="guide-box__reticle" />
            </div>
          </div>
        )}

        <div className="live-camera__controls">
          {hasTorch && (
            <button
              type="button"
              className="btn ghost sm live-camera__torch"
              onClick={toggleTorch}
              aria-label={torchOn ? 'Tắt đèn pin' : 'Bật đèn pin'}
            >
              <Icon name="sparkles" />
              <span>{torchOn ? 'Tắt đèn' : 'Bật đèn'}</span>
            </button>
          )}

          <button
            type="button"
            className="btn primary live-camera__capture"
            disabled={Boolean(cameraError)}
            onClick={handleCapture}
          >
            Chụp & Quét vé
          </button>

          <button
            type="button"
            className="btn ghost sm live-camera__cancel"
            onClick={handleClose}
          >
            Đóng
          </button>
        </div>
      </div>
    </dialog>
  );
}
