import { buildCat } from './catshape.js';
import { CATS } from './roster.js';
onmessage = e => { const { i, lod, dens } = e.data, d = buildCat(CATS[i], lod, dens); postMessage({ i, lod, d }, [d.pos.buffer, d.nor.buffer, d.comb.buffer, d.col.buffer, d.par.buffer, d.si.buffer, d.sw.buffer, d.idx.buffer]); };
