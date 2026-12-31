// Background thread: gets a look, answers with the finished body. The game never waits for it and never has to clear up after it.
import { makeNow } from './make.js';

onmessage = ({ data: { id, look } }) => {
  const body = makeNow(look);
  postMessage({ id, body }, [body.index.buffer, ...Object.values(body.parts).map(([a]) => a.buffer)]);
};
postMessage({ ready: true });
