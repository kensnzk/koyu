export type Language = "en" | "ja";

// Lookup is restricted to processor-generated captions and enumerated values.
// Identifiers, names, notes, specifications and literal frame text stay verbatim.
const japanese: Record<string,string> = {
  ROOMS:"\u63a5\u7d9a\u5ba4", PLACEMENTS:"\u914d\u7f6e\u53c2\u7167",
  "CEILING PLAN":"\u5929\u4e95\u4f0f\u56f3", "ROOF PLAN":"\u5c4b\u6839\u4f0f\u56f3", "AREAS PLAN":"\u9762\u7a4d\u6c42\u7a4d\u56f3",
  "STAIR PLAN":"\u968e\u6bb5\u5e73\u9762\u8a73\u7d30\u56f3","LONGITUDINAL SECTION":"\u968e\u6bb5\u7e26\u65ad\u9762\u56f3","CROSS SECTION":"\u968e\u6bb5\u6a2a\u65ad\u9762\u56f3",
  "DEVELOPED PROFILE":"\u6b69\u884c\u7dda\u5c55\u958b\u56f3","RISER":"\u8e74\u4e0a\u3052","WAIST":"\u968e\u6bb5\u7248\u539a","HANDRAIL":"\u624b\u3059\u308a","FLOOR OPENING":"\u5e8a\u958b\u53e3",
  SITE:"\u914d\u7f6e\u56f3", INTERIOR:"\u5c55\u958b\u56f3", STAIR:"\u968e\u6bb5\u8a73\u7d30\u56f3", RISE:"\u968e\u9ad8", LANDING:"\u8e0a\u5834", STAIR_WIDTH:"\u968e\u6bb5\u5e45", TREAD:"\u8e0f\u9762",
  ROOM:"\u5ba4", REGION:"\u90e8\u4f4d", FLOOR:"\u5e8a", "WALL FINISH":"\u58c1\u4ed5\u4e0a", "CEILING FINISH":"\u5929\u4e95\u4ed5\u4e0a",
  "MATERIAL / TYPE":"\u6750\u6599\uff0f\u578b\u5f0f", COMPONENT:"\u69cb\u6210\u54c1", OPENING:"\u5efa\u5177", PART:"\u90e8\u6750",
  INDOOR:"\u5c4b\u5185", OUTDOOR:"\u5c4b\u5916", EXCLUDED:"\u7b97\u5165\u5916",
  REVISION:"\u6539\u8a02", ISSUED:"\u6539\u8a02\u65e5", CHANGE:"\u5909\u66f4\u5185\u5bb9",
  CLIENT:"\u5efa\u7bc9\u4e3b", AUTHOR:"\u4f5c\u56f3", CHECKED:"\u691c\u56f3", DATE:"\u4f5c\u56f3\u65e5", STATUS:"\u56f3\u9762\u533a\u5206", OFFICE:"\u8a2d\u8a08\u4e8b\u52d9\u6240",
  PROJECT:"\u5de5\u4e8b\u540d\u79f0", TITLE:"\u56f3\u9762\u540d\u79f0", SCALE:"\u7e2e\u5c3a", PAGE:"\u9801", SHEET:"\u56f3\u9762\u756a\u53f7", "As shown":"\u56f3\u793a",
  Untitled:"\u540d\u79f0\u672a\u8a2d\u5b9a", plan:"\u5e73\u9762\u56f3", "spatial plan":"\u7a7a\u9593\u914d\u7f6e\u56f3", "void above":"\u4e0a\u90e8\u5439\u629c\u3051",
  void:"\u5439\u629c\u3051", "semi-outdoor":"\u534a\u5c4b\u5916", "Dashed: unresolved boundary":"\u7834\u7dda\u306f\u672a\u78ba\u5b9a\u306e\u5883\u754c\u3092\u793a\u3059",
  slope:"\u52fe\u914d", units:"\u57fa", section:"\u65ad\u9762\u56f3", elevation:"\u7acb\u9762\u56f3", axonometric:"\u8ef8\u6e2c\u56f3",
  S:"\u5357", N:"\u5317", E:"\u6771", W:"\u897f", looking:"\u65b9\u5411\u3092\u898b\u308b",
  SECTION:"\u65ad\u9762\u8a73\u7d30\u56f3", PLAN:"\u5e73\u9762\u8a73\u7d30\u56f3", ELEVATION:"\u59ff\u56f3", CEILING:"\u5929\u4e95\u9ad8",
  "OPENING SCHEDULE":"\u5efa\u5177\u8868", ALL:"\u5168\u5efa\u5177", TYPED:"\u578b\u5f0f\u6307\u5b9a", UNTYPED:"\u578b\u5f0f\u672a\u6307\u5b9a",
  DOOR:"\u6249", WINDOW:"\u7a93", CODE:"\u5efa\u5177\u7b26\u53f7", FRONT:"\u59ff\u56f3", TYPE:"\u578b\u5f0f", NAME:"\u540d\u79f0",
  KIND:"\u7a2e\u5225", QTY:"\u6570\u91cf", WIDTH:"\u958b\u53e3\u5e45", HEIGHT:"\u958b\u53e3\u9ad8\u3055", SILL:"\u4e0b\u7aef", HEAD:"\u4e0a\u7aef",
  STYLE:"\u958b\u9589\u65b9\u5f0f", PANELS:"\u679a\u6570", HINGE:"\u540a\u5143", SWING:"\u958b\u304d\u65b9\u5411", SPEC:"\u4ed5\u69d8", FIRE:"\u9632\u706b\u4ed5\u69d8",
  DETAIL:"\u8a73\u7d30", WALL:"\u58c1\u539a", LEVELS:"\u968e\u5225\u6570\u91cf", "SILL / HEAD":"\u4e0b\u7aef\uff0f\u4e0a\u7aef", "Opening outline":"\u958b\u53e3\u5916\u5f62",
  "ON SHEET":"\u7b87\u6240\uff08\u672c\u56f3\uff09", SELECTED:"\u7b87\u6240\uff08\u5408\u8a08\uff09", panels:"\u679a", door:"\u6249", window:"\u7a93",
  hinged:"\u7247\u958b\u304d", "hinged-double":"\u4e21\u958b\u304d", "hinged-unequal":"\u89aa\u5b50\u958b\u304d",
  sliding:"\u7247\u5f15\u304d", "sliding-double":"\u5f15\u5206\u3051", "sliding-bypass":"\u5f15\u9055\u3044",
  auto:"\u81ea\u52d5\u6249", "auto-single":"\u81ea\u52d5\u7247\u5f15\u304d", "auto-double":"\u81ea\u52d5\u5f15\u5206\u3051", entrance:"\u7384\u95a2\u6249",
  "gate-hinged":"\u7247\u958b\u304d\u9580\u6249", "gate-hinged-double":"\u4e21\u958b\u304d\u9580\u6249", "gate-sliding":"\u5f15\u6238\u9580\u6249",
  "rolling-shutter":"\u5dfb\u4e0a\u3052\u30b7\u30e3\u30c3\u30bf\u30fc", overhead:"\u30aa\u30fc\u30d0\u30fc\u30d8\u30c3\u30c9\u30c9\u30a2",
  fixed:"\u306f\u3081\u6bba\u3057", projecting:"\u7a81\u51fa\u3057", "curtain-wall":"\u30ab\u30fc\u30c6\u30f3\u30a6\u30a9\u30fc\u30eb",
  left:"\u5de6", right:"\u53f3",
};

export function wording(language:Language="en") {
  return (key:string) => language==="ja" && Object.hasOwn(japanese,key) ? japanese[key]! : key;
}

export const japaneseFont = "'Hiragino Sans','Yu Gothic','Noto Sans CJK JP','Noto Sans JP','Meiryo',sans-serif";
export const languageAttributes = (language:Language="en") => language==="ja" ? ' lang="ja" xml:lang="ja"' : "";
