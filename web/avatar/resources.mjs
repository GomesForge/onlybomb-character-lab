// Pages occasionally returns a transient 503 for a static binary.
export async function readBaseAsset(path, fetchAsset=fetch) {
  const url = new URL('../'+path,import.meta.url);
  let response;
  try { response = await fetchAsset(url); } catch { /* retry the transport once */ }
  if (!response || response.status===408 || response.status===429 || response.status>=500) {
    response = await fetchAsset(url,{cache:'reload'});
  }
  if (!response.ok) throw Error('Recurso do avatar indisponível (HTTP '+response.status+'): '+path);
  return new Uint8Array(await response.arrayBuffer());
}
