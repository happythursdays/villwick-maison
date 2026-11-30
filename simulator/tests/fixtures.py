"""A small made-up catalog for tests, so they need no database."""

from villwick_sim.catalog import Bundle, Catalog, Product, Variant


def small_catalog() -> Catalog:
    tiers = ["Entry", "Core", "Signature"]
    products = {}
    vid = 1
    for pid in range(1, 13):
        category = (pid - 1) % 4 + 1
        variants = []
        for size in ("S", "M") if category == 1 else ("One size",):
            price = 5000.0 * (1 + pid % 3)
            variants.append(Variant(vid, pid, size, price, round(price * 0.45, 2)))
            vid += 1
        products[pid] = Product(pid, f"Product {pid}", category, 1, tiers[pid % 3], tuple(variants))
    bundles = {
        1: Bundle(1, "Set one", 0.10, (1, 2, 3)),
        2: Bundle(2, "Set two", 0.10, (4, 5, 6)),
    }
    return Catalog(products, bundles, {1: "Rings", 2: "Necklaces", 3: "Earrings", 4: "Bracelets"})


def priced_catalog() -> Catalog:
    """The small catalog with metal weights and cost inputs, so a price history can be built."""
    from dataclasses import replace
    base = small_catalog()
    products = {}
    for pid, p in base.products.items():
        metal = ("18k yellow gold", "Sterling silver 925", "Platinum 950")[pid % 3]
        variants = tuple(replace(v, list_price=40000.0 * (1 + pid % 3), unit_cost=16000.0 * (1 + pid % 3),
                                 metal_weight_g=3.0, stone_cost=2000.0, labor_cost=1000.0)
                         for v in p.variants)
        products[pid] = replace(p, variants=variants, metal=metal)
    return replace(base, products=products)


def metal_series(start=(2024, 11), months=24, year1_growth=0.03, year2_growth=0.0):
    """Monthly metal prices (PHP per gram): rises through year 1, flat in year 2."""
    from datetime import date
    prices, level = {}, {"gold": 5000.0, "silver": 60.0, "platinum": 1800.0}
    year, month = start
    for k in range(months):
        for metal in level:
            prices[(date(year, month, 1), metal)] = level[metal]
        growth = year1_growth if k < 11 else year2_growth
        level = {m: v * (1 + growth) for m, v in level.items()}
        month += 1
        if month == 13:
            year, month = year + 1, 1
    return prices
