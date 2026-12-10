import {renderOutfit} from './render.mjs';

self.onmessage = async ({data}) => {
  try {
    const files = await renderOutfit(data.body,data.items,async path=>{
      const res = await fetch(new URL('../'+path,import.meta.url));
      if (!res.ok) throw Error('Recurso do avatar indisponível: '+path);
      return new Uint8Array(await res.arrayBuffer());
    });
    self.postMessage({files}, [...files.values()].map(b=>b.buffer));
  } catch (error) {
    self.postMessage({error:error.message,code:error.code});
  }
};
