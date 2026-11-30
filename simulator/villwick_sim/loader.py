"""Load the CSV files into Postgres (Supabase) and measure the size.

Rules (spec section 10):
  * Tables load in dependency order, in a single transaction: if anything is
    rejected, nothing is kept.
  * A rerun first deletes the previous synthetic rows, and only those. Rows from
    real testers (data_origin = 'tester', or customers with an auth user) stay.
  * The database checks every row against its constraints, so a bad row stops the
    load with the table and the reason.
"""

from __future__ import annotations

from pathlib import Path

from .export import TABLE_COLUMNS

# Delete previous synthetic rows, children first. Tables without a data_origin column are
# reached through the synthetic rows that own them.
SYNTHETIC = "(select customer_id from app.customers where data_origin = 'synthetic' and auth_user_id is null)"
DELETES: list[tuple[str, str]] = [
    ("events", "data_origin = 'synthetic'"),
    ("wishlist_items", f"customer_id in {SYNTHETIC}"),
    ("returns", "order_item_id in (select oi.order_item_id from app.order_items oi join app.orders o "
                "on o.order_id = oi.order_id where o.data_origin = 'synthetic')"),
    ("payments", f"checkout_id in (select checkout_id from app.checkout_sessions where customer_id in {SYNTHETIC})"),
    ("order_status_history", "order_id in (select order_id from app.orders where data_origin = 'synthetic')"),
    ("order_items", "order_id in (select order_id from app.orders where data_origin = 'synthetic')"),
    ("orders", "data_origin = 'synthetic'"),
    ("checkout_sessions", f"customer_id in {SYNTHETIC}"),
    ("cart_items", "cart_id in (select cart_id from app.carts where session_id in "
                   "(select session_id from app.sessions where data_origin = 'synthetic'))"),
    ("carts", "session_id in (select session_id from app.sessions where data_origin = 'synthetic')"),
    ("sessions", "data_origin = 'synthetic'"),
    ("consent_log", f"customer_id in {SYNTHETIC}"),
    ("customer_addresses", f"customer_id in {SYNTHETIC}"),
    ("customers", "data_origin = 'synthetic' and auth_user_id is null"),
    ("price_changes", "true"),                       # the whole table is simulated
    ("banners", "true"),
]
assert {t for t, _ in DELETES} == set(TABLE_COLUMNS)

ID_COLUMNS = {"banners": "banner_id", "price_changes": "price_change_id", "customer_addresses": "address_id",
              "consent_log": "consent_id", "carts": "cart_id", "cart_items": "cart_item_id",
              "checkout_sessions": "checkout_id", "orders": "order_id", "order_items": "order_item_id",
              "order_status_history": "history_id", "payments": "payment_id", "returns": "return_id",
              "wishlist_items": "wishlist_item_id", "events": "event_id"}


class LoadError(RuntimeError):
    """A table was rejected by the database."""


def delete_synthetic(conn) -> dict[str, int]:
    """Remove the previous synthetic rows (children first). Returns rows deleted per table."""
    deleted = {}
    with conn.cursor() as cur:
        for table, where in DELETES:
            cur.execute(f"delete from app.{table} where {where}")
            deleted[table] = cur.rowcount
    return deleted


def load_table(conn, table: str, path: Path) -> int:
    columns = ", ".join(TABLE_COLUMNS[table])
    sql = f"copy app.{table} ({columns}) from stdin with (format csv, header true)"
    try:
        with conn.cursor() as cur:
            with open(path, "rb") as handle, cur.copy(sql) as copy:
                while chunk := handle.read(1 << 20):
                    copy.write(chunk)
            rows = cur.rowcount
    except Exception as exc:                              # the database names the constraint it hit
        raise LoadError(f"{table}: {str(exc).strip().splitlines()[0]}") from exc
    return rows


def reset_sequences(conn) -> None:
    """Move each identity counter past the highest loaded id, so new rows from the site never collide."""
    with conn.cursor() as cur:
        for table, column in ID_COLUMNS.items():
            cur.execute(
                f"select setval(pg_get_serial_sequence('app.{table}', '{column}'), "
                f"greatest(coalesce((select max({column}) from app.{table}), 0), 1))")


def load_all(conn, folder: Path | str, replace: bool = True) -> dict[str, int]:
    """Load every table in one transaction. Returns rows loaded per table."""
    folder = Path(folder)
    missing = [t for t in TABLE_COLUMNS if not (folder / f"{t}.csv").exists()]
    if missing:
        raise LoadError(f"missing CSV files: {', '.join(missing)}")
    loaded = {}
    try:
        if replace:
            delete_synthetic(conn)
        for table in TABLE_COLUMNS:
            loaded[table] = load_table(conn, table, folder / f"{table}.csv")
        reset_sequences(conn)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return loaded


def size_report(conn, loaded_sessions: int, target_sessions: int = 100_000) -> list[tuple[str, int, int, int]]:
    """(table, rows, bytes now, bytes extrapolated) for each simulated table, indexes included."""
    scale = target_sessions / max(1, loaded_sessions)
    out = []
    with conn.cursor() as cur:
        for table in TABLE_COLUMNS:
            cur.execute(f"select count(*), pg_total_relation_size('app.{table}') from app.{table}")
            rows, size = cur.fetchone()
            if table in ("banners", "price_changes"):          # fixed size, does not grow with sessions
                out.append((table, rows, size, size))
            else:
                out.append((table, rows, size, int(size * scale)))
    return out


def format_size_report(report, cap_mb: int = 400) -> str:
    lines = [f"{'table':<22}{'rows':>10}{'now (MB)':>12}{'at full (MB)':>14}"]
    for table, rows, now, full in report:
        lines.append(f"{table:<22}{rows:>10,}{now / 1e6:>12.2f}{full / 1e6:>14.2f}")
    total_now = sum(r[2] for r in report)
    total_full = sum(r[3] for r in report)
    lines.append(f"{'total':<22}{sum(r[1] for r in report):>10,}{total_now / 1e6:>12.2f}{total_full / 1e6:>14.2f}")
    lines.append(f"Plan cap for synthetic data: {cap_mb} MB. Extrapolated total: {total_full / 1e6:.0f} MB "
                 f"({'within' if total_full / 1e6 <= cap_mb else 'OVER'} the cap).")
    return "\n".join(lines)
