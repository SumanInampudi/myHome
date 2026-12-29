import html2canvas from "html2canvas";

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 30;
const SCALE = 2;

type Page = { jpeg: Uint8Array; width: number; height: number };

function bytesOf(dataUrl: string): Uint8Array {
  const raw = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

/** A minimal PDF: one JPEG per A4 page, scaled to the page width inside the margins. */
function pdfOf(pages: Page[]): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (chunk: Uint8Array | string) => {
    const bytes = typeof chunk === "string" ? enc.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: (string | Uint8Array)[]) => {
    offsets[id] = length;
    push(`${id} 0 obj\n`);
    body.forEach(push);
    push("\nendobj\n");
  };

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const kids = pages.map((_, index) => `${3 + index * 3} 0 R`).join(" ");
  object(1, ["<< /Type /Catalog /Pages 2 0 R >>"]);
  object(2, [`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`]);
  pages.forEach((page, index) => {
    const pageId = 3 + index * 3;
    const drawW = PAGE_W - MARGIN * 2;
    const drawH = (page.height / page.width) * drawW;
    const content = `q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${MARGIN} ${(PAGE_H - MARGIN - drawH).toFixed(2)} cm /Im0 Do Q`;
    object(pageId, [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /XObject << /Im0 ${pageId + 2} 0 R >> >> /Contents ${pageId + 1} 0 R >>`,
    ]);
    object(pageId + 1, [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]);
    object(pageId + 2, [
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      page.jpeg,
      "\nendstream",
    ]);
  });
  const xref = length;
  const count = 3 + pages.length * 3;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id += 1) push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}

/** Renders the statement at A4 width and cuts pages between rows and sections, never through them. */
export async function statementPdf(sheet: HTMLElement): Promise<Blob> {
  let breaks: number[] = [];
  const canvas = await html2canvas(sheet, {
    scale: SCALE,
    backgroundColor: "#ffffff",
    windowWidth: 1100,
    logging: false,
    onclone: (_doc, clone) => {
      clone.classList.add("statement-export");
      const top = clone.getBoundingClientRect().top;
      clone.parentElement?.classList.remove("statement-copy");
      breaks = [...clone.querySelectorAll("header, section, tr, p, footer, .statement-numbers")]
        .map((node) => Math.round((node.getBoundingClientRect().bottom - top) * SCALE))
        .sort((a, b) => a - b);
    },
  });

  const pageHeightPx = Math.floor(((PAGE_H - MARGIN * 2) / (PAGE_W - MARGIN * 2)) * canvas.width);
  const pages: Page[] = [];
  let startY = 0;
  while (startY < canvas.height) {
    let endY = Math.min(startY + pageHeightPx, canvas.height);
    if (endY < canvas.height) {
      const fit = breaks.filter((y) => y > startY + pageHeightPx * 0.4 && y <= endY);
      if (fit.length) endY = fit[fit.length - 1];
    }
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = endY - startY;
    const ctx = slice.getContext("2d");
    if (!ctx) throw new Error("Could not make the PDF on this device.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, slice.width, slice.height);
    ctx.drawImage(canvas, 0, startY, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
    pages.push({ jpeg: bytesOf(slice.toDataURL("image/jpeg", 0.9)), width: slice.width, height: slice.height });
    startY = endY;
  }
  return pdfOf(pages);
}
