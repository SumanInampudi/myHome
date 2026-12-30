/** My Pocket has no view-only accounts. These keep copied helpers compiling. */
export function isViewOnly(): boolean {
  return false;
}

export function viewOnlyHides(_path: string): boolean {
  return false;
}
