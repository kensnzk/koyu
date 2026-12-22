# Preserve floor steps at the IFC boundary

An IFC space can contain several constant-height volumes. Export the
occupied cells under one space identity and omit cells without a ceiling
from its air volume. The floor can still be present.

The extrusion bridge cannot represent fitted storeys or sloping cells.
Refuse these inputs before opening the destination. Return the error to
the caller so a subsequent request can use the same server.
