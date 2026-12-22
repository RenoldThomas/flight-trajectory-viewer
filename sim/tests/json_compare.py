"""Compare recorded JSON with fresh output, allowing only last-digit float noise."""

import math

# Floats are compared, not matched bit for bit: libm differs between macOS and Linux in the
# last digit (e.g. flight time 356.78550205201805 vs 356.78550205201486), and the fixtures
# are recorded on a developer machine but checked in CI.
REL_TOL = 1e-12


def same(a: object, b: object, where: str = "$") -> str | None:
    """Return where a and b first differ, or None when they match."""
    if isinstance(a, float) or isinstance(b, float):
        ok = isinstance(a, int | float) and isinstance(b, int | float)
        if ok and math.isclose(a, b, rel_tol=REL_TOL, abs_tol=1e-9):
            return None
        return f"{where}: {a!r} != {b!r}"
    if isinstance(a, dict) and isinstance(b, dict):
        if a.keys() != b.keys():
            return f"{where}: keys {sorted(a)} != {sorted(b)}"
        return next((d for k in a if (d := same(a[k], b[k], f"{where}.{k}"))), None)
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            return f"{where}: length {len(a)} != {len(b)}"
        return next(
            (
                d
                for i, (x, y) in enumerate(zip(a, b, strict=True))
                if (d := same(x, y, f"{where}[{i}]"))
            ),
            None,
        )
    return None if a == b and type(a) is type(b) else f"{where}: {a!r} != {b!r}"
