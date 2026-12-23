import { writable } from 'svelte/store';
import { getSetting, setSetting, getAllSettings } from '$lib/tauri';

// Start from the last theme used, so the first paint already has the right colours
function savedTheme(): string {
  try { return localStorage.getItem('jotv.theme') ?? 'dark'; } catch { return 'dark'; }
}
export const theme = writable<string>(savedTheme());
export const externalPlayer = writable<string>('');
export const externalPlayerPath = writable<string>('');
export const downloadDir = writable<string>('');
/** Offer to download a video link as soon as it is copied (off until the saved value is read) */
export const clipboardLinks = writable(false);
export const settingsLoading = writable(false);

export async function loadSettings() {
  settingsLoading.set(true);
  try {
    const all = await getAllSettings();
    const map = new Map(all);

    theme.set(map.get('theme') ?? 'dark');
    externalPlayer.set(map.get('external_player') ?? '');
    externalPlayerPath.set(map.get('external_player_path') ?? '');
    downloadDir.set(map.get('download_dir') ?? '');
    clipboardLinks.set(map.get('clipboard_links') !== '0');
  } catch (e) {
    console.error('Failed to load settings:', e);
  } finally {
    settingsLoading.set(false);
  }
}

export async function updateSetting(key: string, value: string) {
  try {
    await setSetting(key, value);
    // Update local store
    switch (key) {
      case 'theme':
        theme.set(value);
        break;
      case 'external_player':
        externalPlayer.set(value);
        break;
      case 'external_player_path':
        externalPlayerPath.set(value);
        break;
      case 'download_dir':
        downloadDir.set(value);
        break;
      case 'clipboard_links':
        clipboardLinks.set(value !== '0');
        break;
    }
  } catch (e) {
    console.error('Failed to update setting:', e);
  }
}
