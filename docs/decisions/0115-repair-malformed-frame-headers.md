# Check a replacement even if the previous header is malformed

The shared frame version check protects a valid earlier header. A broken
quoted token in the old file has no version to preserve. Ignore a source
syntax error only when reading that previous version. File system errors,
candidate parse failures and drawing checks still prevent the write.
