/**
 * Corta um texto longo para caber num card, só pondo reticências quando
 * realmente cortou. Devolve o texto alternativo quando não há nada escrito.
 */
export function preview(text: string | null | undefined, empty = 'Não configurado', max = 50): string {
  const t = (text ?? '').trim();
  if (!t) return empty;
  return t.length > max ? t.slice(0, max) + '…' : t;
}
