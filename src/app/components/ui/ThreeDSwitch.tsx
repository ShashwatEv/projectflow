"use client";

import * as React from "react";
import { cn } from "./utils";

export type ThreeDSwitchColor = "red" | "green" | "blue" | "purple" | "orange";
export type ThreeDSwitchSize = "sm" | "md" | "lg";

export interface ThreeDSwitchProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size" | "type" | "onChange"> {
  size?: ThreeDSwitchSize;
  switchSize?: ThreeDSwitchSize;
  color?: ThreeDSwitchColor;
  label?: string;
  description?: string;
  onChange?:
    | ((checked: boolean) => void)
    | React.ChangeEventHandler<HTMLInputElement>;
  onCheckedChange?: (checked: boolean) => void;
}

const colorStyles: Record<
  ThreeDSwitchColor,
  { base: string; dark: string; light: string; glow: string }
> = {
  red: {
    base: "#ef4444",
    dark: "#991b1b",
    light: "#fca5a5",
    glow: "rgba(239, 68, 68, 0.45)",
  },
  green: {
    base: "#22c55e",
    dark: "#166534",
    light: "#86efac",
    glow: "rgba(34, 197, 94, 0.45)",
  },
  blue: {
    base: "#3b82f6",
    dark: "#1e40af",
    light: "#93c5fd",
    glow: "rgba(59, 130, 246, 0.45)",
  },
  purple: {
    base: "#a855f7",
    dark: "#6b21a8",
    light: "#d8b4fe",
    glow: "rgba(168, 85, 247, 0.45)",
  },
  orange: {
    base: "#f97316",
    dark: "#9a3412",
    light: "#fdba74",
    glow: "rgba(249, 115, 22, 0.45)",
  },
};

export function ThreeDSwitch({
  className,
  size,
  switchSize = "md",
  color = "red",
  label,
  description,
  id,
  checked,
  defaultChecked,
  onChange,
  onCheckedChange,
  disabled,
  ...props
}: ThreeDSwitchProps) {
  const generatedId = React.useId();
  const switchId = id ?? generatedId;
  const colors = colorStyles[color];
  const effectiveSize = size ?? switchSize;

  const isControlled = typeof checked === "boolean";
  const [uncontrolledChecked, setUncontrolledChecked] = React.useState(
    Boolean(defaultChecked)
  );
  const isChecked = isControlled ? checked : uncontrolledChecked;

  const width = effectiveSize === "sm" ? 36 : effectiveSize === "md" ? 48 : 60;
  const height = Math.round(width * 0.62);
  const pivotDepth = Math.round(width * 0.12);

  const cssVars = React.useMemo(
    () =>
      ({
        "--switch-width": `${width}px`,
        "--switch-height": `${height}px`,
        "--pivot-depth": `${pivotDepth}px`,
        "--color-base": colors.base,
        "--color-dark": colors.dark,
        "--color-light": colors.light,
        "--color-glow": colors.glow,
      }) as React.CSSProperties,
    [width, height, pivotDepth, colors]
  );

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextChecked = event.target.checked;
    if (!isControlled) {
      setUncontrolledChecked(nextChecked);
    }
    onCheckedChange?.(nextChecked);
    if (onChange) {
      (onChange as (arg: boolean | React.ChangeEvent<HTMLInputElement>) => void)(
        nextChecked
      );
    }
  };

  return (
    <label
      htmlFor={switchId}
      style={cssVars}
      className={cn(
        "inline-flex items-center gap-3 select-none",
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        className
      )}
    >
      <div
        className="relative shrink-0"
        style={{
          width: "var(--switch-width)",
          height: "var(--switch-height)",
          perspective: "600px",
        }}
      >
        <input
          type="checkbox"
          id={switchId}
          checked={isChecked}
          onChange={handleInputChange}
          disabled={disabled}
          className="peer sr-only"
          {...props}
        />

        {/* 3D recessed housing well */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full border border-black/15 transition-colors duration-200 dark:border-white/10"
          style={{
            background: isChecked
              ? `linear-gradient(180deg, ${colors.dark} 0%, ${colors.base} 100%)`
              : undefined,
            boxShadow: isChecked
              ? `inset 0 2px 6px rgba(0, 0, 0, 0.35), 0 0 14px ${colors.glow}`
              : "inset 0 2px 6px rgba(15, 23, 42, 0.22)",
          }}
        />

        {/* Tilting 3D rocker / actuator cap */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[3px] flex items-center rounded-full transition-all duration-300 ease-out motion-reduce:transition-none"
          style={{
            transformStyle: "preserve-3d",
            transform: isChecked
              ? `translateZ(var(--pivot-depth)) rotateX(12deg)`
              : `translateZ(calc(var(--pivot-depth) * 0.5)) rotateX(-12deg)`,
          }}
        >
          {/* Top specular sheen */}
          <span
            className="pointer-events-none absolute inset-x-1 top-0 h-1/2 rounded-t-full opacity-45"
            style={{
              background:
                "linear-gradient(180deg, rgba(255,255,255,0.65) 0%, rgba(255,255,255,0) 100%)",
            }}
          />

          {/* Sliding 3D knob */}
          <span
            className="relative z-10 block h-full aspect-square rounded-full border border-black/10 transition-transform duration-300 ease-out motion-reduce:transition-none"
            style={{
              background: isChecked
                ? `linear-gradient(145deg, ${colors.light} 0%, ${colors.base} 65%, ${colors.dark} 100%)`
                : "linear-gradient(145deg, #ffffff 0%, #f1f5f9 65%, #cbd5e1 100%)",
              transform: isChecked
                ? `translateX(calc(var(--switch-width) - var(--switch-height))) translateZ(4px)`
                : "translateX(0px) translateZ(2px)",
              boxShadow: isChecked
                ? `0 4px 10px rgba(0, 0, 0, 0.35), 0 0 12px ${colors.glow}, inset 0 1px 1px rgba(255,255,255,0.7)`
                : "0 3px 7px rgba(15, 23, 42, 0.25), 0 1px 2px rgba(15, 23, 42, 0.15), inset 0 1px 1px rgba(255,255,255,0.95)",
            }}
          />
        </span>

        {/* Focus ring synced to hidden checkbox */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-0.5 rounded-full ring-0 ring-indigo-500/60 transition-shadow peer-focus-visible:ring-2"
        />
      </div>

      {(label || description) && (
        <span className="flex flex-col leading-tight">
          {label && (
            <span className="text-sm font-medium text-gray-900 dark:text-white">
              {label}
            </span>
          )}
          {description && (
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {description}
            </span>
          )}
        </span>
      )}
    </label>
  );
}