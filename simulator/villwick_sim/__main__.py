"""Command line: python -m villwick_sim

    python -m villwick_sim --tier dev                  simulate 5,000 sessions, validate, write CSV files
    python -m villwick_sim --tier dev --load           ... and load them into the database
    python -m villwick_sim --tier baseline --load      the full 100,000 sessions

The database address comes from the DATABASE_URL setting (environment or a .env file in the
repository root). It is used to read the catalog and to load; it is never printed.
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path

from .config import load_assumptions, validate as validate_config

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUT = REPO_ROOT / "simulator" / "output"
DEFAULT_GROUND_TRUTH = REPO_ROOT / "simulator" / "ground_truth.json"
DEFAULT_SEED = 20241101


def read_env_file(path: Path) -> dict[str, str]:
    """Minimal .env reader: KEY=value lines, # comments, optional quotes."""
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def database_url() -> str | None:
    return os.environ.get("DATABASE_URL") or read_env_file(REPO_ROOT / ".env").get("DATABASE_URL")


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="python -m villwick_sim", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--tier", choices=["dev", "test", "baseline"], default="dev",
                   help="volume tier: dev 5,000, test 20,000, baseline 100,000 sessions (default dev)")
    p.add_argument("--seed", type=int, default=DEFAULT_SEED, help=f"random seed (default {DEFAULT_SEED})")
    p.add_argument("--out", type=Path, default=DEFAULT_OUT, help="folder for the CSV files (git-ignored)")
    p.add_argument("--ground-truth", type=Path, default=DEFAULT_GROUND_TRUTH,
                   help="where to write ground_truth.json (do not open it until the findings are written)")
    p.add_argument("--load", action="store_true", help="load the files into the database after validating")
    p.add_argument("--keep", action="store_true", help="with --load, add to existing synthetic rows instead of replacing them")
    p.add_argument("--no-size-report", action="store_true", help="skip the size report after loading")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    url = database_url()
    if not url:
        print("DATABASE_URL is not set. Put it in the environment or in a .env file in the repository root.")
        return 2

    try:
        import psycopg
    except ImportError:
        print('The psycopg package is missing. Install it with: python -m pip install "psycopg[binary]"')
        return 2

    from .catalog import load_catalog, load_metal_prices, load_promotions
    from .export import write_csv, write_ground_truth
    from .pipeline import simulate
    from .validate import validate

    cfg = load_assumptions()
    cfg["volume"]["tier"] = args.tier
    validate_config(cfg)

    started = time.time()
    with psycopg.connect(url) as conn:
        catalog, promotions, metal = load_catalog(conn), load_promotions(conn), load_metal_prices(conn)
    print(f"Catalog: {len(catalog.products)} products, {sum(len(p.variants) for p in catalog.products.values())} "
          f"variants, {len(promotions)} promotions, {len(metal)} metal prices")

    sim = simulate(cfg, catalog, promotions, args.seed, metal)
    print(f"Simulated {len(sim.journeys):,} sessions, {len(sim.state.customers):,} customers, "
          f"{len(sim.orders.orders):,} orders in {time.time() - started:.0f} s")

    report = validate(sim, sim.catalog, promotions)
    print(report.text())
    failed = [c for c in report.checks if c.status == "fail"]
    if failed:
        print(f"\n{len(failed)} validation check(s) failed. Nothing was written or loaded.")
        return 1

    counts = write_csv(sim, args.out)
    gt = write_ground_truth(sim, args.ground_truth)
    print(f"\nWrote {len(counts)} CSV files to {args.out}")
    print(f"Wrote {gt} (do not open it until the findings are written)")

    if not args.load:
        return 0

    from .loader import LoadError, format_size_report, load_all, size_report

    with psycopg.connect(url) as conn:
        try:
            loaded = load_all(conn, args.out, replace=not args.keep)
        except LoadError as exc:
            print(f"\nLoad stopped, nothing was kept: {exc}")
            return 1
        print("\nLoaded: " + ", ".join(f"{t} {n:,}" for t, n in loaded.items()))
        if not args.no_size_report:
            print("\n" + format_size_report(size_report(conn, len(sim.journeys), cfg["volume"]["sessions"]["baseline"])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
