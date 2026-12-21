// File-backed entry points. Only the Node subpath depends on these readers.
export { parseFile, parseFileWith, componentSvgFiles } from "./file-source.js";
export { loadDrawingSet, listDrawings, checkDrawings, renderDrawings, drawingFile, diffDrawings, type DrawingSet } from "./drawing-file.js";
export { sheetPdf } from "./draw/pdf.js";
