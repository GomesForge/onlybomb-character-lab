import { MXW, gifSize } from './mxw.mjs';
import { buildSets, MASKS } from '../js/game/avatar3d.js';
import { Sprite } from '../js/assets/spr.js';
import { Runs } from '../js/game/fb565.js';
import { NAMES } from '../pack.mjs';

export const bases = {
  masculino: { body: 210001, face: 40001, bones: 74, hair: 10001, shirt: 70001, pants: 80002, shoes: 90002 },
  feminino: { body: 1210001, face: 1040001, bones: 75, hair: 1010001, shirt: 1070001, pants: 1080001, shoes: 1090001 }
};
export const slots = ['hair', 'head', 'glasses', 'jacket', 'shirt', 'pants', 'shoes', 'back'];
const byClass = {1:'hair', 2:'head', 5:'glasses', 6:'jacket', 7:'shirt', 8:'pants', 9:'shoes', 10:'back'};
const byTexture = {hair:'hair', katyusha:'head', glass:'glasses', jacket:'jacket', shirt:'shirt', pants:'pants', shoes:'shoes', back:'back'};
const resourceDirs = ['bodyId', 'faceId', 'itemIds', 'motionIds', 'cameraIds'];
export const maxItemBytes = 2 * 1024 * 1024;

export function readItem(raw, name, bones, declaredSlot) {
  const fail = message => { throw Error(name + ' · ' + message); };
  if (raw.length < 24 || raw.length > maxItemBytes) fail('tamanho de item inválido');
  let bytes = raw;
  if (raw[0] !== 79 || raw[1] !== 75) {
    // A server payload starts at the chunk count, after the client's 12-byte envelope.
    bytes = new Uint8Array(raw.length + 12);
    bytes.set([79,75,32,32,0,0,0,1]);
    new DataView(bytes.buffer).setUint32(8, raw.length);
    bytes.set(raw, 12);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(4) !== 1 || view.getUint32(12) !== 2) fail('esperava uma malha MXW e um GIF');
  const mxw = new MXW(bytes);
  if (mxw.truncated || mxw.trailing.length || mxw.order.map(x=>x[0]).join() !== 'mesh,gif')
    fail('malha ou textura GIF ausente/incompleta');
  const mesh = mxw.meshes[0], gif = mxw.gifs[0];
  if (!mesh.nv || !mesh.faces.length || mesh.nv > 32767 || mesh.faces.length > 32767 ||
      mesh.faces.some(f => !mesh.materials[f.mat] || f.vs.some(v => v.i >= mesh.nv)) ||
      mesh.materials.some(m => m.tex !== 0)) fail('geometria ou material incompatível com o motor');
  let end = 0;
  for (const span of mesh.bones) {
    if (span.from !== end || span.to < end || span.to > mesh.nv)
      fail('intervalo de vértices inválido');
    if (span.bone >= bones)
      throw Object.assign(Error(name+' · osso '+span.bone+' incompatível com este corpo'),{code:'BONE'});
    end = span.to;
  }
  if (end !== mesh.nv) fail('vértices sem osso');
  const [w,h] = gifSize(gif);
  if (gif.length < 14 || gif.at(-1) !== 59 || [w,h].some(v => !v || v > 1024 || (v & (v-1))))
    fail('GIF inválido ou dimensões incompatíveis');
  // Check image dimensions before the native decoder allocates its LZW output.
  let p = 13 + (gif[10] & 128 ? 3 * (2 << (gif[10] & 7)) : 0);
  while (gif[p] === 33) {
    p += 2;
    while (p < gif.length && gif[p]) p += 1 + gif[p];
    p++;
  }
  if (gif[p] !== 44 || p + 10 >= gif.length) fail('imagem GIF ausente');
  const rect = new DataView(gif.buffer, gif.byteOffset + p + 1, 8);
  if (!rect.getUint16(4,true) || !rect.getUint16(6,true) ||
      rect.getUint16(0,true) + rect.getUint16(4,true) > w ||
      rect.getUint16(2,true) + rect.getUint16(6,true) > h) fail('imagem fora da textura');
  p += 10 + (gif[p+9] & 128 ? 3 * (2 << (gif[p+9] & 7)) : 0);
  if (!(gif[p] >= 2 && gif[p] <= 8)) fail('código GIF inválido');
  const numeric = /^(\d+)\.(?:bin|mxw)$/i.exec(name);
  const prefix = Object.keys(byTexture).find(s=>mesh.texture.toLowerCase().startsWith(s));
  const slot = declaredSlot ?? byClass[Math.floor(Number(numeric?.[1])/10000)%100] ?? byTexture[prefix];
  if (!slots.includes(slot)) fail('escolha o slot em “Tipo do item avulso” e importe novamente.');
  return { slot, payload: bytes.subarray(12) };
}

// A native run can wrap to the next row. GRA encodes each row independently.
export function encodeSheet(frames, size) {
  const rows = [];
  let words = 0;
  const ends = [];
  for (const {quads,pixels} of frames) {
    for (let i=0; i<quads.length; i+=4) {
      let [x,y,left,offset] = quads.subarray(i,i+4);
      while (left) {
        const n = Math.min(left,256-x);
        if (y >= size || x+n > size) throw Error('Quadro fora da tela nativa');
        rows.push({x,y,pixels:pixels.subarray(offset,offset+n)});
        words += 3+n;
        offset += n; left -= n; x=0; y++;
      }
    }
    ends.push(words);
  }
  const start = 19 + 4*frames.length;
  const bytes = new Uint8Array(start + 2*words), dv = new DataView(bytes.buffer);
  bytes.set([0,0,1,1,3,frames.length,100]);
  dv.setUint16(11,size,true); dv.setUint16(13,size,true);
  ends.forEach((end,i)=>dv.setUint32(19+4*i,end,true));
  let p=start;
  for (const row of rows) {
    dv.setUint16(p,row.x,true); dv.setUint16(p+2,row.y,true); dv.setUint16(p+4,row.pixels.length,true);
    p+=6;
    for (const value of row.pixels) { dv.setUint16(p,value,true); p+=2; }
  }
  return bytes;
}

export async function renderOutfit(bodyName, items, read) {
  if (!Object.hasOwn(bases,bodyName)) throw Error('Corpo desconhecido');
  const base = bases[bodyName], equipped = new Map(), custom = new Map();
  for (const item of items) {
    const {slot,payload} = readItem(item.bytes,item.file,base.bones,item.slot);
    if (equipped.has(slot)) throw Error('Dois itens no mesmo slot: '+slot);
    const key = -(custom.size+1);
    equipped.set(slot,key); custom.set(key,payload);
  }
  const ids = slots.map(s=>equipped.get(s) ?? base[s]).filter(id=>id !== undefined);
  const cache = new Map();
  function load(kind,id) {
    if (kind===2 && custom.has(id)) return custom.get(id);
    const path = 'avatar-base/'+resourceDirs[kind]+'/'+id+'.bin';
    if (!cache.has(path)) cache.set(path,read(path));
    return cache.get(path);
  }
  const masks = {};
  await Promise.all(Object.values(MASKS).map(async name=>{
    const bytes = await read('data/lobby/ready/'+name+'.gra');
    const sprite = new Sprite(name,bytes.slice().buffer);
    masks[name] = Runs.fromSprite(sprite).frames;
  }));
  const sets = await buildSets({body:base.body,face:base.face,items:ids},load,{masks});
  return new Map(sets.map((frames,i)=>[NAMES[i]+'.gra',encodeSheet(frames,i===36?40:256)]));
}
