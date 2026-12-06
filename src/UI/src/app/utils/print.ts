/** Whether a key press asks the browser to print: Ctrl+P, or Cmd+P on a Mac. */
export function wantsPrint(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>,
): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'p';
}
