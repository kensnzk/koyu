# Require evidence of the stored version before writing a newer frame

An unreadable file may still carry a valid earlier header. Treating
a permission error like a syntax error would allow a newer header
to break other sets. Report the missing read access and leave the
file untouched. A complete frame using the earlier grammar remains
compatible with both editions and still passes through preflight.
