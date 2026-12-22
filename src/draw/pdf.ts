import type { Box } from "./paper.js";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Optional local PDF tools. Keep the SVG-only workflow independent of them.
function python(code: string, args: string[]): string {
  try {
    return execFileSync(process.env.KOYU_PYTHON || "python3", ["-c",
      "import sys\nsys.path = [p for p in sys.path if p]\nimport pymupdf as pdf\n" + code, ...args],
      { encoding:"utf8", timeout:30000, maxBuffer:64*1024*1024, stdio:["ignore","pipe","pipe"] });
  } catch (err) {
    const e = err as NodeJS.ErrnoException & {stderr?:string};
    if (e.code==="ENOENT" || e.stderr?.includes("ModuleNotFoundError"))
      throw new Error("PDF support requires Python 3 with PyMuPDF (KOYU_PYTHON or python3 on PATH)");
    throw new Error(e.stderr?.trim().split("\n").at(-1) || e.message);
  }
}

// Use outlines for embedded fonts so a frame travels with its own lettering.
export function pdfFrame(file:string, page:number, w:number, h:number, labels?:Box[]) {
  const data = python(`
path, index, width, height = sys.argv[1:]
doc = pdf.open(path)
if not doc.is_pdf or not 1 <= int(index) <= len(doc):
    sys.exit("Missing PDF frame page " + index)
p = doc[int(index)-1]
if max(abs(v * 25.4 / 72 - float(mm)) for v,mm in
       [(p.rect.width,width),(p.rect.height,height)]) > 0.25:
    sys.exit(f"PDF frame page {index} does not match {width} x {height} mm paper")
import json
boxes = []
for kind, rect in p.get_bboxlog():
    if kind in ("fill-text","stroke-text"):
        b = pdf.Rect(rect) * p.rotation_matrix
        boxes.append([b.x0,b.y0,b.width,b.height])
print(json.dumps(boxes))
print(p.get_svg_image(text_as_path=True))
`,[file,String(page),String(w),String(h)]);
  const end = data.indexOf("\n"), svg = data.slice(end+1);
  const mm = 25.4/72;
  for (const [x,y,width,height] of JSON.parse(data.slice(0,end)))
    labels?.push({x:x*mm,y:y*mm,width:width*mm,height:height*mm});
  if (!svg.startsWith("<svg ") || !svg.includes("viewBox=")) throw new Error("Invalid PDF frame projection");
  return svg.replace(/^<svg [^>]+>/,tag => tag
    .replace(/ width="[^"]+" height="[^"]+"/,` data-background="pdf" width="${w}" height="${h}" preserveAspectRatio="none"`));
}

function chromeExecutable() {
  if (process.env.KOYU_CHROME) return process.env.KOYU_CHROME;
  return ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium","/usr/bin/chromium","/usr/bin/google-chrome"]
    .find(p => existsSync(p)) ?? "chromium";
}

/** Print the exact SVG sheets. Each page includes a small disposable margin to
 * keep fractional paper sizes off browser pagination boundaries. */
export function sheetPdf(pages: ReadonlyMap<string,string>): Buffer {
  const dir = mkdtempSync(join(tmpdir(),"koyu-print-"));
  try {
    const sizes: number[][] = [];
    const styles = ["body{margin:0} img{display:block;break-after:page} img:last-child{break-after:auto}"];
    const images: string[] = [];
    for (const svg of pages.values()) {
      const size = /^<svg [^>]*width="([\d.]+)mm" height="([\d.]+)mm"/.exec(svg);
      if (!size) throw new Error("Missing physical paper size");
      const w=Number(size[1]), h=Number(size[2]), i=sizes.length;
      sizes.push([w,h]);
      writeFileSync(join(dir,i+".svg"),svg);
      styles.push(`@page p${i}{size:${Math.ceil(w*4)+4}px ${Math.ceil(h*4)+4}px;margin:0}
        .p${i}{page:p${i};width:${w*4}px;height:${h*4}px}`);
      images.push(`<img class="p${i}" src="${i}.svg">`);
    }
    const html=join(dir,"set.html"), raw=join(dir,"print.pdf"), out=join(dir,"book.pdf");
    writeFileSync(html,`<!doctype html><meta charset="utf-8"><style>${styles.join("\n")}</style>${images.join("")}`);
    try {
      execFileSync(chromeExecutable(),["--headless","--disable-background-networking","--no-first-run",
        "--user-data-dir="+join(dir,"profile"),"--no-pdf-header-footer","--print-to-pdf="+raw,pathToFileURL(html).href],
        { timeout:90000, stdio:"ignore" });
    } catch {
      throw new Error("PDF printing failed. Set KOYU_CHROME to a working Chrome or Chromium executable.");
    }
    // The intermediate sheet has four CSS pixels (three points) per mm.
    // Map this rectangle to the physical MediaBox without resampling it.
    python(`
import json, re, unicodedata
from pathlib import Path
from xml.etree import ElementTree
src = pdf.open(sys.argv[1])
sizes = json.loads(sys.argv[3])
if len(src) != len(sizes):
    sys.exit("PDF pagination differs from the drawing set")

# Some print fonts share a glyph between a kanji and its radical.
# A Japanese Type 3 subset can also map space to SOH and em dash to
# a combining long stroke or horizontal bar. Keep written alternatives.
# Repair only single-character ToUnicode entries with one written match.
chars = set()
for i in range(len(sizes)):
    sheet = ElementTree.parse(Path(sys.argv[1]).with_name(f"{i}.svg"))
    for node in sheet.findall(".//{*}text"):
        chars.update("".join(node.itertext()))
def restore(match):
    cid, code = match.groups()
    n = int(code,16)
    if chr(n) in chars:
        return match[0]
    if n == 0x0001: options = {" "}
    elif n in (0x0336, 0x2015): options = {chr(0x2014)}
    elif 0x2E80 <= n <= 0x2FD5: options = {unicodedata.normalize("NFKC",chr(n))}
    else: return match[0]
    # CJK radical west and the Japanese form of the door radical.
    if n == 0x2EC4: options.add(chr(0x897F))
    if n == 0x2F3E: options.add(chr(0x6238))
    found = options & chars
    if len(found) != 1:
        return match[0]
    return cid + b"<%04X>" % ord(found.pop())
maps = {src.xref_get_key(font[0],"ToUnicode") for page in src for font in page.get_fonts() if font[0]}
for kind, ref in maps:
    if kind != "xref": continue
    xref = int(ref.split()[0])
    stream = src.xref_stream(xref)
    if stream:
        corrected = re.sub(rb"^(<[0-9a-fA-F]+> )<([0-9a-fA-F]{4})>$",restore,stream,flags=re.M)
        if corrected != stream:
            src.update_stream(xref,corrected)

out = pdf.open()
for i, (w,h) in enumerate(sizes):
    box = pdf.Rect(0,0,w*3,h*3)
    if not src[i].rect.contains(box) or not src[i].get_contents():
        sys.exit(f"Missing or undersized PDF sheet {i+1}")
    dest = out.new_page(width=w*72/25.4,height=h*72/25.4)
    dest.show_pdf_page(dest.rect,src,i,clip=box,keep_proportion=False)
out.save(sys.argv[2],garbage=4,deflate=True)
`,[raw,out,JSON.stringify(sizes)]);
    return readFileSync(out);
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
}
