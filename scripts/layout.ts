/** Pass directly to Playwright's page.evaluate on a freshly loaded page. */
export async function prepareTextScale(scale: number) {
  await document.fonts.ready;
  if (scale === 1) return;

  // Include fixed-pixel fonts without changing rem spacing. Read every size
  // first so nested relative sizes aren't multiplied twice.
  const fonts = Array.from(
    document.querySelectorAll<HTMLElement>("body, body *"),
    (element) => ({
      element,
      size: Number.parseFloat(getComputedStyle(element).fontSize),
    }),
  );
  for (const { element, size } of fonts)
    element.style.fontSize = `${size * scale}px`;
}
