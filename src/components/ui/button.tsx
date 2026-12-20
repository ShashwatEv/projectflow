'use client';

import type * as React from 'react';
import { Button as BaseButton } from '@base-ui/react/button';
import { LiquiGlass, type LiquiGlassProps } from '@liqui-design/glass';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const glassButtonVariants = cva(
  'group inline-flex cursor-pointer select-none outline-none transition-[transform,box-shadow] duration-150 data-[pressed]:scale-[0.97] active:scale-[0.97] data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 focus-visible:shadow-[0_0_0_3.5px_color-mix(in_srgb,var(--lq-accent)_50%,transparent)]',
);

const glassButtonContentVariants = cva(
  'inline-flex grow items-center justify-center font-medium leading-tight whitespace-nowrap group-hover:bg-[color-mix(in_srgb,var(--lq-highlight)_40%,transparent)] group-data-[disabled]:bg-transparent',
  {
    variants: {
      size: {
        sm: 'gap-1.5 px-3.5 py-1.5 text-[13px]',
        md: 'gap-[7px] px-[18px] py-[10px] text-[13px]',
        icon: 'size-9 p-0',
      },
    },
    defaultVariants: { size: 'md' },
  },
);

const solidButtonVariants = cva(
  cn(
    'lq-squircle inline-flex cursor-pointer select-none items-center justify-center',
    'border-none font-medium whitespace-nowrap text-white',
    'outline-none transition-[background-color,transform] duration-150',
    'data-[pressed]:scale-[0.97] active:scale-[0.97]',
    'focus-visible:outline-2 focus-visible:outline-offset-[3px]',
    'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50',
  ),
  {
    variants: {
      variant: {
        glass: '',
        accent: cn(
          'bg-[var(--lq-accent)]',
          'hover:not-data-disabled:bg-[color-mix(in_srgb,white_14%,var(--lq-accent))]',
          'focus-visible:outline-[color-mix(in_srgb,var(--lq-accent)_70%,transparent)]',
        ),
        danger: cn(
          'bg-[var(--lq-danger)]',
          'hover:not-data-disabled:bg-[color-mix(in_srgb,white_14%,var(--lq-danger))]',
          'focus-visible:outline-[color-mix(in_srgb,var(--lq-danger)_70%,transparent)]',
        ),
      },
      size: {
        sm: 'gap-1.5 px-3.5 py-1.5 text-[13px] leading-tight',
        md: 'gap-[7px] px-[18px] py-[10px] text-[13px] leading-tight',
        icon: 'size-9 p-0',
      },
    },
    defaultVariants: { variant: 'accent', size: 'md' },
  },
);

const SOLID_HEIGHT = { sm: 28, md: 36, icon: 36 } as const;

const BUTTON_GLASS = {
  radius: 18,
  blur: 1,
  refraction: 60,
  bezel: 14,
} satisfies Partial<LiquiGlassProps>;

export interface ButtonProps
  extends BaseButton.Props,
    VariantProps<typeof solidButtonVariants> {
  glass?: Partial<LiquiGlassProps>;
}

export function Button({
  variant = 'glass',
  size = 'md',
  glass,
  className,
  style,
  ...props
}: ButtonProps) {
  if (variant !== 'glass') {
    return (
      <BaseButton
        {...props}
        style={{
          ['--lq-r' as string]: `${glass?.radius ?? BUTTON_GLASS.radius}px`,
          ['--lq-h' as string]: `${SOLID_HEIGHT[size ?? 'md']}px`,
          ...(style as React.CSSProperties),
        }}
        className={cn(solidButtonVariants({ variant, size }), className)}
      />
    );
  }

  return (
    <BaseButton
      {...props}
      style={style}
      nativeButton={false}
      className={cn(glassButtonVariants(), className)}
      render={
        <LiquiGlass
          {...BUTTON_GLASS}
          {...glass}
          contentClassName={glassButtonContentVariants({ size })}
        />
      }
    />
  );
}

export { solidButtonVariants as buttonVariants };