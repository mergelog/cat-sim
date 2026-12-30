// 猫の人間関係ならぬ猫関係：集会所と、好き嫌い
import { hash3, clamp } from './util.js';
export const HUBS = {
  port: { name: '港の集会所', x: -121, z: 181.6, range: 112 }, town: { name: '公園の集会所', x: -37, z: 97, range: 66 }, shrine: { name: '境内の集会所', x: -227, z: 42, range: 70 },
  river: { name: '橋のたもとの集会所', x: 126, z: 105, range: 108 }, mountain: { name: '森の集会所', x: -121, z: -56, range: 200 } };
// 仲のよい組と、そりの合わない組。それ以外は相性の数値がゆるく決まる
const LIKE = ['kiji-cha .8', 'kiji-saba .7', 'cha-munch .75', 'cha-rag .6', 'saba-rag .55', 'mike-scot .85', 'mike-ushi .7', 'hachi-ash .8', 'ushi-ash .65', 'per-scot .5', 'kuro-shiro .9', 'sabi-shiro .6', 'chaboss-choke .7', 'choke-rus .65', 'siam-ben .6', 'siam-rus .45', 'main-nor .85', 'aby-nor .55', 'ushi-scot .5', 'hachi-kiji .45', 'ben-aby .5'];
const HATE = ['kiji-chaboss -.95', 'kiji-munch -.4', 'hachi-per -.7', 'mike-ash -.45', 'kuro-sabi -.35', 'chaboss-ben -.8', 'chaboss-siam -.5', 'main-aby -.45', 'ushi-per -.6', 'saba-munch -.55'];
const MAP = new Map([...LIKE, ...HATE].map(s => { const [k, v] = s.split(' '); return [k.split('-').sort().join('-'), +v]; }));
export const affinity = (a, b) => { const k = [a.id, b.id].sort().join('-'); return MAP.has(k) ? MAP.get(k) : clamp((hash3(a.seed + b.seed, a.seed * b.seed % 997, 3) - .42) * .9, -.35, .5); };
export const relations = (c, all) => { const l = all.filter(o => o !== c && (o.home === c.home || MAP.has([o.id, c.id].sort().join('-')))).map(o => [affinity(c, o), o.name]).sort((a, b) => b[0] - a[0]); return { like: l.filter(x => x[0] > .42).map(x => x[1]).slice(0, 3), hate: l.filter(x => x[0] < -.33).map(x => x[1]).slice(-2) }; };
