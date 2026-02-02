from __future__ import annotations

from typing import Final

from pint import UnitRegistry

ureg: Final = UnitRegistry()


def convert_value(value: float, from_unit: str, to_unit: str) -> float:
    return (value * ureg.parse_expression(from_unit)).to(to_unit).magnitude
