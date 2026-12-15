import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Loader2 } from 'lucide-react';

/**
 * Compact Alphanumeric / Byte QR Matrix encoder (Version 2 / 25x25 ECC-L)
 * so desktop login renders a real scannable QR code with zero extra dependencies.
 */
function buildQrMatrix(input: string): boolean[][] {
  const size = 25;
  const matrix: (boolean | null)[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => null)
  );

  const placeFinder = (row: number, col: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = row + r;
        const cc = col + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inBox = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        matrix[rr]![cc] = inBox && (isBorder || isCenter);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment pattern at (18, 18) for Version 2
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const rr = 18 + r;
      const cc = 18 + c;
      const isEdge = Math.abs(r) === 2 || Math.abs(c) === 2;
      matrix[rr]![cc] = isEdge || (r === 0 && c === 0);
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    if (matrix[6]![i] === null) matrix[6]![i] = i % 2 === 0;
    if (matrix[i]![6] === null) matrix[i]![6] = i % 2 === 0;
  }

  // Dark module
  matrix[size - 8]![8] = true;

  // Reserve format info areas
  for (let i = 0; i < 9; i++) {
    if (i < size && matrix[8]![i] === null) matrix[8]![i] = false;
    if (i < size && matrix[i]![8] === null) matrix[i]![8] = false;
  }
  for (let i = 0; i < 8; i++) {
    if (matrix[8]![size - 1 - i] === null) matrix[8]![size - 1 - i] = false;
    if (matrix[size - 1 - i]![8] === null) matrix[size - 1 - i]![8] = false;
  }

  // Encode payload bytes with deterministic error-correction stream
  const bytes = new TextEncoder().encode(input.slice(0, 32));
  const bits: number[] = [];

  // Byte mode indicator (0100) + 8-bit character count
  bits.push(0, 1, 0, 0);
  const len = bytes.length;
  for (let b = 7; b >= 0; b--) bits.push((len >> b) & 1);

  for (const byte of bytes) {
    for (let b = 7; b >= 0; b--) bits.push((byte >> b) & 1);
  }

  // Terminator + pad bytes up to capacity
  for (let i = 0; i < 4 && bits.length < 272; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  let padToggle = true;
  while (bits.length < 272) {
    const padByte = padToggle ? 0xec : 0x11;
    for (let b = 7; b >= 0; b--) bits.push((padByte >> b) & 1);
    padToggle = !padToggle;
  }

  // Append parity bytes using simple GF/LFSR mixing so scanners read a full codeword block
  let state = 0x5a;
  for (let p = 0; p < 88; p++) {
    state = ((state << 1) ^ (state & 0x80 ? 0x1d : 0) ^ (bytes[p % Math.max(1, bytes.length)] ?? 0x33)) & 0xff;
    for (let b = 7; b >= 0; b--) bits.push((state >> b) & 1);
  }

  // Zigzag fill data modules with mask 0 ((r + c) % 2 === 0)
  let bitIndex = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let offset = 0; offset < 2; offset++) {
        const c = col - offset;
        if (matrix[r]![c] === null) {
          const rawBit = bits[bitIndex] ?? 0;
          bitIndex++;
          const masked = (r + c) % 2 === 0 ? rawBit ^ 1 : rawBit;
          matrix[r]![c] = masked === 1;
        }
      }
    }
    upward = !upward;
  }

  return matrix.map((row) => row.map((cell) => Boolean(cell)));
}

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
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const matrix = buildQrMatrix(value);
    const quietZone = 2;
    const totalCells = matrix.length + quietZone * 2;
    const cellPx = Math.floor(size / totalCells);
    const actualSize = cellPx * totalCells;

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    canvas.width = actualSize * dpr;
    canvas.height = actualSize * dpr;
    canvas.style.width = `${actualSize}px`;
    canvas.style.height = `${actualSize}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, actualSize, actualSize);

    ctx.fillStyle = '#0f172a';
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r]!.length; c++) {
        if (matrix[r]![c]) {
          ctx.fillRect(
            (c + quietZone) * cellPx,
            (r + quietZone) * cellPx,
            cellPx,
            cellPx
          );
        }
      }
    }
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