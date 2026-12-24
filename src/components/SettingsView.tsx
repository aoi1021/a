import { useEffect, useState } from 'react';
import { Keyboard, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { DEFAULT_KEYBINDINGS, formatKeyCode } from '../../shared/catalog.ts';
import type { KeyBindings } from '../../shared/types.ts';
import { sound } from '../audio.ts';
import { saveAudioSettings, type AudioSettings } from '../storage.ts';

interface Props {
  bindings: KeyBindings;
  onChangeBindings: (next: KeyBindings) => void;
}

const BIND_ITEMS: Array<{ key: keyof KeyBindings; label: string; note: string }> = [
  { key: 'up', label: '前進（メイン）', note: '初期: W' },
  { key: 'down', label: '後退（メイン）', note: '初期: S' },
  { key: 'left', label: '左旋回（メイン）', note: '初期: A' },
  { key: 'right', label: '右旋回（メイン）', note: '初期: D' },
  { key: 'upAlt', label: '前進（サブ）', note: '初期: ↑' },
  { key: 'downAlt', label: '後退（サブ）', note: '初期: ↓' },
  { key: 'leftAlt', label: '左旋回（サブ）', note: '初期: ←' },
  { key: 'rightAlt', label: '右旋回（サブ）', note: '初期: →' },
  { key: 'ads', label: 'ADS展開（長押し）', note: '最高速-20% / 武器露出' },
  { key: 'fire', label: '発射（ADS中のみ）', note: '初期: 左クリック' },
  { key: 'dash', label: 'ダッシュ（瞬間加速）', note: 'CD 3.0s / 初期: 右クリック' },
  { key: 'reload', label: '手動リロード', note: '初期: R' },
  { key: 'camera', label: '視点切替', note: '初期: V（一人称 / 三人称 / 見下ろし）' },
  { key: 'cameraOrbit', label: '視点回転（長押し）', note: '初期: 中クリック' },
  { key: 'cameraZoomIn', label: 'ズームイン', note: '初期: ホイール上' },
  { key: 'cameraZoomOut', label: 'ズームアウト', note: '初期: ホイール下' },
];

export function SettingsView({ bindings, onChangeBindings }: Props) {
  const [capturing, setCapturing] = useState<keyof KeyBindings | null>(null);
  const [audio, setAudio] = useState<AudioSettings>(sound.getSettings());

  useEffect(() => {
    if (!capturing) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturing(null);
        return;
      }
      onChangeBindings({ ...bindings, [capturing]: e.code });
      setCapturing(null);
      sound.playClick();
    };

    const onMouseDown = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const code = `Mouse${e.button}`;
      onChangeBindings({ ...bindings, [capturing]: code });
      setCapturing(null);
      sound.playClick();
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onChangeBindings({
        ...bindings,
        [capturing]: e.deltaY < 0 ? 'WheelUp' : 'WheelDown',
      });
      setCapturing(null);
      sound.playClick();
    };

    const onCtx = (e: MouseEvent) => e.preventDefault();

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
    window.addEventListener('contextmenu', onCtx, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('wheel', onWheel, true);
      window.removeEventListener('contextmenu', onCtx, true);
    };
  }, [capturing, bindings, onChangeBindings]);

  const updateAudio = (patch: Partial<AudioSettings>) => {
    const next = { ...audio, ...patch };
    setAudio(next);
    sound.setSettings(next);
    saveAudioSettings(next);
  };

  return (
    <div className="page-wrap" style={{ maxWidth: 820 }}>
      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-header">
          <div className="panel-title">
            <Volume2 size={18} color="var(--amber)" /> サウンド設定
          </div>
          <button
            className={`btn btn-sm ${audio.enabled ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => updateAudio({ enabled: !audio.enabled })}
          >
            {audio.enabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            {audio.enabled ? 'ON' : 'ミュート'}
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ fontSize: 13, color: 'var(--text-dim)', minWidth: 80 }}>効果音音量</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={audio.volume}
            onChange={(e) => updateAudio({ volume: Number(e.target.value) })}
            style={{ flex: 1 }}
          />
          <strong style={{ minWidth: 44, textAlign: 'right' }}>{Math.round(audio.volume * 100)}%</strong>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <Keyboard size={18} color="var(--amber)" /> 操作キー・マウス再割り当て
          </div>
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => {
              sound.playClick();
              onChangeBindings({ ...DEFAULT_KEYBINDINGS });
            }}
          >
            <RotateCcw size={13} /> 初期設定に戻す
          </button>
        </div>

        <p style={{ fontSize: 12.5, color: 'var(--text-dim)', marginBottom: 14 }}>
          各項目をクリックして、割り当てたいキー、マウスボタン、またはホイールを操作してください（Escでキャンセル）。ADS中のみ発砲でき、砲塔はマウスに追従します。視点切替・回転・ズームも再割り当てできます。
        </p>

        {BIND_ITEMS.map((item) => {
          const isCap = capturing === item.key;
          return (
            <div key={item.key} className="settings-row">
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700 }}>{item.label}</div>
                <div style={{ fontSize: 11, color: 'var(--text-mute)' }}>{item.note}</div>
              </div>
              <button
                className={`btn btn-sm ${isCap ? 'btn-primary' : ''}`}
                style={{ minWidth: 130 }}
                onClick={() => setCapturing(isCap ? null : item.key)}
              >
                {isCap ? '入力待ち...' : formatKeyCode(bindings[item.key])}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
