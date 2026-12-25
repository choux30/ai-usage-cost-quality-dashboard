"""Independent integer/fraction oracle. Only run manually when reviewing new fixtures."""

import json
from fractions import Fraction as F
from pathlib import Path


def micro(f):
    scaled = f * 1000000 + F(1, 2)
    return scaled.numerator // scaled.denominator


def fixed(n):
    return f"{n // 1000000}.{n % 1000000:06d}"


def make():
    cases = []
    for unit in (1000, 1000000):
        for i, (a, b, c) in enumerate(
            [
                (0, 0, None),
                (1, 0, None),
                (0, 1, 0),
                (1, 1, 1),
                (999, 1, 0),
                (1000, 1000, None),
                (1001, 0, 1000),
                (1000000, 0, 1000000),
                (8000, 3000, 1000),
                (10500, 2400, 1000),
                (8500, 2100, 1000),
                (999999999, 7, 88888888),
            ]
        ):
            row = dict(input_rate="12", output_rate="36", cached_rate="4", unit=unit)
            event = dict(
                input_tokens=a,
                output_tokens=b,
                cached_input_tokens=c,
                status="error" if i % 3 == 1 else "success",
            )
            cost = micro(F(12 * a + 36 * b - 8 * (c or 0), unit))
            cases.append(
                dict(
                    label=f"{unit}-{i}",
                    row=row,
                    events=[event],
                    expected=[fixed(cost)],
                    total=fixed(cost),
                    reason=f"Charge (12 × {a} + 36 × {b} − 8 × {c or 0}) / {unit}, including any billed failure.",
                )
            )
    for rate in (
        "0",
        "0.001",
        "0.49",
        "0.499999999",
        "0.5",
        "0.500000001",
        "0.51",
        "1.49",
        "1.5",
        "2.5",
        "3.333333333",
        "1000.999999",
    ):
        event = dict(input_tokens=1, output_tokens=0)
        cost = micro(F(rate) / 1000000)
        cases.append(
            dict(
                label=f"tie-{rate}",
                row=dict(input_rate=rate, output_rate="1", unit=1000000),
                events=[event] * 3,
                expected=[fixed(cost)] * 3,
                total=fixed(cost * 3),
                reason=f"Round {rate} microdollars half up for each of three calls before summing.",
            )
        )
    for rate in (None, "0", "0.25", "1", "2", "3.5", "7.2", "12"):
        row = dict(input_rate="12", cached_rate=rate, output_rate="1", unit=1000)
        cost = micro((F(rate or "12") * 500 + 100) / 1000)
        cases.append(
            dict(
                label=f"cache-{rate}",
                row=row,
                events=[
                    dict(input_tokens=500, cached_input_tokens=500, output_tokens=100)
                ],
                expected=[fixed(cost)],
                total=fixed(cost),
                reason=f"Half a unit at {rate or 'the fallback input rate'} plus one tenth for output.",
            )
        )
    return cases


if __name__ == "__main__":
    Path(__file__).with_name("cases.json").write_text(
        json.dumps(make(), indent=2) + "\n"
    )
