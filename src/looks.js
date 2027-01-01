// Every person in the game is described here and nowhere else.
// To turn someone into a character: copy an entry, change the values, reload.
//
//  name        shown in the menu
//  stats       [strength, control, speed, perception], each 1 to 10 (what they do: src/sim/stats.js)
//  friend      1 for real people: only they can be picked, join teams or appear (see LOOKS at the end)
//  f           1 for a feminine face and figure, leave out for masculine
//  nose        optional: 0.8 small to 1.4 big.  smile: 0 to 1.  grin: 1 shows teeth.  brow: -0.05 worried to 0.05 stern
//  skin, eyes  colours
//  hair        style: short | spiky | bob | long | ponytail | bun | curly | afro | buzz | mohawk | bald | curls | waves
//              color; for curls and waves also top (height), side (fullness) and fringe (how far down it falls); for waves also straight: 1, part: 1 and ears: 1 (cut clear of the ears), big: 1 (very dense), low (with big: how far down the curls fall in front, 0.6 normal), strand: 2 (longer strands), messy: 1, loose: 1 (strands by the face)
//              locs (top, fringe, length: where they end) | flowing (very long down the back, length: -4 is the waist)
//  top         kind: tee | long | henley | polo | shirt | open | hoodie | jacket (open, long sleeves) | tank, color, and if wanted:
//              trim (collar), stripe [colour, spacing, width], band [[from, to, colour], ...], sleeveBand,
//              under (colour of the shirt underneath), pocket: 1, print: chest | logo | sun | flowers, printColor,
//              words [[text, middle x, top y, dot size], ...] (letters are in FONT in body.js), lines, zip, fur, cord, collar: 1, suit: 1 (a jacket with lapels, shirt collar and button), tie: colour, dots: colour on the tie, pushed: 1 (long sleeves pushed up), buttons: colour, camo: [colours],
//              sleeveLines [colour, [from, to], ...], shards [[x, y, x, y, width], ...] (jagged print, front and back)
//  bottom      kind: jeans | sweats | linen | jorts | sweatshorts | chinos | cargos | trunks | leggings, color, and if
//              wanted: belt, fade (worn denim), side (stripe), turnup, cord, bib: 1 (dungarees), camo: [colours over the main one]
//  height      0.85 (short) to 1.12 (tall)
//  face        optional: 0.89 slender, 1 normal
//  shape       optional: { cheek, jaw, chin, long } widths and lower-face length, 1 is normal (0.85 to 1.3)
//  round: 1    a rounder, shorter face; mouth: half its width (0.155 normal); brows: thickness (1); lips: fuller lower lip (1); frames: 'square' glasses with browline: colour, thin: 1 (thin wire); in shape, tuck: chin set back; in hair, fine: 1 (many thin strands, with straight)
//  build       0.85 (slim) to 1.25 (stocky)
//  extras      any of: glasses, sunglasses, cap, santa, visor, headband, flower, beard, goatee, stubble, moustache, fuzz (a faint moustache),
//              freckles, necklace, star, headphones (round the neck), earbuds, studs, watch, bracelet, anklet
//  extraColor  colour for the cap, visor, headband, flower, frames or bracelet
export const EVERYONE = [
  { name: 'Tejas', stats: [4, 4, 4, 6], friend: 1, skin: '#c08a62', eyes: '#2a1810', smile: 1, grin: 1, shape: { cheek: 1.03, jaw: 1.04, chin: 1.12, long: 0.96 }, hair: { style: 'waves', color: '#1d1512', top: 0.2, side: 0.2, fringe: 0.4, length: -0.5 }, height: 1.0, build: 1.03, extras: ['stubble'],
    top: { kind: 'henley', color: '#4a4334' }, bottom: { kind: 'jeans', color: '#2c3d59', fade: '#4a5f80' } },
  { name: 'Ergi', stats: [7, 8, 5, 5], friend: 1, skin: '#e6b594', eyes: '#3a2618', smile: 0.7, nose: 1.15, shape: { cheek: 0.95, jaw: 0.93, chin: 1.0, long: 1.14 }, hair: { style: 'curls', color: '#241813', top: 0.34, side: 0.07, fringe: 0.52 }, height: 1.1, build: 1.0, extras: ['goatee', 'moustache', 'stubble'],
    top: { kind: 'polo', color: '#143a2e', trim: '#f0ede4', under: '#f0ede4', sleeveBand: '#f0ede4', band: [[1.052, 1.06, '#0c1f1a'], [1.06, 1.066, '#f0ede4'], [1.066, 1.074, '#0c1f1a'], [1.074, 1.128, '#f0ede4'], [1.128, 1.136, '#0c1f1a'], [1.136, 1.142, '#f0ede4']] }, bottom: { kind: 'jeans', color: '#4c4b4c', fade: '#7d7b79', belt: '#1c1a1a' } },
  { name: 'Noah', stats: [8, 7, 8, 3], friend: 1, skin: '#e2ab86', eyes: '#4a3a26', smile: 0.15, shape: { cheek: 0.97, jaw: 1.0, chin: 1.14, long: 0.95 }, hair: { style: 'curls', color: '#5a3c28', top: 0.2, side: 0.13, fringe: 0.44 }, height: 0.99, build: 0.95, extras: ['star'],
    top: { kind: 'tee', color: '#2b3a5e', print: 'chest' }, bottom: { kind: 'sweats', color: '#b4b3b2', cord: '#d8d6d2' } },
  { name: 'Nikhil', stats: [5, 3, 3, 4], friend: 1, skin: '#8f5b3c', eyes: '#1f120c', smile: 1, grin: 1, shape: { cheek: 1.07, jaw: 1.12, chin: 1.2, long: 0.95 }, hair: { style: 'waves', color: '#15100f', top: 0.24, side: 0.07, fringe: 0.4, length: 0.05 }, height: 1.0, build: 1.13, extras: ['stubble'],
    top: { kind: 'tee', color: '#4c5a6b' }, bottom: { kind: 'sweatshorts', color: '#bcbdbd', cord: '#dcdbd8' } },
  { name: 'Miguel', stats: [9, 8, 5, 7], friend: 1, skin: '#e6b591', eyes: '#2b1c14', smile: 1, grin: 1, shape: { cheek: 1.05, jaw: 1.06, chin: 1.05, long: 1.03 }, hair: { ears: 1, style: 'waves', color: '#1d1614', top: 0.16, side: 0.1, fringe: 0.36, length: -0.05 }, height: 1.02, build: 1.08, extras: ['santa', 'glasses'], extraColor: '#24222a',
    top: { kind: 'hoodie', color: '#eeb4c3' }, bottom: { kind: 'sweats', color: '#26262a', cord: '#3a3a40' } },
  { name: 'Lucas', stats: [7, 6, 6, 7], friend: 1, skin: '#cf9b70', eyes: '#1f130d', smile: 0.1, shape: { cheek: 1.02, jaw: 0.91, chin: 0.86, long: 1.05 }, hair: { ears: 1, style: 'waves', color: '#15110f', top: 0.24, side: 0.13, fringe: 0.36, length: -0.05, straight: 1 }, height: 1.02, build: 0.98, extras: [],
    top: { kind: 'tee', color: '#ece0c4', print: 'logo', printColor: '#26262a' }, bottom: { kind: 'jeans', color: '#22344f', fade: '#34496a' } },
  { name: 'Jade', stats: [9, 8, 8, 9], friend: 1, skin: '#dca780', eyes: '#20140e', smile: 0.35, shape: { cheek: 1.05, jaw: 1.02, chin: 0.9, long: 0.88 }, hair: { ears: 1, style: 'waves', color: '#171211', top: 0.18, side: 0.12, fringe: 0.33, length: 0.0, straight: 1 }, height: 1.0, build: 1.02, extras: ['headphones'],
    top: { kind: 'long', color: '#34343a' }, bottom: { kind: 'sweats', color: '#1c1e27', cord: '#33353f' } },
  { name: 'Lorenzo', stats: [7, 3, 6, 3], friend: 1, skin: '#d09668', eyes: '#24160e', smile: 0.2, shape: { cheek: 1.0, jaw: 0.96, chin: 0.7, long: 1.0 }, hair: { ears: 1, style: 'waves', color: '#3a261b', top: 0.2, side: 0.1, fringe: 0.4, length: 0.0, straight: 1, part: 1 }, height: 1.02, build: 0.97, extras: [],
    top: { kind: 'jacket', color: '#25252a', under: '#7e1f29' }, bottom: { kind: 'jeans', color: '#8d8262', camo: ['#59603c', '#5a4433', '#c0b491', '#2b2a24'], belt: '#3a3a2c' } },
  { name: 'Jalen', stats: [4, 8, 6, 8], friend: 1, skin: '#c48a60', eyes: '#1f130d', smile: 0.1, shape: { cheek: 1.08, jaw: 1.1, chin: 1.02, long: 0.84 }, hair: { style: 'waves', color: '#14100f', top: 0.32, side: 0.18, fringe: 0.38, length: -0.05, ears: 1 }, height: 0.89, build: 1.0, extras: [],
    top: { kind: 'hoodie', color: '#26262a', zip: '#4a4a50', fur: '#9c7a52', printColor: '#ece2c6', words: [['BIG', -0.058, 1.285, 0.0078], ['SKY', 0.058, 1.285, 0.0078]], lines: [[-0.104, 1.222, -0.014, 1.234], [0.014, 1.222, 0.104, 1.234]] }, bottom: { kind: 'linen', color: '#b9b9b7', side: '#efefec', cord: '#dcdbd8' } },
  { name: 'Jay', stats: [10, 7, 5, 4], friend: 1, skin: '#ab7650', eyes: '#1c110b', smile: 0.3, face: 0.92, brow: 0.035, brows: 1.1, lips: 0.8, nose: 1.12, shape: { cheek: 0.96, jaw: 0.93, chin: 0.92, long: 1.1 }, hair: { ears: 1, style: 'waves', color: '#14100f', top: 0.3, side: 0.17, fringe: 0.34, length: 0.0, straight: 1, part: 1, strand: 1.35, messy: 1 }, height: 1.1, build: 0.84, extras: [],
    top: { kind: 'jacket', collar: 1, color: '#6b2348', under: '#f1eeea' }, bottom: { kind: 'jeans', color: '#2d2a2b', belt: '#151315' } },
  { name: 'Andrea', stats: [5, 7, 4, 8], friend: 1, f: 1, skin: '#ecc09c', eyes: '#1f1512', smile: 0.8, hair: { style: 'ponytail', color: '#1a1414', loose: 1 }, height: 0.95, build: 0.95, extras: [], extraColor: '#26262a',
    top: { kind: 'hoodie', color: '#a9adb1', cord: '#d6d8da', words: [['818', 0, 1.165, 0.0125]], lines: [[-0.045, 1.187, 0.045, 1.197], [-0.022, 1.174, 0.022, 1.187], [0.036, 1.172, 0.041, 1.187]] }, bottom: { kind: 'jeans', color: '#33455f', fade: '#4d6484' } },
  { name: 'Fabian', stats: [6, 7, 6, 8], friend: 1, skin: '#d9a279', eyes: '#2b1a12', smile: 1, grin: 1, hair: { style: 'curls', color: '#1e1512', top: 0.36, side: 0.2, fringe: 0.54, length: 0.0, big: 1 }, round: 1, brows: 1.3, shape: { cheek: 1.0, jaw: 1.1, chin: 1.4, long: 1.12 }, mouth: 0.19, frames: 'square', browline: '#4a3526', height: 0.89, build: 1.03, extras: ['glasses', 'bracelet', 'stubble'], extraColor: '#c9c2b6', braceletColor: '#1c1b1e',
    top: { kind: 'tee', collar: 1, color: '#9b9188', trim: '#f1efea', under: '#f1efea' }, bottom: { kind: 'jeans', color: '#232c40', fade: '#33405a' } },
  { name: 'Rachel', stats: [4, 9, 2, 8], friend: 1, f: 1, skin: '#ebbf9e', eyes: '#1f1512', smile: 0.3, shape: { cheek: 1.05, jaw: 1.08, chin: 1.12, long: 0.95 }, hair: { style: 'flowing', color: '#17131a', length: -4.5 }, height: 0.86, build: 1.42, extras: ['studs'],
    top: { kind: 'tee', color: '#1d1d21', sleeveLines: ['#d6d4d0', [0.036, 0.046], [0.054, 0.072]], printColor: '#d6d4d0', shards: [[-0.075, 1.27, -0.05, 1.05, 0.026], [-0.045, 1.29, -0.062, 1.13, 0.016], [-0.02, 1.25, -0.03, 1.09, 0.024], [0.005, 1.285, 0.0, 1.0, 0.022], [0.03, 1.25, 0.024, 1.1, 0.024], [0.055, 1.29, 0.05, 1.13, 0.016], [0.078, 1.27, 0.062, 1.04, 0.026], [-0.09, 1.16, -0.03, 1.19, 0.014], [0.09, 1.17, 0.02, 1.145, 0.014]] }, bottom: { kind: 'linen', color: '#bdbabb', cord: '#d9d7d6' } },
  { name: 'Joseph', stats: [8, 6, 5, 5], friend: 1, skin: '#d8a27a', eyes: '#1f130d', smile: 0.1, lips: 1, nose: 1.08, shape: { cheek: 0.98, jaw: 0.93, chin: 0.88, long: 1.06 }, hair: { ears: 1, style: 'waves', color: '#131012', top: 0.24, side: 0.14, fringe: 0.27, length: -0.05, straight: 1 }, height: 1.06, build: 0.97, extras: [],
    top: { kind: 'tee', color: '#d6d2d1', camo: ['#c0bcc1', '#e2deda'] }, bottom: { kind: 'sweatshorts', color: '#e4e4ec', cord: '#f4f4f6' } },
  { name: 'Timothy', stats: [7, 4, 6, 3], friend: 1, skin: '#efc3a4', eyes: '#4a6076', smile: 0.15, brows: 1.15, shape: { cheek: 0.98, jaw: 1.06, chin: 1.15, long: 1.08 }, hair: { style: 'waves', color: '#b98d55', top: 0.24, side: 0.13, fringe: 0.38, length: -0.24, straight: 1, part: 1, strand: 1.5 }, height: 1.09, build: 0.98, extras: ['sunglasses'], extraColor: '#25232a',
    top: { kind: 'hoodie', color: '#ebe8ee', cord: '#f8f7f9', printColor: '#cfcbd3', lines: [[-0.062, 1.0, 0.062, 1.004], [-0.095, 0.9, -0.091, 0.95], [0.091, 0.9, 0.095, 0.95]], shards: [] }, bottom: { kind: 'sweats', color: '#b3b1b0', cord: '#d4d2d0' } },
  { name: 'Kai', stats: [10, 8, 9, 7], friend: 1, skin: '#e0a886', eyes: '#24160f', smile: 0.8, grin: 1, shape: { cheek: 1.04, jaw: 1.0, chin: 0.95, long: 1.0 }, hair: { ears: 1, style: 'waves', color: '#432c22', top: 0.34, side: 0.32, fringe: 0.33, length: 0.02, straight: 1, part: 1, strand: 1.55, messy: 1 }, height: 0.96, build: 1.03, extras: ['earbuds', 'bracelet'], braceletColor: '#1c1b1e',
    top: { kind: 'tee', color: '#c4c3cb' }, bottom: { kind: 'sweatshorts', color: '#2a2b30', cord: '#17171a' } },
  { name: 'Chris', stats: [7, 8, 6, 7], friend: 1, skin: '#744731', eyes: '#1a0f0a', smile: 0.15, lips: 0.8, nose: 1.15, brows: 1.3, shape: { cheek: 1.0, jaw: 1.08, chin: 1.22, long: 1.04 }, hair: { style: 'locs', color: '#1d191b', top: 0.3, fringe: 0.5, length: 0.02 }, frames: 'square', browline: '#33272a', height: 0.92, build: 1.06, extras: ['glasses', 'stubble'], extraColor: '#b9bcc0',
    top: { kind: 'tee', color: '#8f868c' }, bottom: { kind: 'jeans', color: '#222226' } },
  { name: 'Abhinav', stats: [2, 1, 5, 1], friend: 1, skin: '#8a5a3e', eyes: '#1a0f0a', smile: 0.45, brows: 1.25, lips: 0.6, nose: 1.1, shape: { cheek: 1.05, jaw: 1.03, chin: 0.98, long: 0.93 }, hair: { ears: 1, style: 'waves', color: '#15100f', top: 0.25, side: 0.12, fringe: 0.42, length: 0.05, messy: 1 }, frames: 'square', browline: '#1b1a1e', height: 0.85, build: 0.92, extras: ['glasses'], extraColor: '#2a292e',
    top: { kind: 'tee', color: '#1c1c20', print: 'logo', printColor: '#e8e6e1' }, bottom: { kind: 'sweatshorts', color: '#e9eaec', cord: '#f6f6f7' } },
  { name: 'Leoul', stats: [4, 2, 6, 2], friend: 1, skin: '#97633f', eyes: '#1f120b', smile: 0.45, brows: 0.95, lips: 1.15, nose: 1.25, shape: { cheek: 1.02, jaw: 0.92, chin: 0.88, long: 0.98 }, hair: { ears: 1, style: 'curls', color: '#15100f', top: 0.36, side: 0.27, fringe: 0.32, low: 0.29, length: 0.12, big: 1 }, height: 0.96, build: 0.94, extras: [],
    top: { kind: 'hoodie', color: '#9ac6ee', cord: '#17171a', sleeveLines: ['#f1eee6', [0.1, 0.135], [0.15, 0.185]] }, bottom: { kind: 'jeans', color: '#26262a', fade: '#35353a' } },
  { name: 'Mikey', stats: [3, 3, 5, 3], friend: 1, skin: '#efc3a8', eyes: '#35271f', smile: 0.8, grin: 1, face: 0.93, brows: 1.2, nose: 1.1, lips: 0.6, shape: { cheek: 0.98, jaw: 0.95, chin: 0.95, long: 1.1 }, hair: { style: 'curls', color: '#1c1514', top: 0.14, side: 0.15, fringe: 0.4, low: 0.38, length: -0.05, big: 1, strand: 1.5 }, height: 0.96, build: 0.98, extras: [],
    top: { kind: 'jacket', suit: 1, collar: 1, color: '#1d1d22', under: '#f0eff2', trim: '#f0eff2', tie: '#1f2b4d', dots: '#c3cbdc' }, bottom: { kind: 'jeans', color: '#1b1b20', belt: '#2b211d' } },
  { name: 'Saavir', stats: [4, 3, 5, 3], friend: 1, skin: '#c8966e', eyes: '#20140e', smile: 0.12, brows: 1.15, lips: 1.3, nose: 1.15, shape: { cheek: 1.0, jaw: 1.09, chin: 1.0, long: 0.96, tuck: 0.09 }, hair: { ears: 1, style: 'waves', color: '#141114', top: 0.19, side: 0.29, fringe: 0.29, length: 0.16, straight: 1, fine: 1, strand: 1.35, messy: 0.8 }, frames: 'square', browline: '#9a9ca3', thin: 1, height: 0.99, build: 0.94, extras: ['glasses', 'watch'], extraColor: '#b4b7bd', watchColor: '#b9bcc2',
    top: { kind: 'jacket', collar: 1, color: '#2a2a2e', under: '#141416', buttons: '#4c4c52', pushed: 1, printColor: '#9b9da3', shards: [[-0.03, 1.3, -0.012, 1.17, 0.008], [0.0, 1.29, -0.024, 1.12, 0.007], [0.022, 1.28, 0.01, 1.1, 0.008], [0.036, 1.23, 0.026, 1.08, 0.006], [-0.036, 1.18, 0.03, 1.2, 0.006]] }, bottom: { kind: 'jeans', color: '#434244', fade: '#615f63', belt: '#1a1819' } },

  { name: 'Coco', stats: [4, 6, 7, 5], f: 1, skin: '#c98a5c', hair: { style: 'ponytail', color: '#3a2418' }, eyes: '#2b1a12', height: 0.98, build: 0.95, extras: ['visor', 'bracelet'], extraColor: '#f3eee2',
    top: { kind: 'tank', color: '#efe8da' }, bottom: { kind: 'jorts', color: '#6d8db0', turnup: '#b9cadb' } },
  { name: 'Milo', stats: [6, 5, 6, 4], skin: '#f3c09a', shape: { cheek: 0.96, jaw: 0.94, chin: 0.9, long: 1.02 }, hair: { style: 'spiky', color: '#d9a441' }, eyes: '#23415e', height: 1.03, build: 1.0, extras: ['watch'],
    top: { kind: 'tee', color: '#efe9dc', stripe: ['#3b5877', 0.052, 0.02] }, bottom: { kind: 'chinos', color: '#b79a6e', belt: '#5a3d28' } },
  { name: 'Juno', stats: [6, 6, 5, 7], f: 1, skin: '#7b4a2e', hair: { style: 'afro', color: '#24150f' }, eyes: '#1d110b', height: 1.0, build: 1.0, extras: ['headband', 'necklace', 'anklet'], extraColor: '#d9983a',
    top: { kind: 'tank', color: '#c4673f' }, bottom: { kind: 'linen', color: '#e7dcc6', cord: '#c9b894' } },
  { name: 'Pip', stats: [2, 6, 8, 5], f: 1, skin: '#ffd5b5', hair: { style: 'bob', color: '#c4532c' }, eyes: '#2f5a3a', height: 0.9, build: 0.95, extras: ['freckles', 'flower'], extraColor: '#e88aa8',
    top: { kind: 'tee', color: '#f0e2b8' }, bottom: { kind: 'jorts', color: '#4d6c93', bib: 1, turnup: '#8ea6c2' } },
  { name: 'Bruno', stats: [9, 3, 3, 5], skin: '#d99f73', shape: { cheek: 1.06, jaw: 1.14, chin: 1.3, long: 1.02 }, hair: { style: 'buzz', color: '#4a3020' }, eyes: '#2b1a12', height: 1.08, build: 1.2, extras: ['beard'],
    top: { kind: 'hoodie', color: '#8c9a86' }, bottom: { kind: 'cargos', color: '#5b5a47' } },
  { name: 'Suki', stats: [3, 8, 4, 7], f: 1, skin: '#f7cfa6', hair: { style: 'bun', color: '#1f1a24' }, eyes: '#1f1a24', height: 0.94, build: 0.9, extras: ['glasses', 'watch'], extraColor: '#33303a',
    top: { kind: 'shirt', color: '#a9c3d6', trim: '#dce7ee', pocket: 1 }, bottom: { kind: 'leggings', color: '#26262d' } },
  { name: 'Dante', stats: [8, 5, 6, 4], skin: '#5d3722', shape: { cheek: 1.0, jaw: 1.06, chin: 1.25, long: 1.06 }, hair: { style: 'curly', color: '#1c1210' }, eyes: '#1a0f0a', height: 1.07, build: 1.05, extras: ['watch'],
    top: { kind: 'tee', color: '#b84d34', trim: '#efe6d3', print: 'sun', printColor: '#f0c063' }, bottom: { kind: 'trunks', color: '#22384f', side: '#efe6d3' } },
  { name: 'Wren', stats: [4, 7, 6, 6], f: 1, skin: '#eab48a', hair: { style: 'long', color: '#7a4526' }, eyes: '#3b2a1c', height: 1.0, build: 0.92, extras: ['headband', 'bracelet'], extraColor: '#4f9a92',
    top: { kind: 'long', color: '#e9dfcb', stripe: ['#a8503f', 0.07, 0.014] }, bottom: { kind: 'jeans', color: '#7896b3', fade: '#a5bacd' } },
  { name: 'Otis', stats: [6, 4, 2, 6], skin: '#f0b890', shape: { cheek: 1.08, jaw: 1.1, chin: 1.0, long: 0.92 }, hair: { style: 'bald', color: '#8a5a3a' }, eyes: '#27435a', height: 1.0, build: 1.18, extras: ['sunglasses', 'moustache', 'watch'], extraColor: '#2a2833',
    top: { kind: 'shirt', color: '#1f6b70', trim: '#1a5a5f', print: 'flowers', printColor: '#e9a63a' }, bottom: { kind: 'chinos', color: '#d8c7a2', belt: '#7a5636' } },
  { name: 'Ziggy', stats: [5, 3, 9, 3], skin: '#b87a4d', shape: { cheek: 0.96, jaw: 0.9, chin: 0.8, long: 1.08 }, hair: { style: 'mohawk', color: '#17a59a' }, eyes: '#22140d', height: 1.02, build: 0.95, extras: ['necklace', 'anklet'], extraColor: '#c9703c',
    top: { kind: 'open', color: '#d9a441', under: '#f1ede4' }, bottom: { kind: 'jorts', color: '#33353b' } },
  { name: 'Marnie', stats: [3, 7, 2, 8], f: 1, skin: '#ffdcc2', hair: { style: 'curly', color: '#b8b4c4' }, eyes: '#3a5575', height: 0.92, build: 1.1, extras: ['glasses', 'necklace'], extraColor: '#a83e4f',
    top: { kind: 'open', color: '#8f6a8e', under: '#f3ebdd' }, bottom: { kind: 'linen', color: '#4c5a70' } },
  { name: 'Theo', stats: [5, 6, 5, 5], skin: '#8d5836', shape: { cheek: 1.02, jaw: 1.02, chin: 1.0, long: 0.94 }, hair: { style: 'short', color: '#20130e' }, eyes: '#1c100a', height: 1.05, build: 1.0, extras: ['cap'], extraColor: '#2f4a3c',
    top: { kind: 'polo', color: '#e3a63c', trim: '#f0e6d0' }, bottom: { kind: 'chinos', color: '#3f4a5c', belt: '#6b4a34' } },
];

// Who is in the game right now: only the friends. The made-up people above are kept for later and never appear;
// to bring one back, give them `friend: 1`, or to bring all of them back, use EVERYONE here.
export const LOOKS = EVERYONE.filter((l) => l.friend);

export const TEAMS = [
  { name: 'You',    main: '#ff5d4d' },
  { name: 'Rivals', main: '#5a4fd6' },
];
