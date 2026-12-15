'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { computeCoverCropRect } from '@/lib/app';
import { Icon } from './icons';

/** getUserMedia failures (DOMException.name) in the user's words; anything unlisted gets `other`. */
const CAMERA_ERROR_VI: Record<string, string> = {
  NotAllowedError:
    'Hãy cho phép dùng máy ảnh trong cài đặt trình duyệt. Hoặc chọn ảnh từ thư viện.',
  NotFoundError: 'Máy này không có máy ảnh. Hãy chọn ảnh từ thư viện.',
  NotReadableError:
    'Hãy đóng ứng dụng đang dùng máy ảnh rồi thử lại. Hoặc chọn ảnh từ thư viện.',
  other: 'Không mở được máy ảnh. Hãy thử lại, hoặc chọn ảnh từ thư viện.',
};

export interface LiveCameraGuideProps {
  open: boolean;
  onClose: () => void;
  onCapture: (canvas: HTMLCanvasElement) => void;
  onSelectFile?: (file: File) => void;
}

export function LiveCameraGuide({
  open,
  onClose,
  onCapture,
  onSelectFile,
}: LiveCameraGuideProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isPortrait, setIsPortrait] = useState(false);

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
    if (dialogRef.current?.open) {
      dialogRef.current.close();
      return;
    }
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
          'Máy này không mở được máy ảnh. Hãy chọn ảnh từ thư viện.',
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
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const stageRect = stageRef.current?.getBoundingClientRect();
    const guideRect = guideRef.current?.getBoundingClientRect();
    const guideRel =
      stageRect &&
      guideRect &&
      stageRect.width > 0 &&
      stageRect.height > 0 &&
      guideRect.width > 0 &&
      guideRect.height > 0
        ? {
            left: guideRect.left - stageRect.left,
            top: guideRect.top - stageRect.top,
            width: guideRect.width,
            height: guideRect.height,
          }
        : undefined;

    const { sx, sy, sw, sh } = computeCoverCropRect(
      vw,
      vh,
      stageRect?.width ?? 0,
      stageRect?.height ?? 0,
      guideRel,
    );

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
      aria-label="Máy ảnh"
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
        <h2 className="live-camera__title">Máy ảnh</h2>
        {!cameraError && (
          <p className="meta live-camera__hint">
            Căn cả tên trò chơi, mã kỳ và dãy số nằm gọn trong khung.
          </p>
        )}

        {cameraError ? (
          <div className="notice is-error camera-error" role="alert">
            <Icon name="alert" />
            <span>{cameraError}</span>
          </div>
        ) : (
          <div
            ref={stageRef}
            className={`live-camera__viewfinder${isPortrait ? ' is-portrait' : ''}`}
          >
            <video
              ref={videoRef}
              className="live-camera__video"
              playsInline
              autoPlay
              muted
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                setIsPortrait(v.videoHeight > v.videoWidth);
              }}
            />
            <div
              ref={guideRef}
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

          {onSelectFile && (
            <label className="btn ghost sm live-camera__library">
              <Icon name="image" />
              <span>Chọn ảnh từ thư viện</span>
              <input
                type="file"
                accept="image/*"
                className="visually-hidden"
                aria-label="Chọn ảnh vé từ thư viện thiết bị"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.currentTarget.value = '';
                  if (!file) return;
                  stopStream();
                  if (dialogRef.current?.open) {
                    dialogRef.current.close();
                  } else {
                    onClose();
                  }
                  onSelectFile(file);
                }}
              />
            </label>
          )}

          <button
            type="button"
            className="btn primary live-camera__capture"
            disabled={Boolean(cameraError)}
            onClick={handleCapture}
          >
            Chụp vé
          </button>
        </div>
      </div>
    </dialog>
  );
}
