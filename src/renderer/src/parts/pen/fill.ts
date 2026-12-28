// Pages of a PDF on a drawn page (read.ts says where they stand): each is drawn once it is near, or at once for paper.

export async function fillPen(root: HTMLElement, _depth: number): Promise<void> {
  const boxes = [...root.querySelectorAll<HTMLElement>('.x-pen-pdf:not([data-filled])')];
  if (!boxes.length) return;
  const { fillPage } = await import('./pdfPicture');
  const paper = root.closest('.paper-bench') !== null;
  await Promise.all(boxes.map((box) => fillPage(box, paper)));
}
