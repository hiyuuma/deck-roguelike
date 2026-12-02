// 3.4 C案の逃げ道: 名前付きの custom ハンドラ。
// Phase 2 の40種は R1・R4 も DSL（moveCards の属性フィルタ、式のフラグ）で表せたため、登録数は0。
import type { EffectCtx } from '../model/types';
import type { Eng } from '../combat/engine';

export type CustomHandler = (eng: Eng, ctx: EffectCtx, params: Record<string, unknown>) => void;

export const CUSTOM_HANDLERS: Record<string, CustomHandler> = {};
