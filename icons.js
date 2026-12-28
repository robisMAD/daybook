// Daybook's own line icons, drawn on a 24 x 24 grid. Each one always appears with its name.
import { h } from './ui.js';
const dot = (x, y, r = 0.9) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const face = 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17Z', eyes = dot(9, 10.500) + dot(15, 10.500);
const cell = 'M4 8h14v8H4ZM20.500 10.500v3', moon = 'M17.500 15.500A7.500 7.500 0 0 1 9 5a7.500 7.500 0 1 0 8.500 10.500Z';
const G = {
  cramps: 'M13.500 3 6 13.500h5L10 21l7.500-10.500h-5Z',
  pelvic: 'M7 4c0 4.500-2.500 6-2.500 10a7.500 6.500 0 0 0 15 0c0-4-2.500-5.500-2.500-10' + dot(12, 14.500, 1.6),
  back: 'M12 3.500v17M8.500 6.500h7M7.500 11h9M7.500 15.500h9',
  headache: 'M12 21a6.800 6.800 0 1 0 0-13.600A6.800 6.800 0 0 0 12 21ZM8.300 13.200l2.200.9M15.700 13.200l-2.200.9M10 17.500h4M12 2v2.500M5.500 3.800l1.600 2M18.500 3.800l-1.600 2',
  migraine: 'M12.500 12.500a1.500 1.500 0 0 1 2.500 1.200c0 1.800-1.500 2.800-3 2.800-2.300 0-4-1.800-4-4 0-3 2.300-5 5-5 3.800 0 6.500 2.800 6.500 6.300 0 3.600-3 6.700-7.500 6.700C6.500 20.500 3.500 17 3.500 12.500 3.500 7.500 7 4 12 3.500',
  bloating: 'M12 16.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9ZM12 5V2.500M12 21.500V19M5 12H2.500M21.500 12H19',
  acne: face + dot(9, 9) + dot(14.500, 8) + dot(12.500, 12.500) + dot(16, 14) + dot(9, 15.500),
  calm: face + 'M7.500 10.500c.8.9 2.200.9 3 0M13.500 10.500c.8.9 2.200.9 3 0M9.500 15.200c1.500.9 3.500.9 5 0',
  good: face + eyes + 'M8 14c1.700 3 6.300 3 8 0',
  low: face + eyes + 'M8.500 16.300c1.700-2.300 5.300-2.300 7 0',
  irritable: face + 'M7.500 8.500l3 1.700M16.500 8.500l-3 1.700M9 15.500h6',
  anxious: face + eyes + 'M7.500 15.500l1.800-1.300 1.800 1.300 1.800-1.300 1.800 1.300 1.800-1.300',
  swings: 'M3 12c2.200-7 4.800-7 9 0s6.800 7 9 0M3 20.500h18',
  energy_low: cell + 'M7 11v2', energy_ok: cell + 'M7 11v2M11 11v2', energy_high: cell + 'M7 11v2M11 11v2M15 11v2',
  sleep_poor: moon + 'M16 4.500l4 4M20 4.500l-4 4', sleep_ok: moon, sleep_good: moon + 'M18 3.500v4M16 5.500h4' + dot(20.500, 10.500, 0.7),
  nausea: 'M3.500 7.500c2.800-3 5.700 3 8.500 0s5.700-3 8.500 0M3.500 12.500c2.800-3 5.700 3 8.500 0s5.700-3 8.500 0M3.500 17.500c2.800-3 5.700 3 8.500 0s5.700-3 8.500 0',
  constipation: face + 'M10 9v6M14 9v6', diarrhoea: 'M8 4v13M4.800 14 8 17.200 11.200 14M16 7v13M12.800 17l3.200 3.200 3.200-3.200',
  bowelpain: face + 'M13 7l-3.500 5.500h5L11 17.500',
};
export const glyph = (id) => h('svg', { viewBox: '0 0 24 24', class: 'glyph', 'aria-hidden': 'true' }, h('path', { d: G[id] }));

const LEVEL = { none: 0, spotting: 0.5, light: 1, medium: 2, heavy: 3 };
/** Three bars that show the flow level as well as the word does. */
export const meter = (flow) => h('span', { class: 'meter', 'aria-hidden': 'true' }, [1, 2, 3].map((n) => h('i', { class: LEVEL[flow] >= n ? 'on' : LEVEL[flow] === 0.5 && n === 1 ? 'half' : null })));
