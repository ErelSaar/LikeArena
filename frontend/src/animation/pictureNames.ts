// Entity picture names (same list as backend/app/engine/model.py PICTURES).

export const PICTURES = [
  'Person', 'Man', 'Woman', 'Ball', 'Blue Ball', 'Red Ball', 'Green Ball', 'Yellow Ball', 'Box', 'Package',
  'Report', 'Blue Page', 'Red Page', 'Green Page', 'Yellow Page', 'Envelope', 'Telephone', 'Truck',
  'Airplane', 'Widget',
] as const;

const BY_LOWER = new Map<string, string>(PICTURES.map(p => [p.toLowerCase(), p]));

/** 'picture.red ball' -> 'Red Ball'; unknown names are returned trimmed. */
export function pictureName(raw: string | undefined | null): string {
  let s = String(raw ?? '').trim();
  if (s.toLowerCase().startsWith('picture.')) s = s.slice(8).trim();
  return BY_LOWER.get(s.toLowerCase()) ?? s;
}
