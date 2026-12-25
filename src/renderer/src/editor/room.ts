// What stands between two lines of a note is measured by its box alone, so its room has to be inside it: a margin
// would put every press and every arrow key below it on the wrong line (desk/css/write.css, .cm-nv-room).

export function inRoom(el: HTMLElement): HTMLElement {
  const box = document.createElement('div');
  box.className = 'cm-nv-room';
  box.append(el);
  return box;
}
