import type {Pt} from "../core/model.js";
import { contours } from "../core/contours.js";
export { contours };
/** Join adjacent pieces in paint order without moving a face past another subject. */
export function* faces<T>(
  items: T[], same: (a: T, b: T) => boolean, polygon: (item: T) => Pt[],
): Generator<[T, Pt[][]?]> {
  for (let i = 0; i < items.length;) {
    const start = i;
    const first = items[i++]!;
    while (i < items.length && same(first, items[i]!)) i++;
    if (i > start + 1) {
      const loops = contours(items.slice(start, i).map(polygon));
      if (loops) {
        yield [first, loops];
        continue;
      }
    }
    for (let j = start; j < i; j++) yield [items[j]!];
  }
}
