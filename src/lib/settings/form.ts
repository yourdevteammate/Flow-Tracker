/** Guard blur writes until the field belongs to the current, loaded workspace. */
export function shouldPersistSetting(draft: string, server: string | number, ready: boolean, draftScope: string, currentScope: string): boolean {
  return ready && draftScope === currentScope && draft !== String(server);
}
