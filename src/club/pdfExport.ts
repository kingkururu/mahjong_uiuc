/**
 * Saves what's on screen in the Club section as a PDF file. Each card is drawn to an image, so
 * Chinese names and charts look exactly as they do on screen, and the cards are laid out on A4
 * pages without being split unless a single card is taller than a page.
 */
import { saveFile } from "../ui";

const PAGE_WIDTH_MM = 210;
const PAGE_HEIGHT_MM = 297;
const MARGIN_MM = 12;
const GAP_MM = 4;
/** Width the page is laid out at while capturing, so every PDF looks the same on phone or laptop. */
const CAPTURE_WIDTH_PX = 760;

/** SVG styles come from the stylesheet, which the image capture can't see, so copy them onto each element. */
const SVG_STYLE_PROPERTIES = [
  "fill",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "stroke-linejoin",
  "stroke-linecap",
  "opacity",
  "font-size",
  "font-weight",
  "font-family",
  "paint-order",
  "visibility",
];

function inlineSvgStyles(root: HTMLElement): void {
  for (const element of root.querySelectorAll<SVGElement>("svg, svg *")) {
    const computed = getComputedStyle(element);
    for (const property of SVG_STYLE_PROPERTIES) {
      element.style.setProperty(property, computed.getPropertyValue(property));
    }
  }
}

/**
 * Waits for the browser to draw the next frame, or 100 ms at most: a hidden tab doesn't draw
 * frames, and the export shouldn't wait forever.
 */
const nextFrame = () =>
  new Promise((resolve) => {
    requestAnimationFrame(() => resolve(undefined));
    setTimeout(resolve, 100);
  });

/** "2026-10-14" in the reader's own time zone (not UTC, which is already tomorrow late in the evening). */
function localDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "riichi-jejudocarrot-2026-10-14.pdf", keeping letters in any language. */
export function pdfFileName(subject: string, date = new Date()): string {
  const slug = subject
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return `riichi-${slug || "club"}-${localDate(date)}.pdf`;
}

/**
 * Builds and downloads a PDF of the cards inside `content`, with `heading` lines at the top.
 * The caller should redraw the screen afterwards, since the export changes inline styles.
 */
export async function downloadPdf(content: HTMLElement, heading: string[], fileName: string): Promise<void> {
  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([import("jspdf"), import("html2canvas-pro")]);
  const root = document.documentElement;
  const titleBlock = document.createElement("section");
  titleBlock.className = "card pdf-title";
  heading.forEach((line, index) => {
    const element = document.createElement(index === 0 ? "h2" : "p");
    element.textContent = line;
    titleBlock.append(element);
  });
  content.prepend(titleBlock);
  root.classList.add("pdf-export");
  root.style.setProperty("--pdf-width", `${CAPTURE_WIDTH_PX}px`);

  try {
    // Let charts redraw at the capture width before taking pictures of them.
    await nextFrame();
    await nextFrame();
    await new Promise((resolve) => setTimeout(resolve, 150));
    inlineSvgStyles(content);

    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    const usableWidth = PAGE_WIDTH_MM - 2 * MARGIN_MM;
    const usableHeight = PAGE_HEIGHT_MM - 2 * MARGIN_MM;
    let y = MARGIN_MM;
    const cards = [...content.children].filter(
      (element): element is HTMLElement => element instanceof HTMLElement && element.offsetParent !== null,
    );

    for (const card of cards) {
      const canvas = await html2canvas(card, { scale: 2, backgroundColor: "#ffffff", logging: false });
      const mmPerPixel = usableWidth / canvas.width;
      const fullHeight = canvas.height * mmPerPixel;

      if (fullHeight <= usableHeight) {
        if (y + fullHeight > PAGE_HEIGHT_MM - MARGIN_MM) {
          pdf.addPage();
          y = MARGIN_MM;
        }
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", MARGIN_MM, y, usableWidth, fullHeight);
        y += fullHeight + GAP_MM;
        continue;
      }

      // A card taller than a page (e.g. a long table) is split across pages.
      if (y > MARGIN_MM) {
        pdf.addPage();
        y = MARGIN_MM;
      }
      const slicePixels = Math.floor(usableHeight / mmPerPixel);
      for (let top = 0; top < canvas.height; top += slicePixels) {
        const height = Math.min(slicePixels, canvas.height - top);
        const slice = document.createElement("canvas");
        slice.width = canvas.width;
        slice.height = height;
        slice.getContext("2d")!.drawImage(canvas, 0, top, canvas.width, height, 0, 0, canvas.width, height);
        if (top > 0) {
          pdf.addPage();
          y = MARGIN_MM;
        }
        pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", MARGIN_MM, y, usableWidth, height * mmPerPixel);
        y += height * mmPerPixel + GAP_MM;
      }
    }
    saveFile(pdf.output("blob"), fileName);
  } finally {
    root.classList.remove("pdf-export");
    root.style.removeProperty("--pdf-width");
    titleBlock.remove();
  }
}
