"""Product catalog as the simulator sees it.

Read once from the database (load_catalog) and then used as plain data, so the
behavior model never touches the database while it runs.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Variant:
    variant_id: int
    product_id: int
    size_label: str
    list_price: float
    unit_cost: float = 0.0               # current unit cost snapshot (metal + stone + labor)


@dataclass(frozen=True)
class Product:
    product_id: int
    name: str
    category_id: int
    collection_id: int
    price_tier: str                      # Entry | Core | Signature
    variants: tuple[Variant, ...]


@dataclass(frozen=True)
class Bundle:
    bundle_id: int
    name: str
    discount_pct: float                  # fraction, 0.10 = 10 percent
    product_ids: tuple[int, ...]


@dataclass(frozen=True)
class Catalog:
    products: dict[int, Product]
    bundles: dict[int, Bundle]
    category_names: dict[int, str] = field(default_factory=dict)

    @property
    def product_ids(self) -> list[int]:
        return sorted(self.products)


def load_catalog(conn) -> Catalog:
    """Read active products, variants and bundles through a psycopg connection."""
    with conn.cursor() as cur:
        cur.execute("""
            select product_id, name, category_id, collection_id, price_tier
            from app.products where is_active order by product_id""")
        product_rows = cur.fetchall()
        cur.execute("""
            select variant_id, product_id, size_label, list_price, current_unit_cost
            from app.product_variants where is_active order by variant_id""")
        variant_rows = cur.fetchall()
        cur.execute("""
            select bundle_id, name, discount_pct
            from app.bundles where is_active order by bundle_id""")
        bundle_rows = cur.fetchall()
        cur.execute("select bundle_id, product_id from app.bundle_items order by bundle_id, product_id")
        item_rows = cur.fetchall()
        cur.execute("select category_id, name from app.categories")
        category_rows = cur.fetchall()

    variants: dict[int, list[Variant]] = {}
    for vid, pid, label, price, cost in variant_rows:
        variants.setdefault(pid, []).append(Variant(vid, pid, label, float(price), float(cost)))

    products = {
        pid: Product(pid, name, cat, col, tier, tuple(variants[pid]))
        for pid, name, cat, col, tier in product_rows
        if pid in variants                      # a product with no active variant cannot be sold
    }
    members: dict[int, list[int]] = {}
    for bid, pid in item_rows:
        members.setdefault(bid, []).append(pid)
    bundles = {
        bid: Bundle(bid, name, float(disc), tuple(members[bid]))
        for bid, name, disc in bundle_rows
        if bid in members and all(p in products for p in members[bid])
    }
    return Catalog(products, bundles, {cid: name for cid, name in category_rows})


def load_promotions(conn) -> list:
    """Read the campaigns and what each one targets (empty targets mean the whole catalog)."""
    from .demand import Promotion

    with conn.cursor() as cur:
        cur.execute("""
            select promotion_id, start_date, end_date,
                   case when discount_type = 'percent' then discount_value else 0 end
            from app.promotions order by promotion_id""")
        promos = cur.fetchall()
        cur.execute("select promotion_id, category_id, product_id from app.promotion_targets")
        targets = cur.fetchall()
    cats: dict[int, list[int]] = {}
    prods: dict[int, list[int]] = {}
    for pid, cat, prod in targets:
        if cat is not None:
            cats.setdefault(pid, []).append(cat)
        if prod is not None:
            prods.setdefault(pid, []).append(prod)
    return [Promotion(pid, start, end, float(disc), tuple(sorted(cats.get(pid, []))),
                      tuple(sorted(prods.get(pid, []))))
            for pid, start, end, disc in promos]
