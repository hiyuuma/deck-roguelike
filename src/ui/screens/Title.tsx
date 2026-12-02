import { useState } from 'preact/hooks';
import { meta, randomSeed, resume, savedRunInfo, send } from '../store';

export function Title({ notice }: { notice: string | null }) {
  const saved = savedRunInfo();
  const m = meta();
  const [seed, setSeed] = useState('');
  const start = () => send({ type: 'NewRun', seed: seed.trim().toUpperCase() || randomSeed() });
  return (
    <div class="title">
      <div class="title-mark" aria-hidden="true">封</div>
      <h1>封札の塔</h1>
      <p class="title-sub">陰陽師見習いの灯は、師から譲られた十枚の札を手に、妖の棲む逆月塔へ挑む。</p>
      {notice && <p class="notice" role="alert">{notice}</p>}
      <div class="stack title-actions">
        {saved && (
          <button type="button" class="btn btn-primary" onClick={() => resume()}>
            続きから<span class="btn-sub">{saved.floor === 0 ? '塔の入口' : `${saved.floor}階`}・HP {saved.hp}/{saved.maxHp}</span>
          </button>
        )}
        <button type="button" class={`btn ${saved ? '' : 'btn-primary'}`} onClick={start}>
          {saved ? '新しく始める（今のランは消える）' : '新しく始める'}
        </button>
        <label class="seed-input">
          <span>シード（空欄なら自動）</span>
          <input type="text" value={seed} maxLength={24} autocomplete="off" spellcheck={false}
            onInput={(e) => setSeed((e.target as HTMLInputElement).value)} placeholder="例：AKARI2026" />
        </label>
      </div>
      {m.runs > 0 && <p class="muted">これまで {m.runs} 回挑み、{m.wins} 回塔守を倒した。</p>}
    </div>
  );
}
