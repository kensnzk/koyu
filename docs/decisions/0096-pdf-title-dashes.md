# Keep Japanese PDF title separators searchable

A Japanese print font can map an em dash to the horizontal bar in
its PDF text map. Both characters can also occur in written labels.
Restore the em dash only if the SVG set contains it and does not
contain the mapped character. Leave ambiguous maps and the visible
glyphs unchanged. Test each spelling in a separate printed set.
