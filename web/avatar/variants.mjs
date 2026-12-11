const bodySuffix = /^(.*?)(?:\s*[-–—·_]\s*|\s+)(masculino|feminino)$/iu;

export function avatarVariant(entry) {
  if (!entry || entry.native || entry.report?.kind === 'mount') return null;
  const suffix = entry.name.match(bodySuffix);
  const body = entry.report?.avatar?.body ?? suffix?.[2].toLowerCase();
  if (body !== 'masculino' && body !== 'feminino') return null;
  const group = (suffix?.[1] ?? entry.name).normalize('NFC').trim().toLowerCase();
  return group ? {body, group} : null;
}

export function pickAvatarBody(entries, body, current = entries[0]) {
  const variant = avatarVariant(current);
  if (!variant || variant.body === body) return current;
  return entries.find(entry => {
    const candidate = avatarVariant(entry);
    return candidate?.body === body && candidate.group === variant.group;
  }) ?? current;
}
