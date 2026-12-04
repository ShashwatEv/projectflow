import type { CSSProperties } from 'react';

export interface LanyardProps {
  frontImage?: string;
  backImage?: string;
  backBadgeImage?: string;
  avatarImage?: string;
  imageFit?: 'cover' | 'contain';
  cardColor?: string;
  cardOpacity?: number;
  orientation?: 'portrait' | 'landscape';
  finish?: 'glossy' | 'matte' | 'holographic' | 'metallic';
  cornerRadius?: number;
  size?: number;
  anchor?: 'left' | 'center' | 'right';
  strapLength?: number;
  strapImage?: string;
  strapColor?: string;
  strapWidth?: number;
  metal?: 'silver' | 'gold' | 'graphite';
  gravity?: number;
  damping?: number;
  elasticity?: number;
  breeze?: number;
  interactive?: boolean;
  intro?: boolean;
  className?: string;
  style?: CSSProperties;
}

declare function Lanyard(props: LanyardProps): JSX.Element;

export default Lanyard;
