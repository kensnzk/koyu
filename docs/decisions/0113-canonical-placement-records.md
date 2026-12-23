# Identify additional canonical records with format 2.1

Consumers dispatch on the format before reading a building version.
Top-level placements and requested opening dimensions extend the record
schema. Emit koyu-canonical/2.1 for every source, including older buildings
and spatial models. Keep each source's language declaration unchanged.

The format value changes the bytes even when a building uses neither
addition. For existing fixtures, change only that value. Verify the bytes
against the previous serialization and retain all Form fingerprints.
The bundled IFC consumer reads the same building fields in both formats
and continues to reject spatial models.
