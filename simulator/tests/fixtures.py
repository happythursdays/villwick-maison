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
