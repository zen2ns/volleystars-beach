import { runCase } from './sim-tests.js';
onmessage = (e) => postMessage({ id: e.data.id, ...runCase(e.data) });
