"""The exporter reads the version stamped on the document, and refuses a spelling it does not know.

**A version nothing reads is not a version.** koyu writes `format` on every canonical document
so that a reader can stop rather than misread; this exporter took the document apart without
looking, and the day the language version key was renamed — `koyu-canonical/1.2` to `2.0` —
nothing here noticed. A wrong IFC is worse than no IFC, because it opens.
"""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from koyu_ifc.export import READS_CANONICAL, export  # noqa: E402


# A spelling this exporter does not read. **Asserted absent rather than assumed absent**: the
# first version of this test hard-coded a value that a later commit added to the allowlist, so
# the guard stopped firing and the test stopped testing anything while still looking deliberate.
UNKNOWN_FORMAT = "koyu-canonical/99.0"


def test_the_sample_is_actually_unknown():
    assert UNKNOWN_FORMAT not in READS_CANONICAL, (
        f"{UNKNOWN_FORMAT} has been added to READS_CANONICAL, so the refusal test below no "
        "longer exercises a refusal — pick a spelling this exporter does not read."
    )


def test_a_format_this_exporter_does_not_know_is_refused():
    with pytest.raises(ValueError) as e:
        export({"canonical": {"format": UNKNOWN_FORMAT, "unit": "mm"}})
    assert UNKNOWN_FORMAT in str(e.value)
    # The message says which side is behind. The document is not the problem.
    assert "Nothing is wrong with the document" in str(e.value)


def test_a_document_with_no_format_at_all_is_refused():
    with pytest.raises(ValueError):
        export({"canonical": {"unit": "mm"}})


def test_the_current_format_is_one_this_exporter_reads(pair):
    """Whatever koyu writes today, this exporter must be listed as reading it.

    The guard is only worth having if the list is kept in step, and this is the check that
    fails on the release that moves the format rather than on a user's machine afterwards.
    """
    model, _ = pair
    assert model["canonical"]["format"] in READS_CANONICAL


@pytest.mark.parametrize("version", ["koyu-canonical/2.0", "koyu-canonical/2.1"])
def test_spatial_model_is_refused_before_export(version):
    with pytest.raises(ValueError, match="spatial mode"):
        export({"canonical": {"format": version, "mode": "spatial", "unit": "mm"}})


@pytest.mark.parametrize("case", ["paths", "surfaces", "local-slope"])
def test_shaped_storeys_cannot_overwrite_an_ifc(case, tmp_path, capsys):
    from koyu_ifc.cli import main

    entry = Path(__file__).resolve().parents[3] / "conformance/cases" / case / "main.muro"
    output = tmp_path / "existing.ifc"
    output.write_bytes(b"previous issue")
    assert main(["export", str(entry), "-o", str(output)]) == 1
    assert "shaped storeys" in capsys.readouterr().err
    assert output.read_bytes() == b"previous issue"


def test_ifc_server_survives_refusal_of_a_shaped_storey(tmp_path, capsys, monkeypatch):
    import io
    import json
    from koyu_ifc.mcp import main

    entry = Path(__file__).resolve().parents[3] / "conformance/cases/paths/main.muro"
    output = tmp_path / "archive.ifc"
    params = {"name": "export_ifc", "arguments": {"file": str(entry), "out": str(output)}}
    calls = [{"id": 1, "method": "tools/call", "params": params}, {"id": 2, "method": "tools/list"}]
    monkeypatch.setattr(sys, "stdin", io.StringIO("".join(json.dumps(c) + "\n" for c in calls)))
    assert main() == 0
    first, second = map(json.loads, capsys.readouterr().out.splitlines())
    assert "shaped storeys" in first["error"]["message"]
    assert second["result"]["tools"][0]["name"] == "export_ifc"
    assert not output.exists()
