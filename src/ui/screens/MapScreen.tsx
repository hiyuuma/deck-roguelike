// 4章 マップ画面。下から上へ登る。進めるノードだけが押せる。
import { useEffect, useRef } from 'preact/hooks';
import { availableNodes } from '../../core/run/run';
import type { GameState, MapNode, NodeType } from '../../core/model/types';
import { send } from '../store';

const SYMBOL: Record<NodeType, string> = { battle: '戦', elite: '強', rest: '休', shop: '商', event: '事', boss: '主' };
const NAME: Record<NodeType, string> = { battle: '戦闘', elite: '強敵', rest: '休憩所', shop: '商店', event: '出来事', boss: '塔守' };
const W = 360, ROW = 68, PAD = 46;
const pos = (n: MapNode) => ({ x: n.type === 'boss' ? W / 2 : 30 + n.col * 50, y: PAD + (15 - n.floor) * ROW });

export function MapScreen({ s }: { s: GameState }) {
  const nodes = Object.values(s.run.map.nodes);
  const avail = new Set(availableNodes(s).map((n) => n.id));
  const visited = new Set(s.run.visited);
  const H = PAD * 2 + 14 * ROW;
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = wrap.current?.querySelector('.node-avail');
    el?.scrollIntoView({ block: 'center' });
  }, [s.run.nodeId]);
  const pathEdge = (a: string, b: string) => visited.has(a) && visited.has(b);
  return (
    <div class="map" ref={wrap}>
      <p class="map-hint">{s.run.floor === 0 ? '1階のノードを選んで塔に入る' : '次に進むノードを選ぶ'}</p>
      <svg class="map-svg" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="塔の地図">
        {nodes.flatMap((n) => n.next.map((id) => {
          const m = s.run.map.nodes[id];
          const a = pos(n), b = pos(m);
          const cls = pathEdge(n.id, id) ? 'edge edge-done' : n.id === s.run.nodeId ? 'edge edge-next' : 'edge';
          return <line key={`${n.id}>${id}`} class={cls} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
        }))}
        {nodes.map((n) => {
          const p = pos(n);
          const ok = avail.has(n.id);
          const cls = `node node-${n.type}${ok ? ' node-avail' : ''}${visited.has(n.id) ? ' node-visited' : ''}${n.id === s.run.nodeId ? ' node-here' : ''}`;
          const r = n.type === 'boss' ? 28 : 19;
          return (
            <g key={n.id} data-node={n.id} class={cls} role={ok ? 'button' : undefined} tabIndex={ok ? 0 : undefined}
              aria-label={`${n.floor}階 ${NAME[n.type]}${ok ? '（進める）' : ''}`}
              onClick={ok ? () => send({ type: 'ChooseNode', nodeId: n.id }) : undefined}
              onKeyDown={ok ? (e) => { if (e.key === 'Enter' || e.key === ' ') send({ type: 'ChooseNode', nodeId: n.id }); } : undefined}>
              <circle cx={p.x} cy={p.y} r={r + 4} class="node-hit" />
              <circle cx={p.x} cy={p.y} r={r} class="node-disc" />
              <text x={p.x} y={p.y} class="node-sym" dominant-baseline="central" text-anchor="middle">{SYMBOL[n.type]}</text>
            </g>
          );
        })}
      </svg>
      <ul class="map-legend">
        {(Object.keys(SYMBOL) as NodeType[]).map((t) => <li key={t}><span class={`legend-sym node-${t}`}>{SYMBOL[t]}</span>{NAME[t]}</li>)}
      </ul>
    </div>
  );
}
