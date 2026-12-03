/** Reload the page: the way back from a chunk that failed to load (offline, or replaced by a deploy). */
export function reloadPage(): void {
  window.location.reload();
}
