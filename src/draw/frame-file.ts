import type { Box } from "./paper.js";
import { pdfFrame } from "./pdf.js";
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { dxfFrame } from "./dxf-frame.js";

export function frameBackground(file:string, page:number | undefined, w:number, h:number, labels?:Box[]): string {
  const ext = extname(file).toLowerCase();
  if (ext === ".dxf" && page === undefined) return dxfFrame(readFileSync(file),w,h,labels);
  if (ext !== ".pdf") throw new Error("Expected a .dxf or .pdf frame. Only PDF takes a page.");
  return pdfFrame(file,page ?? 1,w,h,labels);
}
