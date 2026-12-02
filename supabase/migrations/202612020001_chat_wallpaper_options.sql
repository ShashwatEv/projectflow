alter table public.workspace_channel_preferences
  add column if not exists wallpaper_url text;

alter table public.workspace_channel_preferences
  drop constraint if exists workspace_channel_preferences_wallpaper_check;

alter table public.workspace_channel_preferences
  add constraint workspace_channel_preferences_wallpaper_check
  check (
    wallpaper in (
      'whatsapp',
      'telegram',
      'subtle-grid',
      'dots',
      'gradient',
      'minimal',
      'cyberpunk',
      'cherry-blossom',
      'city-skyline',
      'night-sky',
      'mountains',
      'forest-mist',
      'ocean-sunset',
      'custom'
    )
  );
