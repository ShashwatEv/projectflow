import { describe, expect, it } from 'vitest';
import {
  getChatTextThemeOption,
  getChatWallpaperSurface,
  isChatTextTheme,
  isChatWallpaper,
  isValidChatWallpaperUrl,
} from '../chatThemes';

describe('chat theme options', () => {
  it('accepts only supported wallpaper and text theme identifiers', () => {
    expect(isChatWallpaper('default')).toBe(true);
    expect(isChatWallpaper('ocean-sunset')).toBe(true);
    expect(isChatWallpaper('custom')).toBe(true);
    expect(isChatWallpaper('unknown')).toBe(false);
    expect(isChatTextTheme('teal')).toBe(true);
    expect(isChatTextTheme('unknown')).toBe(false);
    expect(getChatTextThemeOption('default').name).toBe('Default');
  });

  it('uses the workspace background for the default wallpaper', () => {
    expect(getChatWallpaperSurface('default')).toEqual({ className: 'bg-transparent' });
  });

  it('renders the selected scenery wallpaper as a background image', () => {
    const surface = getChatWallpaperSurface('mountains');

    expect(surface.className).toContain('bg-cover');
    expect(surface.style?.backgroundImage).toContain('images.unsplash.com');
  });

  it('accepts only HTTP and HTTPS custom image URLs', () => {
    expect(isValidChatWallpaperUrl(' https://example.com/image.jpg ')).toBe(true);
    expect(isValidChatWallpaperUrl('http://example.com/image.jpg')).toBe(true);
    expect(isValidChatWallpaperUrl('javascript:alert(1)')).toBe(false);
    expect(isValidChatWallpaperUrl('data:image/png;base64,abc')).toBe(false);
    expect(isValidChatWallpaperUrl('not a URL')).toBe(false);

    const unsafeSurface = getChatWallpaperSurface('custom', 'javascript:alert(1)');
    expect(unsafeSurface.style?.backgroundImage).toBeUndefined();
  });
});
