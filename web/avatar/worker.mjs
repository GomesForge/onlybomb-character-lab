import {renderOutfit} from './render.mjs';
import {readBaseAsset} from './resources.mjs';

self.onmessage = async ({data}) => {
  try {
    const files = await renderOutfit(data.body,data.items,readBaseAsset);
    self.postMessage({files}, [...files.values()].map(b=>b.buffer));
  } catch (error) {
    self.postMessage({error:error.message,code:error.code});
  }
};
