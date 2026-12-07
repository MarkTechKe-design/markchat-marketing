/**
 * Retain existing visibility classes while using native modal focus isolation.
 * showModal/close own the browser's focus restoration and top-layer behavior.
 */
export function openDialog(dialog: HTMLDialogElement, focusTarget?: HTMLElement | null): boolean {
  if (dialog.open || !dialog.isConnected) return false;
  dialog.classList.remove('hidden');
  try {
    dialog.showModal();
  } catch {
    dialog.classList.add('hidden');
    return false;
  }
  focusTarget?.focus();
  return true;
}

export function closeDialog(dialog: HTMLDialogElement): void {
  if (dialog.open) dialog.close();
  dialog.classList.add('hidden');
}

export function isDialogBackdrop(event: MouseEvent, dialog: HTMLDialogElement): boolean {
  if (event.target !== dialog) return false;
  const bounds = dialog.getBoundingClientRect();
  return (
    event.clientX < bounds.left ||
    event.clientX >= bounds.right ||
    event.clientY < bounds.top ||
    event.clientY >= bounds.bottom
  );
}
