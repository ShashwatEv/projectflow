import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Camera, CameraOff, Loader2 } from 'lucide-react';

export function QrCodeCanvas({
  value,
  size = 184,
}: {
  value: string;
  size?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;

    let cancelled = false;
    void QRCode.toCanvas(canvas, value, {
      width: size,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    }).catch((err: unknown) => {
      if (!cancelled) {
        console.error('Failed to render QR code:', err);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [value, size]);

  return (
    <div className="inline-flex items-center justify-center rounded-2xl border border-gray-200 bg-white p-3 shadow-xs">
      <canvas ref={canvasRef} aria-label="Desktop login QR code" />
    </div>
  );
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

export function MobileQrScanner({
  onDetected,
}: {
  onDetected: (rawValue: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    if (!cameraActive) return;

    let cancelled = false;
    let rafId = 0;
    let stream: MediaStream | null = null;

    const startScan = async () => {
      setStartingCamera(true);
      setCameraError(null);

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera access is not available in this browser.');
        }

        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        const DetectorCtor = window.BarcodeDetector;
        if (!DetectorCtor) {
          setCameraError(
            'Live camera QR decoding is not supported on this browser. Paste the token/code below to approve.'
          );
          return;
        }

        const detector = new DetectorCtor({ formats: ['qr_code'] });

        const tick = async () => {
          if (cancelled) return;
          const vid = videoRef.current;
          if (vid && vid.readyState >= 2) {
            try {
              const found = await detector.detect(vid);
              const first = found[0]?.rawValue;
              if (first) {
                setCameraActive(false);
                onDetected(first);
                return;
              }
            } catch {
              // ignore transient frame read errors
            }
          }
          rafId = requestAnimationFrame(() => void tick());
        };

        rafId = requestAnimationFrame(() => void tick());
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            err instanceof Error ? err.message : 'Unable to start camera scanner.'
          );
          setCameraActive(false);
        }
      } finally {
        if (!cancelled) setStartingCamera(false);
      }
    };

    void startScan();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [cameraActive, onDetected]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
          Camera QR Scanner
        </span>
        <button
          type="button"
          onClick={() => setCameraActive((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-bold text-gray-800 transition hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700"
        >
          {cameraActive ? <CameraOff size={14} /> : <Camera size={14} />}
          <span>{cameraActive ? 'Stop Camera' : 'Scan QR Code'}</span>
        </button>
      </div>

      {cameraActive && (
        <div className="relative overflow-hidden rounded-2xl border border-indigo-500/40 bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-56 w-full object-cover"
          />
          {startingCamera && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white">
              <Loader2 size={20} className="animate-spin" />
            </div>
          )}
        </div>
      )}

      {cameraError && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">
          {cameraError}
        </p>
      )}
    </div>
  );
}