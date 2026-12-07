"use client";

import * as React from "react";
import { Check, Copy, ArrowRight, ScanLine } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "./utils";

export interface MeetingPassTicketProps {
  title: string;
  projectName: string;
  dateLabel: string;
  timeLabel: string;
  joinCode: string;
  joinUrl: string;
  codeCopied?: boolean;
  inviteCopied?: boolean;
  onCopyCode: () => void;
  onCopyInvite: () => void;
  className?: string;
}

const CODE128_START_B = 104;
const CODE128_STOP_PATTERN = "2331112";

const CODE128_PATTERNS: string[] = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312",
  "132212", "221213", "221312", "231212", "112232", "122132", "122231", "113222",
  "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131",
  "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321",
  "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121",
  "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321",
  "331121", "312113", "312311", "332111", "314111", "221411", "431111", "111224",
  "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114",
  "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112",
  "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113",
  "114311", "411113", "411311", "113141", "114131", "311141", "411131", "211412",
  "211214", "211412",
];

function encodeCode128B(rawValue: string): { x: number; width: number }[] {
  const text = Array.from(rawValue || "PROJECTFLOW")
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code <= 126 ? ch : "-";
    })
    .join("");

  const codeValues: number[] = [CODE128_START_B];
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    codeValues.push(ch.charCodeAt(0) - 32);
  }

  let checksum = CODE128_START_B;
  for (let i = 1; i < codeValues.length; i++) {
    const value = codeValues[i] ?? 0;
    checksum += value * i;
  }
  codeValues.push(checksum % 103);

  const combinedPattern =
    codeValues
      .map((val) => CODE128_PATTERNS[val] ?? CODE128_PATTERNS[0] ?? "212222")
      .join("") + CODE128_STOP_PATTERN;

  const bars: { x: number; width: number }[] = [];
  let cursor = 0;
  for (let i = 0; i < combinedPattern.length; i++) {
    const moduleWidth = Number(combinedPattern.charAt(i)) || 1;
    if (i % 2 === 0) {
      bars.push({ x: cursor, width: moduleWidth });
    }
    cursor += moduleWidth;
  }

  return bars;
}

export function MeetingPassTicket({
  title,
  projectName,
  dateLabel,
  timeLabel,
  joinCode,
  joinUrl,
  codeCopied = false,
  inviteCopied = false,
  onCopyCode,
  onCopyInvite,
  className,
}: MeetingPassTicketProps) {
  const filterId = React.useId().replace(/:/g, "");
  const cardRef = React.useRef<HTMLDivElement>(null);

  const scanPayload = React.useMemo(() => {
    if (typeof window === "undefined") return joinUrl;
    if (/^https?:\/\//i.test(joinUrl)) return joinUrl;
    return new URL(joinUrl, window.location.origin).toString();
  }, [joinUrl]);

  const bars = React.useMemo(() => encodeCode128B(scanPayload), [scanPayload]);
  const totalModules = React.useMemo(() => {
    const last = bars.at(-1);
    return last ? last.x + last.width : 100;
  }, [bars]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const tiltY = ((px - 0.5) * 14).toFixed(2);
    const tiltX = ((0.5 - py) * 14).toFixed(2);
    el.style.setProperty("--pf-tilt-x", `${tiltX}deg`);
    el.style.setProperty("--pf-tilt-y", `${tiltY}deg`);
    el.style.setProperty("--pf-holo-x", `${(px * 100).toFixed(1)}%`);
    el.style.setProperty("--pf-holo-y", `${(py * 100).toFixed(1)}%`);
  };

  const handlePointerLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty("--pf-tilt-x", "0deg");
    el.style.setProperty("--pf-tilt-y", "0deg");
    el.style.setProperty("--pf-holo-x", "60%");
    el.style.setProperty("--pf-holo-y", "45%");
  };

  return (
    <>
      <style>{`
        .pf-pass-stage {
          perspective: 950px;
          display: flex;
          justify-content: center;
        }

        .pf-pass-card {
          --pf-w: 248px;
          --pf-h: 388px;
          --pf-perf: 11px;
          --pf-notch-y: 84px;
          --pf-tilt-x: 0deg;
          --pf-tilt-y: 0deg;
          --pf-holo-x: 60%;
          --pf-holo-y: 45%;

          position: relative;
          width: 100%;
          max-width: var(--pf-w);
          min-height: var(--pf-h);
          padding: calc(var(--pf-perf) + 6px) 16px calc(var(--pf-perf) + 14px);
          display: grid;
          grid-template-rows: auto 1fr auto;
          gap: 10px;
          color: #0f172a;
          user-select: none;
          transform-style: preserve-3d;
          transform: rotateX(var(--pf-tilt-x)) rotateY(var(--pf-tilt-y));
          transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), filter 300ms ease;
          filter:
            drop-shadow(0 2px 2px rgba(0, 0, 0, 0.2))
            drop-shadow(0 12px 18px rgba(15, 23, 42, 0.24))
            drop-shadow(0 26px 36px rgba(79, 70, 229, 0.22));
          animation: pfPassFloat 4.2s ease-in-out infinite;
        }

        .pf-pass-card:hover {
          animation-play-state: paused;
          filter:
            drop-shadow(0 4px 6px rgba(0, 0, 0, 0.2))
            drop-shadow(0 20px 30px rgba(79, 70, 229, 0.32))
            drop-shadow(0 36px 48px rgba(236, 72, 153, 0.22));
        }

        @keyframes pfPassFloat {
          0%, 100% {
            translate: 0 0;
          }
          50% {
            translate: 0 -6px;
          }
        }

        .pf-pass-holo-layer {
          position: absolute;
          inset: 0;
          border-radius: 14px;
          overflow: hidden;
          pointer-events: none;
          z-index: 0;
          filter: url(#${filterId});
          background-color: #f8fafc;
          background-image:
            linear-gradient(175deg, rgba(255, 245, 130, 0.45), rgba(255, 255, 255, 0.1) 65%, rgba(15, 23, 42, 0.18)),
            conic-gradient(
              from 120deg at var(--pf-holo-x) var(--pf-holo-y),
              #e2e8f0,
              #ff6bfe,
              #00f9f8,
              #facc15,
              #3b82f6,
              #ec4899,
              #2dd4bf,
              #ff6bfe,
              #e2e8f0
            );
          -webkit-mask:
            radial-gradient(
              circle at 50% 0,
              transparent calc(var(--pf-perf) - 4px),
              #000 calc(var(--pf-perf) - 3px)
            ),
            radial-gradient(
              circle at 50% 100%,
              transparent calc(var(--pf-perf) - 4px),
              #000 calc(var(--pf-perf) - 3px)
            ),
            radial-gradient(circle 8px at 0 var(--pf-notch-y), transparent 98%, #000 100%),
            radial-gradient(circle 8px at 100% var(--pf-notch-y), transparent 98%, #000 100%);
          mask:
            radial-gradient(
              circle at 50% 0,
              transparent calc(var(--pf-perf) - 4px),
              #000 calc(var(--pf-perf) - 3px)
            ),
            radial-gradient(
              circle at 50% 100%,
              transparent calc(var(--pf-perf) - 4px),
              #000 calc(var(--pf-perf) - 3px)
            ),
            radial-gradient(circle 8px at 0 var(--pf-notch-y), transparent 98%, #000 100%),
            radial-gradient(circle 8px at 100% var(--pf-notch-y), transparent 98%, #000 100%);
          -webkit-mask-repeat: repeat-x, repeat-x, no-repeat, no-repeat;
          mask-repeat: repeat-x, repeat-x, no-repeat, no-repeat;
          -webkit-mask-size:
            calc(var(--pf-perf) * 2) 100%,
            calc(var(--pf-perf) * 2) 100%,
            100% 100%,
            100% 100%;
          mask-size:
            calc(var(--pf-perf) * 2) 100%,
            calc(var(--pf-perf) * 2) 100%,
            100% 100%,
            100% 100%;
          -webkit-mask-position:
            calc(0.5 * var(--pf-perf)) top,
            calc(0.5 * var(--pf-perf)) bottom,
            0 0,
            0 0;
          mask-position:
            calc(0.5 * var(--pf-perf)) top,
            calc(0.5 * var(--pf-perf)) bottom,
            0 0,
            0 0;
          -webkit-mask-composite: source-in;
          mask-composite: intersect;
        }

        .pf-pass-holo-layer::before {
          content: "";
          position: absolute;
          inset: 0;
          background:
            radial-gradient(circle at var(--pf-holo-x) var(--pf-holo-y), rgba(255, 255, 255, 0.72), transparent 55%),
            repeating-radial-gradient(circle at 25% 80%, rgba(255, 255, 255, 0.5), rgba(255, 80, 180, 0.28) 44px, rgba(255, 255, 255, 0.45) 120px);
          mix-blend-mode: color-burn;
        }

        .pf-pass-holo-layer::after {
          content: "";
          position: absolute;
          inset: 0;
          background: linear-gradient(
            135deg,
            rgba(255, 255, 255, 0.45) 0%,
            rgba(255, 255, 255, 0.05) 45%,
            rgba(56, 189, 248, 0.22) 75%,
            rgba(244, 114, 182, 0.28) 100%
          );
          mix-blend-mode: overlay;
          animation: pfPassSheen 4.5s ease-in-out infinite alternate;
          background-size: 200% 200%;
        }

        @keyframes pfPassSheen {
          0% {
            background-position: 0% 20%;
          }
          100% {
            background-position: 100% 80%;
          }
        }

        .pf-pass-tear-line {
          position: relative;
          z-index: 2;
          margin: 2px 4px 0;
          border-top: 1.5px dashed rgba(15, 23, 42, 0.35);
          pointer-events: none;
        }

        @media (prefers-reduced-motion: reduce) {
          .pf-pass-card,
          .pf-pass-holo-layer::after {
            animation: none !important;
            transition: none !important;
            transform: none !important;
            translate: none !important;
          }
        }
      `}</style>

      <div className={cn("pf-pass-stage w-full", className)}>
        <article
          ref={cardRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          className="pf-pass-card"
        >
          <div className="pf-pass-holo-layer" aria-hidden="true" />

          <header className="relative z-10 px-1 pt-0.5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-black tracking-[0.14em] text-xl leading-none text-slate-950 uppercase">
                PASS
              </h3>
              <span
                aria-hidden="true"
                className="text-xs font-bold text-slate-900/50 select-none"
                title="Tear along line"
              >
                ✁
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-900/80">
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-700 animate-pulse" />
                Live Room
              </span>
              <span className="truncate max-w-[120px]">{projectName}</span>
            </div>
            <div className="pf-pass-tear-line" />
          </header>

          <div className="relative z-10 flex flex-col justify-between rounded-xl bg-white/45 p-3 backdrop-blur-[2px] border border-white/60">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-800/80">
                {dateLabel} · {timeLabel}
              </p>
              <p className="mt-1 line-clamp-2 text-sm font-extrabold leading-snug text-slate-950">
                {title}
              </p>

              <Link
                to={joinUrl}
                className="mt-2 inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-slate-950 px-3 text-[11px] font-bold text-white shadow-2xs transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
              >
                <span>Enter Room</span>
                <ArrowRight size={12} aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-2.5 rounded-lg bg-white/65 p-2.5 border border-slate-900/10">
              <p className="text-[9px] font-extrabold uppercase tracking-widest text-slate-700">
                Access Code
              </p>
              <p className="mt-0.5 font-mono text-xs font-black tracking-wider text-slate-950 break-all">
                {joinCode}
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onCopyCode}
                  aria-label={`Copy code for ${title}`}
                  className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-slate-900/15 bg-white/90 px-2 text-[10px] font-bold text-slate-900 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
                >
                  {codeCopied ? (
                    <Check size={11} className="text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy size={11} aria-hidden="true" />
                  )}
                  <span>{codeCopied ? "Copied" : "Code"}</span>
                </button>
                <button
                  type="button"
                  onClick={onCopyInvite}
                  aria-label={`Copy invite link for ${title}`}
                  className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-slate-900/15 bg-white/90 px-2 text-[10px] font-bold text-slate-900 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
                >
                  {inviteCopied ? (
                    <Check size={11} className="text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy size={11} aria-hidden="true" />
                  )}
                  <span>{inviteCopied ? "Copied" : "Link"}</span>
                </button>
              </div>
            </div>
          </div>

          <footer className="relative z-10 pt-0.5">
            <div className="rounded-lg bg-white/90 px-2.5 py-1.5 border border-slate-900/15 shadow-2xs">
              <div className="mb-1 flex items-center justify-between text-[8px] font-extrabold uppercase tracking-wider text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <ScanLine size={10} className="text-slate-800" aria-hidden="true" />
                  Scan to Join
                </span>
                <span className="font-mono">{joinCode}</span>
              </div>
              <svg
                viewBox={`0 0 ${totalModules} 44`}
                preserveAspectRatio="none"
                role="img"
                aria-label={`Scannable barcode for meeting ${title} (${joinCode})`}
                className="h-8 w-full block"
              >
                <rect x="0" y="0" width={totalModules} height="44" fill="#ffffff" />
                {bars.map((bar, index) => (
                  <rect
                    key={index}
                    x={bar.x}
                    y="2"
                    width={bar.width}
                    height="40"
                    fill="#0f172a"
                  />
                ))}
              </svg>
            </div>
          </footer>

          <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
            <filter id={filterId}>
              <feTurbulence
                result="noise"
                numOctaves={3}
                baseFrequency="0.7"
                type="fractalNoise"
              />
              <feSpecularLighting
                in="noise"
                result="specular"
                lightingColor="#fffffc"
                specularExponent={25}
                specularConstant={0.8}
                surfaceScale={0.15}
              >
                <fePointLight z={210} y={100} x={100} />
              </feSpecularLighting>
              <feComposite
                result="noise2"
                operator="in"
                in="specular"
                in2="SourceGraphic"
              />
              <feBlend mode="screen" in2="noise2" in="SourceGraphic" />
            </filter>
          </svg>
        </article>
      </div>
    </>
  );
}