import { DEFAULT_KEYBINDINGS } from '../shared/catalog.ts';
import type { KeyBindings } from '../shared/types.ts';

const PLAYER_ID_KEY = 'scrap_gear_player_id';
const KEYBINDS_KEY = 'scrap_gear_keybinds';
const AUDIO_KEY = 'scrap_gear_audio';

export interface AudioSettings {
  enabled: boolean;
  volume: number; // 0..1
}

export function getOrCreatePlayerId(): string {
  try {
    let id = localStorage.getItem(PLAYER_ID_KEY);
    if (!id) {
      const rand = Math.random().toString(36).slice(2, 10);
      const ts = Date.now().toString(36);
      id = `sg_${ts}_${rand}`;
      localStorage.setItem(PLAYER_ID_KEY, id);
    }
    return id;
  } catch {
    return `sg_temp_${Math.floor(Math.random() * 100000)}`;
  }
}

export function loadKeyBindings(): KeyBindings {
  try {
    const raw = localStorage.getItem(KEYBINDS_KEY);
    if (raw) {
      return { ...DEFAULT_KEYBINDINGS, ...(JSON.parse(raw) as Partial<KeyBindings>) };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_KEYBINDINGS };
}

export function saveKeyBindings(kb: KeyBindings) {
  try {
    localStorage.setItem(KEYBINDS_KEY, JSON.stringify(kb));
  } catch {
    // ignore
  }
}

export function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(AUDIO_KEY);
    if (raw) {
      return { enabled: true, volume: 0.45, ...(JSON.parse(raw) as Partial<AudioSettings>) };
    }
  } catch {
    // ignore
  }
  return { enabled: true, volume: 0.45 };
}

export function saveAudioSettings(settings: AudioSettings) {
  try {
    localStorage.setItem(AUDIO_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
