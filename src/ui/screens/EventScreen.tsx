import { EVENTS } from '../../core/data/events';
import { runCondOk } from '../../core/run/run';
import type { GameState } from '../../core/model/types';
import { send } from '../store';

export function EventScreen({ s }: { s: GameState }) {
  const ev = s.event!;
  const def = EVENTS[ev.id];
  return (
    <div class="page">
      <h2>{def.title}</h2>
      <p class="event-body">{def.body}</p>
      {ev.chosen === null ? (
        <div class="choice-list">
          {def.choices.map((c, i) => {
            const ok = runCondOk(s, c.condition);
            return (
              <button type="button" key={i} class="btn btn-choice" disabled={!ok} onClick={() => send({ type: 'EventChoose', index: i })}>
                {ok ? c.label : (c.disabledLabel ?? c.label)}
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <p class="event-result">{ev.resultText}</p>
          <div class="page-actions">
            <button type="button" class="btn btn-primary" onClick={() => send({ type: 'LeaveEvent' })}>先へ進む</button>
          </div>
        </>
      )}
    </div>
  );
}
