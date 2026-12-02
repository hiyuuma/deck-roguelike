// 8.6 セーブ: 往復、:prev への退避と復旧、破損時、移行関数
import { describe, expect, it } from 'vitest';
import { clearRun, deserialize, KEY_PREV, KEY_RUN, loadRun, MIGRATIONS, saveRun, serialize, type KV } from '../src/core/save/save';
import { dispatch } from '../src/core/engine';
import { SCHEMA_VERSION } from '../src/core/run/run';

class Mem implements KV {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

const fresh = () => dispatch(null, { type: 'NewRun', seed: 'SAVE' }).state;

describe('セーブ（8.6）', () => {
  it('保存して読み込むと同じ状態に戻る', () => {
    const kv = new Mem();
    const s = fresh();
    saveRun(kv, s, 1);
    const r = loadRun(kv);
    expect(r.ok && r.state).toEqual(s);
  });
  it('書き込む直前に1つ前の内容を :prev に退避する', () => {
    const kv = new Mem();
    const s1 = fresh();
    saveRun(kv, s1, 1);
    const first = kv.getItem(KEY_RUN);
    saveRun(kv, s1, 2);
    expect(kv.getItem(KEY_PREV)).toBe(first);
  });
  it('本体が壊れていたら :prev から再開する', () => {
    const kv = new Mem();
    saveRun(kv, fresh(), 1);
    saveRun(kv, fresh(), 2);
    kv.setItem(KEY_RUN, '{broken');
    const r = loadRun(kv);
    expect(r.ok && r.from).toBe('prev');
  });
  it('両方読めなければ broken、無ければ none', () => {
    const kv = new Mem();
    expect(loadRun(kv)).toEqual({ ok: false, reason: 'none' });
    kv.setItem(KEY_RUN, 'x');
    kv.setItem(KEY_PREV, JSON.stringify({ schemaVersion: 1, savedAt: 0, state: { nope: true } }));
    expect(loadRun(kv)).toEqual({ ok: false, reason: 'broken' });
    clearRun(kv);
    expect(loadRun(kv).ok).toBe(false);
  });
  it('古い schemaVersion は移行関数を順に適用する', () => {
    const s = fresh();
    const old = JSON.parse(serialize(s, 0));
    old.schemaVersion = SCHEMA_VERSION - 1;
    old.state.schemaVersion = SCHEMA_VERSION - 1;
    old.state.legacy = true;
    MIGRATIONS[SCHEMA_VERSION - 1] = (st) => { delete st.legacy; st.migrated = true; return st; };
    try {
      const loaded: any = deserialize(JSON.stringify(old));
      expect(loaded.migrated).toBe(true);
      expect(loaded.schemaVersion).toBe(SCHEMA_VERSION);
    } finally {
      delete MIGRATIONS[SCHEMA_VERSION - 1];
    }
  });
  it('セーブには札の定義の数値を保存しない（defId と強化の有無だけ）', () => {
    const json = JSON.parse(serialize(fresh(), 0));
    expect(Object.keys(json.state.run.deck[0]).sort()).toEqual(['defId', 'uid', 'upgraded']);
  });
});
