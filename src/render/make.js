// Turns one LOOKS entry into the finished numbers of a body: slow, so it normally runs on a background thread (maker.js).
import { setDetail, Skin } from './shapes.js';
import { head } from './head.js';
import { dress } from './body.js';

// In small slices, for when it has to share a thread with the game.
export function* make(look) { const skin = new Skin(); setDetail(0.7); yield* dress(skin, look); setDetail(0.72); head(skin, look); return skin.pack(); }

export function makeNow(look) {
  const job = make(look); let r;
  do r = job.next(); while (!r.done);
  setDetail(1);
  return r.value;
}
