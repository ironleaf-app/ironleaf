// A drawing with a shape and no size of its own (most logos saved as SVG): left to itself in a note it is nought wide, so
// nothing shows. It is given the width of the page; a width of the person's own still wins.

export function giveRoomToFreePictures(doc: Document): void {
  doc.addEventListener(
    'load',
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !/^data:image\/svg|\.svg(?:[?#]|$)/i.test(img.src)) return;
      const pic = img.closest<HTMLElement>('.nv-pic');
      if (!pic) return;
      const settled = (): boolean => {
        if (img.offsetWidth || !img.isConnected) return true;
        if (!pic.parentElement?.offsetWidth) return false; // on a sheet that isn't showing yet
        pic.dataset.free = '';
        return true;
      };
      if (settled()) return;
      const seen = new ResizeObserver(() => settled() && seen.disconnect());
      seen.observe(pic.parentElement!);
    },
    true,
  );
}
