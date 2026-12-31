// 猫の人間関係ならぬ猫関係：集会所と、好き嫌い
import { hash3, clamp } from './util.js';
export const HUBS = {
  port: { name: '港の集会所', x: -121, z: 181.6, range: 112, dir: Math.PI }, town: { name: '公園の集会所', x: -37, z: 97, range: 66, dir: 0 }, shrine: { name: '境内の集会所', x: -227, z: 42, range: 70, dir: 1.2 },
  river: { name: '橋のたもとの集会所', x: 126, z: 105, range: 108, dir: -1.6 }, mountain: { name: '森の集会所', x: -121, z: -56, range: 200, dir: .6 } };
// 猫が増えると、集会所も増える（1か所に集まりすぎないように）
const MORE = [['beach', { name: '砂浜の集会所', x: 20, z: 206, range: 90, dir: Math.PI }], ['field', { name: '遊園地の集会所', x: 91, z: 97.5, range: 80, dir: Math.PI / 2 }], ['west', { name: '西の森の集会所', x: -188, z: 118, range: 90, dir: 1.5 }], ['north', { name: '北の森の集会所', x: 2, z: -96, range: 120, dir: -.6 }], ['upper', { name: '川上の集会所', x: 168, z: 8, range: 120, dir: 1.5 }], ['cape', { name: '東の浜の集会所', x: 110, z: 196, range: 100, dir: Math.PI }], ['deep', { name: '奥の森の集会所', x: -190, z: -40, range: 130, dir: .2 }]];
export function openHubs(n) { const k = n <= 30 ? 0 : n <= 50 ? 2 : n <= 80 ? 4 : n <= 120 ? 6 : 7; for (const [id, h] of MORE.slice(0, k)) HUBS[id] = h; }
// 仲のよい組と、そりの合わない組。それ以外は相性の数値がゆるく決まる
const LIKE = ['kiji-cha .8', 'kiji-saba .7', 'cha-munch .75', 'cha-rag .6', 'saba-rag .55', 'mike-scot .85', 'mike-ushi .7', 'hachi-ash .8', 'ushi-ash .65', 'per-scot .5', 'kuro-shiro .9', 'sabi-shiro .6', 'chaboss-choke .7', 'choke-rus .65', 'siam-ben .6', 'siam-rus .45', 'main-nor .85', 'aby-nor .55', 'ushi-scot .5', 'hachi-kiji .45', 'ben-aby .5'];
const HATE = ['kiji-chaboss -.95', 'kiji-munch -.4', 'hachi-per -.7', 'mike-ash -.45', 'kuro-sabi -.35', 'chaboss-ben -.8', 'chaboss-siam -.5', 'main-aby -.45', 'ushi-per -.6', 'saba-munch -.55'];
const MAP = new Map([...LIKE, ...HATE].map(s => { const [k, v] = s.split(' '); return [k.split('-').sort().join('-'), +v]; }));
const AF = new Map(); export const affinity = (a, b) => { const q = a.seed < b.seed ? a.seed * 65536 + b.seed : b.seed * 65536 + a.seed; let v = AF.get(q); if (v === undefined) AF.set(q, v = affinity0(a, b)); return v; };
const affinity0 = (a, b) => { const k = [a.id, b.id].sort().join('-'); return MAP.has(k) ? MAP.get(k) : clamp((hash3(a.seed + b.seed, a.seed * b.seed % 997, 3) - .42) * .9, -.35, .5); };
export const relations = (c, all) => { const l = all.filter(o => o !== c && (o.home === c.home || MAP.has([o.id, c.id].sort().join('-')))).map(o => [affinity(c, o), o.name]).sort((a, b) => b[0] - a[0]); return { like: l.filter(x => x[0] > .42).map(x => x[1]).slice(0, 3), hate: l.filter(x => x[0] < -.33).map(x => x[1]).slice(-2) }; };
