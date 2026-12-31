// Every value you might want to tune lives here. Distances are metres, times are seconds.

export const CONFIG = {
  // What the start menu shows the first time someone opens the game.
  defaults: {
    teamSize: 2,          // 2 to 6
    difficulty: 'medium', // easy | medium | hard
    points: 15,           // 7 | 11 | 15 | 21
    sensitivity: 1,
    look: 0,              // index into LOOKS (looks.js)
    muted: false,
    quality: 'high',      // high | low
  },

  match: { winBy: 2, pointPause: 2.1, readyTime: 1.1 },

  court: {
    // half width / half length for each team size
    size: {
      2: { w: 4.0, l: 8.0 },
      3: { w: 4.25, l: 8.0 },
      4: { w: 4.5, l: 8.5 },
      5: { w: 4.75, l: 8.75 },
      6: { w: 5.0, l: 9.0 },
    },
    netTop: 2.3,
    netBottom: 1.35,
    antenna: 0.3,         // how far past the sideline a ball may still cross
  },

  ball: { r: 0.2, g: 9 },

  player: {
    speed: 5.7,
    accel: 42,
    jumpV: 5.6,
    g: 14,
    reachGround: 1.25,    // how far away you can pass or set from
    reachAir: 1.15,       // hand to ball distance for a spike
    hand: 1.95,           // height of the raised hands above the feet
    swingWindow: 0.42,    // a press this early still counts
    perfect: 0.8,         // timing quality that counts as PERFECT
    assist: 2.6,          // m/s of gentle pull towards the ball while swinging
    diveSpeed: 7.5,
    diveTime: 0.34,
    diveRecover: 0.5,
    blockHalfWidth: 0.6,
    hold: { bump: 0.05, dive: 0.04, set: 0.075, spike: 0.035 },   // how long the ball presses against the hands or arms
    fiveGap: 0.8,         // how far apart two people stand for a high five
  },

  human: {
    spikeSlow: 11.5, spikeFast: 17,
    setShare: 0.62,       // how often a teammate sets you rather than somebody else (3v3 and up)
    setRunYou: 3, setRunOthers: 2,   // at most this many sets in a row to you, or to the others
    receiveBias: 0.25,    // seconds of head start when deciding whose ball it is
    nearer: 0.4,          // a teammate this much closer to the ball (metres) takes it instead of you
  },

  // Aiming: the mouse turns your view left or right, and serves and spikes go the way you look.
  aim: {
    view: 14, serve: 9,                                   // furthest turn to each side, in degrees
    // how deep shots land, as a share of the far court: anywhere in this range, or the short one while S is held
    depth: { spike: [0.4, 0.84], serve: [0.42, 0.86], over: [0.3, 0.8] },
    short: { spike: [0.3, 0.42], serve: [0.3, 0.42], over: [0.2, 0.34] },
    tip: 3.2,                                             // metres past the net
  },

  shot: {
    passApex: 4.7, setApex: 4.7, overApex: 4.3,
    spikeY: 2.95,         // ball height the AI spikes at
    serveY: 2.2,
    setY: 2.05,           // ball height for an overhead set
    setterZ: 1.5,         // distance from the net the first pass aims for
    attackZ: 1.6,         // the best distance from the net for a set: a step off it. Setters aim here
    setOff: 0.5,          // how far sets stray from that, closer or deeper, for an average setter
    setOffControl: 0.6,   // how much a setter's control shrinks (or grows) that
    setWide: 0.35,        // how far they stray to either side
    tight: 0.9,           // a spike this close to the net is the easiest to block; the danger is gone at attackZ
    openBlock: 0.32,      // size of the block against a spike with room around the hands, compared with a full one
    tightBlock: 0.88,     // how much bigger and firmer the block is against a tight spike
    deepFrom: 1.8, deepTo: 2.8,   // spikes from further back than this get weaker and flatter, most at deepTo
    deepPower: 0.45, deepAngle: 0.25,   // share of the power lost there, and how much of the short, steep court is out of reach
  },

  // speed: run speed · react: delay before moving · q: ball control 0..1 · aimErr: metres
  // spike: m/s · options: targets considered · whiff: misses on fast balls · netErr: spikes into net
  // block: chance to go up · serveErr: metres · servePower 0..1 · judge: metres misjudging out balls
  skill: {
    easy:   { speed: 4.0, react: 0.36, q: 0.62, aimErr: 0.9,  spike: 9.5,  options: 1, whiff: 1.35, netErr: 0.13, block: 0.35, serveErr: 1.3, servePower: 0.2,  judge: 0.8 },
    medium: { speed: 4.7, react: 0.26, q: 0.76, aimErr: 0.7,  spike: 12,   options: 3, whiff: 0.92, netErr: 0.1,  block: 0.65, serveErr: 1.1, servePower: 0.5,  judge: 0.4 },
    hard:   { speed: 5.4, react: 0.18, q: 0.87, aimErr: 0.5,  spike: 14.5, options: 7, whiff: 0.74, netErr: 0.07, block: 0.9,  serveErr: 0.85, servePower: 0.8,  judge: 0.15 },
  },
  // How much a stat of 10 changes things compared with an average 5 (a stat of 1 does about as much the other way).
  stats: {
    speed: 0.36,          // running, and how fast they get going
    power: 0.28,          // spike and serve speed
    touch: 0.12,          // clean sets (control)
    digTouch: 0.05,       // clean digs (perception)
    aim: 0.5,             // accuracy of spikes, sets and serves
    react: 0.2,           // time before moving
    dig: 0.12,            // hard balls missed
    block: 0.32,          // a block holding, or being spiked through, by strength against strength
  },
  // Your AI teammates' skill at each difficulty.
  mates: { easy: 'medium', medium: 'medium', hard: 'hard' },
};
