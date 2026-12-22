// koyu — 敷地の問い (MUN-149/150)
// 敷地面積・接道・建蔽率・容積率を、宣言ではなく構成から導出する。
// 敷地 = site:1 属性を持つゾーン。地上の外部空間 (庭・アプローチ) はL1上の実在の空間として
// 建物の周りをタイルし、道路・隣地は /out を割った複数のexterior空間 (道路は road:幅員)。

import { unionArea } from "./poly.js";
import { segmentLength, segmentsFor } from "./graph.js";
import {
  hasRegion,
  hasPolygonAllocation,
  areaM2,
  isIndoor,
  polygonAreaM2,
  measuredPieces,
  roundAreaM2,
  allocatedPieces,
  unionAreaM2,
  type Model,
  type SitePolygon,
  type Space,
  type Zone,
  isOutside
} from "./model.js";

export interface RoadFrontage {
  road: Space;
  /** 幅員 mm (road:属性) */
  width: number;
  /** 接道長 mm (導出) */
  frontage: number;
}

export interface SiteReport {
  siteZone?: Zone;
  /** 敷地形状 (polygon宣言 — ADR-0011)。あるとき導出面積はこの多角形から出る */
  polygon?: SitePolygon;
  /** 宣言された敷地面積 m² (zoneのarea:属性 — 測量値) */
  declaredArea?: number;
  /** 導出された敷地面積 m² (敷地形状があれば多角形、なければ敷地内空間+建物水平投影の合併) */
  derivedArea: number;
  /** 建築面積 m² (屋内空間の水平投影の合併 — 庇・バルコニーの算入は粗い) */
  footprint: number;
  /** 延べ面積 m² (屋内床面積の合計) */
  totalFloor: number;
  /** 面積率の分母 — 宣言があれば宣言、無ければ導出 */
  areaBasis: number;
  /**
   * 建蔽率 % (建築面積 ÷ 分母、小数第1位)。分母が 0 なら `undefined`。
   * **数であって合否ではない** — 指定建蔽率と比べるのは規則の側の仕事である
   */
  coveragePercent?: number;
  /** 容積率 % (延べ面積 ÷ 分母、小数第1位)。分母が 0 なら `undefined` */
  floorAreaRatioPercent?: number;
  roads: RoadFrontage[];
}

export function siteReport(model: Model): SiteReport {
  if (model.curveIssue) throw model.curveIssue;
  const siteZone = [...model.zones.values()].find((z) => z.attrs["site"] === 1);
  const declared = siteZone?.attrs["area"];

  const spaces = [...model.spaces.values()];
  const indoor = spaces.filter((s) => s.level && isIndoor(model, s));
  const siteChildren = siteZone
    ? spaces.filter((s) => s.path.startsWith(siteZone.path + "/") && hasRegion(s))
    : [];

  const polygon = siteZone ? model.polygons.get(siteZone.path) : undefined;
  const allocated = [...siteChildren, ...indoor];
  const projection = (rooms: Space[]) => roundAreaM2(unionArea(rooms.flatMap(measuredPieces)) / 1e6);
  const footprint = projection(indoor);
  const derivedArea = polygon
    ? roundAreaM2(polygonAreaM2(polygon.points))
    : allocated.some(s => s.curvedRegion)
      ? siteChildren.length ? projection(allocated) : footprint
      : allocated.some(hasPolygonAllocation)
        ? roundAreaM2(unionArea(allocated.flatMap(allocatedPieces)) / 1e6)
        : unionAreaM2(allocated.flatMap(s => s.rects));
  const totalFloor =
    Math.round(indoor.reduce((sum, s) => sum + (areaM2(s) ?? 0), 0) * 100) / 100;

  // 接道: road:幅員 を持つexterior空間ごとに、敷地 (siteゾーン配下の空間) との境界線分の長さを合算。
  // 建物の外壁が道路に面していても、それは接道ではない
  const roads: RoadFrontage[] = [];
  for (const road of spaces) {
    if (!isOutside(road) || typeof road.attrs["road"] !== "number") continue;
    let frontage = 0;
    for (const b of model.boundaries) {
      const otherPath = b.a === road.path ? b.b : b.b === road.path ? b.a : undefined;
      if (!otherPath) continue;
      if (!siteZone || !otherPath.startsWith(siteZone.path + "/")) continue;
      for (const seg of segmentsFor(model, b)) frontage += segmentLength(seg);
    }
    roads.push({ road, width: road.attrs["road"], frontage: Math.round(frontage) });
  }

  // 面積率は一箇所でだけ丸める。CLI・MCP・規則が各々で割れば、いずれ片方だけがずれる
  const areaBasis = typeof declared === "number" ? declared : derivedArea;
  const percent = (part: number): number | undefined =>
    areaBasis === 0 ? undefined : Math.round((part / areaBasis) * 1000) / 10;

  return {
    ...(siteZone ? { siteZone } : {}),
    ...(polygon ? { polygon } : {}),
    ...(typeof declared === "number" ? { declaredArea: declared } : {}),
    derivedArea,
    footprint,
    totalFloor,
    areaBasis,
    ...(percent(footprint) !== undefined ? { coveragePercent: percent(footprint) } : {}),
    ...(percent(totalFloor) !== undefined ? { floorAreaRatioPercent: percent(totalFloor) } : {}),
    roads,
  };
}
