"use client";

import * as React from "react";
import { cn } from "./utils";

interface DayNightThemeSwitchProps {
  checked: boolean;
  onCheckedChange: (isDark: boolean) => void;
  className?: string;
  ariaLabel?: string;
  toggleSize?: string;
}

export function DayNightThemeSwitch({
  checked,
  onCheckedChange,
  className,
  ariaLabel = "Toggle light and dark theme",
  toggleSize = "9px",
}: DayNightThemeSwitchProps) {
  const inputId = React.useId();

  return (
    <>
      <style>{`
        .theme-switch {
          --toggle-size: ${toggleSize};
          --container-width: 5.625em;
          --container-height: 2.5em;
          --container-radius: 6.25em;
          --container-light-bg: #3d7eae;
          --container-night-bg: #1d1f2c;
          --circle-container-diameter: 3.375em;
          --sun-moon-diameter: 2.125em;
          --sun-bg: #ecca2f;
          --moon-bg: #c4c9d1;
          --spot-color: #959db1;
          --circle-container-offset: calc(
            (var(--circle-container-diameter) - var(--container-height)) / 2 * -1
          );
          --circle-travel-x: calc(
            var(--container-width) - var(--circle-container-diameter) - (var(--circle-container-offset) * 2)
          );
          --stars-color: #fff;
          --clouds-color: #f3fdff;
          --back-clouds-color: #aacadf;
          --transition: 0.42s cubic-bezier(0.22, 1, 0.36, 1);
          --circle-transition: 0.36s cubic-bezier(0.22, 1, 0.36, 1);
          display: inline-flex;
          align-items: center;
          vertical-align: middle;
        }

        .theme-switch,
        .theme-switch *,
        .theme-switch *::before,
        .theme-switch *::after {
          box-sizing: border-box;
          font-size: var(--toggle-size);
        }

        .theme-switch .theme-switch__checkbox {
          position: absolute;
          opacity: 0;
          width: 0;
          height: 0;
          pointer-events: none;
        }

        .theme-switch .theme-switch__container {
          width: var(--container-width);
          height: var(--container-height);
          background-color: var(--container-light-bg);
          border-radius: var(--container-radius);
          overflow: hidden;
          cursor: pointer;
          box-shadow:
            0em -0.062em 0.062em rgba(0, 0, 0, 0.25),
            0em 0.062em 0.125em rgba(255, 255, 255, 0.94);
          transition: background-color var(--transition), box-shadow var(--transition);
          position: relative;
          display: block;
          margin: 0;
          padding: 0;
        }

        .theme-switch .theme-switch__container::before {
          content: "";
          position: absolute;
          z-index: 3;
          inset: 0;
          box-shadow:
            0em 0.05em 0.187em rgba(0, 0, 0, 0.25) inset,
            0em 0.05em 0.187em rgba(0, 0, 0, 0.25) inset;
          border-radius: var(--container-radius);
          pointer-events: none;
        }

        .theme-switch .theme-switch__circle-container {
          width: var(--circle-container-diameter);
          height: var(--circle-container-diameter);
          background-color: rgba(255, 255, 255, 0.1);
          position: absolute;
          z-index: 2;
          left: var(--circle-container-offset);
          top: var(--circle-container-offset);
          border-radius: var(--container-radius);
          box-shadow:
            inset 0 0 0 3.375em rgba(255, 255, 255, 0.1),
            0 0 0 0.625em rgba(255, 255, 255, 0.08),
            0 0 0 1.25em rgba(255, 255, 255, 0.05);
          display: flex;
          align-items: center;
          justify-content: center;
          transform: translate3d(0, 0, 0);
          transition: transform var(--circle-transition);
          will-change: transform;
          pointer-events: none;
        }

        .theme-switch .theme-switch__sun-moon-container {
          pointer-events: none;
          position: relative;
          z-index: 2;
          width: var(--sun-moon-diameter);
          height: var(--sun-moon-diameter);
          margin: auto;
          border-radius: var(--container-radius);
          background-color: var(--sun-bg);
          box-shadow:
            0.062em 0.062em 0.062em 0em rgba(254, 255, 239, 0.61) inset,
            0em -0.062em 0.062em 0em #a1872a inset;
          filter:
            drop-shadow(0.062em 0.125em 0.125em rgba(0, 0, 0, 0.25))
            drop-shadow(0em 0.062em 0.125em rgba(0, 0, 0, 0.25));
          overflow: hidden;
          transform: translateZ(0);
          transition: transform 0.25s ease;
        }

        .theme-switch .theme-switch__container:hover .theme-switch__sun-moon-container {
          transform: scale(1.06);
        }

        .theme-switch .theme-switch__moon {
          width: 100%;
          height: 100%;
          background-color: var(--moon-bg);
          border-radius: inherit;
          box-shadow:
            0.062em 0.062em 0.062em 0em rgba(254, 255, 239, 0.61) inset,
            0em -0.062em 0.062em 0em #969696 inset;
          position: relative;
          transform: translate3d(100%, 0, 0);
          transition: transform var(--transition);
          will-change: transform;
        }

        .theme-switch .theme-switch__spot {
          position: absolute;
          top: 0.75em;
          left: 0.312em;
          width: 0.75em;
          height: 0.75em;
          border-radius: var(--container-radius);
          background-color: var(--spot-color);
          box-shadow: 0em 0.0312em 0.062em rgba(0, 0, 0, 0.25) inset;
        }

        .theme-switch .theme-switch__spot:nth-of-type(2) {
          width: 0.375em;
          height: 0.375em;
          top: 0.937em;
          left: 1.375em;
        }

        .theme-switch .theme-switch__spot:nth-of-type(3) {
          width: 0.25em;
          height: 0.25em;
          top: 0.312em;
          left: 0.812em;
        }

        .theme-switch .theme-switch__clouds {
          width: 1.25em;
          height: 1.25em;
          background-color: var(--clouds-color);
          border-radius: var(--container-radius);
          position: absolute;
          z-index: 1;
          bottom: -0.625em;
          left: 0.312em;
          box-shadow:
            0.937em 0.312em var(--clouds-color),
            -0.312em -0.312em var(--back-clouds-color),
            1.437em 0.375em var(--clouds-color),
            0.5em -0.125em var(--back-clouds-color),
            2.187em 0 var(--clouds-color),
            1.25em -0.062em var(--back-clouds-color),
            2.937em 0.312em var(--clouds-color),
            2em -0.312em var(--back-clouds-color),
            3.625em -0.062em var(--clouds-color),
            2.625em 0em var(--back-clouds-color),
            4.5em -0.312em var(--clouds-color),
            3.375em -0.437em var(--back-clouds-color),
            4.625em -1.75em 0 0.437em var(--clouds-color),
            4em -0.625em var(--back-clouds-color),
            4.125em -2.125em 0 0.437em var(--back-clouds-color);
          transform: translate3d(0, 0, 0);
          transition: transform var(--transition);
          will-change: transform;
          pointer-events: none;
        }

        .theme-switch .theme-switch__stars-container {
          position: absolute;
          z-index: 1;
          color: var(--stars-color);
          top: 50%;
          left: 0.375em;
          width: 2.8em;
          height: auto;
          opacity: 0;
          transform: translate3d(0, -140%, 0);
          transition: transform var(--transition), opacity 0.25s ease;
          will-change: transform, opacity;
          pointer-events: none;
        }

        .theme-switch .theme-switch__checkbox:checked + .theme-switch__container {
          background-color: var(--container-night-bg);
        }

        .theme-switch .theme-switch__checkbox:checked + .theme-switch__container .theme-switch__circle-container {
          transform: translate3d(var(--circle-travel-x), 0, 0);
        }

        .theme-switch .theme-switch__checkbox:checked + .theme-switch__container .theme-switch__moon {
          transform: translate3d(0%, 0, 0);
        }

        .theme-switch .theme-switch__checkbox:checked + .theme-switch__container .theme-switch__clouds {
          transform: translate3d(0, 3.4em, 0);
        }

        .theme-switch .theme-switch__checkbox:checked + .theme-switch__container .theme-switch__stars-container {
          opacity: 1;
          transform: translate3d(0, -50%, 0);
        }

        .theme-switch .theme-switch__checkbox:focus-visible + .theme-switch__container {
          outline: 2px solid var(--app-accent, #6366f1);
          outline-offset: 2px;
        }

        @media (prefers-reduced-motion: reduce) {
          .theme-switch,
          .theme-switch *,
          .theme-switch *::before,
          .theme-switch *::after {
            animation: none !important;
            transition: none !important;
          }
        }
      `}</style>

      <div className={cn("theme-switch", className)}>
        <input
          id={inputId}
          type="checkbox"
          checked={checked}
          onChange={(e) => onCheckedChange(e.target.checked)}
          aria-label={ariaLabel}
          className="theme-switch__checkbox"
        />
        <label
          htmlFor={inputId}
          className="theme-switch__container"
          title={`Switch to ${checked ? "light" : "dark"} theme`}
        >
          <span className="theme-switch__circle-container" aria-hidden="true">
            <span className="theme-switch__sun-moon-container">
              <span className="theme-switch__moon">
                <span className="theme-switch__spot" />
                <span className="theme-switch__spot" />
                <span className="theme-switch__spot" />
              </span>
            </span>
          </span>

          <span className="theme-switch__clouds" aria-hidden="true" />

          <span className="theme-switch__stars-container" aria-hidden="true">
            <svg viewBox="0 0 48 20" fill="currentColor" className="w-full h-auto block">
              {/* 4-point sparkle stars matching the day/night switch */}
              <path d="M5 10c1.6-.3 2.7-1.4 3-3 .3 1.6 1.4 2.7 3 3-1.6.3-2.7 1.4-3 3-.3-1.6-1.4-2.7-3-3z" />
              <path d="M15 5c1.1-.2 1.9-1 2.1-2.1.2 1.1 1 1.9 2.1 2.1-1.1.2-1.9 1-2.1 2.1-.2-1.1-1-1.9-2.1-2.1z" />
              <path d="M23 9.5c1.2-.2 2-1 2.2-2.2.2 1.2 1 2 2.2 2.2-1.2.2-2 1-2.2 2.2-.2-1.2-1-2-2.2-2.2z" />
              <path d="M31 14c1.1-.2 1.9-1 2.1-2.1.2 1.1 1 1.9 2.1 2.1-1.1.2-1.9 1-2.1 2.1-.2-1.1-1-1.9-2.1-2.1z" />
              <path d="M40 5.5c1.1-.2 1.9-1 2.1-2.1.2 1.1 1 1.9 2.1 2.1-1.1.2-1.9 1-2.1 2.1-.2-1.1-1-1.9-2.1-2.1z" />
              <path d="M41.5 13c1.1-.2 1.9-1 2.1-2.1.2 1.1 1 1.9 2.1 2.1-1.1.2-1.9 1-2.1 2.1-.2-1.1-1-1.9-2.1-2.1z" />
            </svg>
          </span>
        </label>
      </div>
    </>
  );
}