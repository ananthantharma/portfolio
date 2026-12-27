/**
 * Rows are real links. Letting go of a dragged row on top of itself also counts as a click,
 * which would follow the link: swallow the clicks of one drag.
 */
export function stopClickAfterDrag() {
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const finish = () => {
    window.removeEventListener('pointerup', finish, true);
    window.removeEventListener('pointercancel', finish, true);
    window.removeEventListener('touchend', finish, true);
    // The click comes right after the button or finger goes up
    setTimeout(() => window.removeEventListener('click', swallow, true), 80);
  };
  window.addEventListener('click', swallow, true);
  window.addEventListener('pointerup', finish, true);
  window.addEventListener('pointercancel', finish, true);
  window.addEventListener('touchend', finish, true);
}
