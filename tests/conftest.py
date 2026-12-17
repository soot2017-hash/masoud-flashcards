import shutil
import tempfile
from pathlib import Path

import build
import pytest

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="session")
def site(tmp_path_factory):
    out = tmp_path_factory.mktemp("build") / "site"
    build.build(out)
    return out


@pytest.fixture(scope="session")
def site_factory():
    built = []

    def make():
        out = Path(tempfile.mkdtemp()) / "site"
        build.build(out)
        built.append(out.parent)
        return out

    yield make
    for path in built:
        shutil.rmtree(path, ignore_errors=True)
