# Attach expected results to the tests that measure them

Keep portable cases for canonical data, diagnostics and geometry.
Use named tests for features that also depend on file composition,
clients, views or printing. Assign every schema field to a requirement
and list its expected result independently of the processor.

An executed line can produce an incorrect value. Check measured
coordinates, quantities, identifiers, differences and diagnostics.
Keep the required test names independently of the runner so that
deleting a test cannot satisfy the requirement. Run the complete suite
once in CI with both the file and observation checks enabled.
