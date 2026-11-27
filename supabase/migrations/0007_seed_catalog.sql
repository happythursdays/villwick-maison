-- 0007_seed_catalog.sql
-- Maison Vill-Wick (villwick-maison), milestone M1.
--
-- Loads the version 1 catalog from villwick_catalog_design.xlsx (v0.1):
-- 4 categories, 6 collections, 40 products, 117 variants, 4 sets with their
-- 12 pieces, and the promotion calendar from the simulator specification.
--
-- Requires migrations 0001 to 0006. Safe to run more than once: rows that
-- already exist are left alone (nothing is overwritten or deleted).
--
-- Assumptions made in this file
--   * Every size of a product has the same metal weight and list price. The
--     workbook gives one weight and price per product.
--   * unit cost = metal weight x effective metal cost per gram at the workbook
--     reference date (Nov 2026: gold 3,950, silver 51, platinum 1,525 USD per
--     troy ounce, USD to PHP 62.9) + stone cost + labor cost.
--   * Descriptions, images and banners are not seeded yet. Images are sourced
--     last, with a source log (see CREDITS.md).
--   * inventory is not seeded: stock is not simulated in version 1.
--   * Collection launch dates follow the simulator window (Nov 2024 to Oct 2026).
--   * Promotion rows come from the simulator specification (still a draft).
--     Year 1 seasonal events without a discount have a discount of 0, so their
--     lift can be compared with the discounted events of year 2.

-- Categories
insert into app.categories (category_id, name) values
  (1, 'Rings'),
  (2, 'Necklaces'),
  (3, 'Earrings'),
  (4, 'Bracelets')
on conflict (category_id) do nothing;

-- Collections
insert into app.collections (collection_id, name, launch_date) values
  (1, 'Classics', '2024-11-01'),
  (2, 'Bridal', '2024-11-01'),
  (3, 'Everyday', '2024-11-01'),
  (4, 'Valentine''s', '2025-02-01'),
  (5, 'Mother''s Day', '2025-05-01'),
  (6, 'Holiday', '2024-11-15')
on conflict (collection_id) do nothing;

-- Products
insert into app.products (product_id, sku_base, name, category_id, collection_id, metal, primary_stone, stone_note, price_tier) values
  (1, 'VW-RNG-001', 'Solene Solitaire Ring', 1, 2, '18k white gold', 'Diamond', '0.50 ct round', 'Signature'),
  (2, 'VW-RNG-002', 'Eloise Halo Ring', 1, 2, '18k yellow gold', 'Diamond', '0.30 ct center with halo', 'Signature'),
  (3, 'VW-RNG-003', 'Etoile Diamond Ring', 1, 1, '18k white gold', 'Diamond', '0.20 ct round', 'Signature'),
  (4, 'VW-RNG-004', 'Celeste Sapphire Ring', 1, 1, '18k white gold', 'Sapphire', '0.60 ct oval', 'Signature'),
  (5, 'VW-RNG-005', 'Verde Emerald Ring', 1, 1, '18k yellow gold', 'Emerald', '0.50 ct emerald cut', 'Signature'),
  (6, 'VW-RNG-006', 'Aube Diamond Band', 1, 2, 'Platinum 950', 'Diamond', '0.15 ct total, pave', 'Signature'),
  (7, 'VW-RNG-007', 'Lune Signet Ring', 1, 1, '18k yellow gold', 'None', null, 'Signature'),
  (8, 'VW-RNG-008', 'Fil Stacking Ring', 1, 3, '18k rose gold', 'None', null, 'Core'),
  (9, 'VW-RNG-009', 'Perle Pearl Ring', 1, 3, '18k yellow gold', 'Freshwater pearl', '6 mm', 'Core'),
  (10, 'VW-RNG-010', 'Petite Silver Ring', 1, 3, 'Sterling silver 925', 'None', null, 'Entry'),
  (11, 'VW-RNG-011', 'Aria Silver Pearl Ring', 1, 3, 'Sterling silver 925', 'Freshwater pearl', '6 mm', 'Entry'),
  (12, 'VW-RNG-012', 'Rosalie Heart Ring', 1, 4, '18k rose gold', 'Diamond', '0.05 ct accent', 'Core'),
  (13, 'VW-NCK-013', 'Etoile Diamond Pendant', 2, 1, '18k white gold', 'Diamond', '0.30 ct round, chain included', 'Signature'),
  (14, 'VW-NCK-014', 'Fil Chain Necklace', 2, 3, '18k yellow gold', 'None', null, 'Core'),
  (15, 'VW-NCK-015', 'Perle Pearl Pendant', 2, 3, '18k yellow gold', 'Freshwater pearl', '7 mm, chain included', 'Core'),
  (16, 'VW-NCK-016', 'Lune Crescent Pendant', 2, 1, '18k yellow gold', 'None', 'chain included', 'Core'),
  (17, 'VW-NCK-017', 'Celeste Sapphire Pendant', 2, 1, '18k white gold', 'Sapphire', '0.40 ct, chain included', 'Core'),
  (18, 'VW-NCK-018', 'Silver Chain Necklace', 2, 3, 'Sterling silver 925', 'None', null, 'Entry'),
  (19, 'VW-NCK-019', 'Rosalie Heart Pendant', 2, 4, '18k rose gold', 'None', 'heart, chain included', 'Core'),
  (20, 'VW-NCK-020', 'Mother and Child Pendant', 2, 5, '18k rose gold', 'Diamond', 'two 0.05 ct accents', 'Core'),
  (21, 'VW-NCK-021', 'Noel Snowflake Pendant', 2, 6, 'Sterling silver 925', 'Diamond', '0.03 ct accent', 'Entry'),
  (22, 'VW-NCK-022', 'Riviere Diamond Necklace', 2, 1, 'Platinum 950', 'Diamond', '1.00 ct total', 'Signature'),
  (23, 'VW-EAR-023', 'Fil Stud Earrings', 3, 3, '18k yellow gold', 'None', 'pair', 'Core'),
  (24, 'VW-EAR-024', 'Etoile Diamond Studs', 3, 1, '18k white gold', 'Diamond', '0.20 ct total, pair', 'Signature'),
  (25, 'VW-EAR-025', 'Perle Drop Earrings', 3, 3, '18k yellow gold', 'Freshwater pearl', '7 mm, pair', 'Core'),
  (26, 'VW-EAR-026', 'Fil Mini Hoop Earrings', 3, 3, '18k rose gold', 'None', 'pair', 'Core'),
  (27, 'VW-EAR-027', 'Silver Hoop Earrings', 3, 3, 'Sterling silver 925', 'None', 'pair', 'Entry'),
  (28, 'VW-EAR-028', 'Silver Pearl Studs', 3, 3, 'Sterling silver 925', 'Freshwater pearl', '6 mm, pair', 'Entry'),
  (29, 'VW-EAR-029', 'Celeste Sapphire Studs', 3, 1, '18k white gold', 'Sapphire', '0.50 ct total, pair', 'Core'),
  (30, 'VW-EAR-030', 'Aurore Chandelier Earrings', 3, 1, '18k yellow gold', 'Diamond', '0.40 ct total, pair', 'Signature'),
  (31, 'VW-EAR-031', 'Rosalie Heart Studs', 3, 4, '18k rose gold', 'None', 'pair', 'Core'),
  (32, 'VW-EAR-032', 'Bloom Pearl Earrings', 3, 5, '18k rose gold', 'Freshwater pearl', 'with diamond accents, pair', 'Core'),
  (33, 'VW-BRC-033', 'Fil Chain Bracelet', 4, 3, '18k yellow gold', 'None', null, 'Core'),
  (34, 'VW-BRC-034', 'Riviere Tennis Bracelet', 4, 1, '18k white gold', 'Diamond', '1.00 ct total', 'Signature'),
  (35, 'VW-BRC-035', 'Lune Cuff', 4, 1, '18k yellow gold', 'None', null, 'Signature'),
  (36, 'VW-BRC-036', 'Perle Pearl Bracelet', 4, 5, '18k yellow gold', 'Freshwater pearl', '5 mm strand', 'Core'),
  (37, 'VW-BRC-037', 'Silver Chain Bracelet', 4, 3, 'Sterling silver 925', 'None', null, 'Entry'),
  (38, 'VW-BRC-038', 'Noel Charm Bracelet', 4, 6, 'Sterling silver 925', 'None', null, 'Entry'),
  (39, 'VW-BRC-039', 'Noel Diamond Bangle', 4, 6, '18k rose gold', 'Diamond', '0.10 ct accent', 'Signature'),
  (40, 'VW-BRC-040', 'Lune Bangle', 4, 1, '18k yellow gold', 'None', null, 'Signature')
on conflict (product_id) do nothing;

-- Variants (one row per size)
insert into app.product_variants (variant_id, product_id, sku, size_label, metal_weight_g, stone_cost, labor_cost, list_price, current_unit_cost) values
  (1, 1, 'VW-RNG-001-US5', 'US 5', 3.40, 90000.00, 9000.00, 298500.00, 119369.42),
  (2, 1, 'VW-RNG-001-US6', 'US 6', 3.40, 90000.00, 9000.00, 298500.00, 119369.42),
  (3, 1, 'VW-RNG-001-US7', 'US 7', 3.40, 90000.00, 9000.00, 298500.00, 119369.42),
  (4, 1, 'VW-RNG-001-US8', 'US 8', 3.40, 90000.00, 9000.00, 298500.00, 119369.42),
  (5, 1, 'VW-RNG-001-US9', 'US 9', 3.40, 90000.00, 9000.00, 298500.00, 119369.42),
  (6, 2, 'VW-RNG-002-US5', 'US 5', 3.80, 55000.00, 12000.00, 224500.00, 89765.82),
  (7, 2, 'VW-RNG-002-US6', 'US 6', 3.80, 55000.00, 12000.00, 224500.00, 89765.82),
  (8, 2, 'VW-RNG-002-US7', 'US 7', 3.80, 55000.00, 12000.00, 224500.00, 89765.82),
  (9, 2, 'VW-RNG-002-US8', 'US 8', 3.80, 55000.00, 12000.00, 224500.00, 89765.82),
  (10, 2, 'VW-RNG-002-US9', 'US 9', 3.80, 55000.00, 12000.00, 224500.00, 89765.82),
  (11, 3, 'VW-RNG-003-US5', 'US 5', 3.00, 22000.00, 5000.00, 112500.00, 44973.02),
  (12, 3, 'VW-RNG-003-US6', 'US 6', 3.00, 22000.00, 5000.00, 112500.00, 44973.02),
  (13, 3, 'VW-RNG-003-US7', 'US 7', 3.00, 22000.00, 5000.00, 112500.00, 44973.02),
  (14, 3, 'VW-RNG-003-US8', 'US 8', 3.00, 22000.00, 5000.00, 112500.00, 44973.02),
  (15, 3, 'VW-RNG-003-US9', 'US 9', 3.00, 22000.00, 5000.00, 112500.00, 44973.02),
  (16, 4, 'VW-RNG-004-US5', 'US 5', 3.60, 18000.00, 7000.00, 122500.00, 46567.62),
  (17, 4, 'VW-RNG-004-US6', 'US 6', 3.60, 18000.00, 7000.00, 122500.00, 46567.62),
  (18, 4, 'VW-RNG-004-US7', 'US 7', 3.60, 18000.00, 7000.00, 122500.00, 46567.62),
  (19, 4, 'VW-RNG-004-US8', 'US 8', 3.60, 18000.00, 7000.00, 122500.00, 46567.62),
  (20, 4, 'VW-RNG-004-US9', 'US 9', 3.60, 18000.00, 7000.00, 122500.00, 46567.62),
  (21, 5, 'VW-RNG-005-US5', 'US 5', 3.60, 28000.00, 7000.00, 149000.00, 56567.62),
  (22, 5, 'VW-RNG-005-US6', 'US 6', 3.60, 28000.00, 7000.00, 149000.00, 56567.62),
  (23, 5, 'VW-RNG-005-US7', 'US 7', 3.60, 28000.00, 7000.00, 149000.00, 56567.62),
  (24, 5, 'VW-RNG-005-US8', 'US 8', 3.60, 28000.00, 7000.00, 149000.00, 56567.62),
  (25, 5, 'VW-RNG-005-US9', 'US 9', 3.60, 28000.00, 7000.00, 149000.00, 56567.62),
  (26, 6, 'VW-RNG-006-US5', 'US 5', 5.50, 9000.00, 8000.00, 83000.00, 33113.78),
  (27, 6, 'VW-RNG-006-US6', 'US 6', 5.50, 9000.00, 8000.00, 83000.00, 33113.78),
  (28, 6, 'VW-RNG-006-US7', 'US 7', 5.50, 9000.00, 8000.00, 83000.00, 33113.78),
  (29, 6, 'VW-RNG-006-US8', 'US 8', 5.50, 9000.00, 8000.00, 83000.00, 33113.78),
  (30, 6, 'VW-RNG-006-US9', 'US 9', 5.50, 9000.00, 8000.00, 83000.00, 33113.78),
  (31, 7, 'VW-RNG-007-US5', 'US 5', 6.00, 0.00, 5000.00, 91000.00, 40946.04),
  (32, 7, 'VW-RNG-007-US6', 'US 6', 6.00, 0.00, 5000.00, 91000.00, 40946.04),
  (33, 7, 'VW-RNG-007-US7', 'US 7', 6.00, 0.00, 5000.00, 91000.00, 40946.04),
  (34, 7, 'VW-RNG-007-US8', 'US 8', 6.00, 0.00, 5000.00, 91000.00, 40946.04),
  (35, 7, 'VW-RNG-007-US9', 'US 9', 6.00, 0.00, 5000.00, 91000.00, 40946.04),
  (36, 7, 'VW-RNG-007-US10', 'US 10', 6.00, 0.00, 5000.00, 91000.00, 40946.04),
  (37, 8, 'VW-RNG-008-US5', 'US 5', 1.60, 0.00, 2500.00, 30000.00, 12085.61),
  (38, 8, 'VW-RNG-008-US6', 'US 6', 1.60, 0.00, 2500.00, 30000.00, 12085.61),
  (39, 8, 'VW-RNG-008-US7', 'US 7', 1.60, 0.00, 2500.00, 30000.00, 12085.61),
  (40, 8, 'VW-RNG-008-US8', 'US 8', 1.60, 0.00, 2500.00, 30000.00, 12085.61),
  (41, 8, 'VW-RNG-008-US9', 'US 9', 1.60, 0.00, 2500.00, 30000.00, 12085.61),
  (42, 9, 'VW-RNG-009-US5', 'US 5', 2.20, 2500.00, 3000.00, 46500.00, 18680.21),
  (43, 9, 'VW-RNG-009-US6', 'US 6', 2.20, 2500.00, 3000.00, 46500.00, 18680.21),
  (44, 9, 'VW-RNG-009-US7', 'US 7', 2.20, 2500.00, 3000.00, 46500.00, 18680.21),
  (45, 9, 'VW-RNG-009-US8', 'US 8', 2.20, 2500.00, 3000.00, 46500.00, 18680.21),
  (46, 9, 'VW-RNG-009-US9', 'US 9', 2.20, 2500.00, 3000.00, 46500.00, 18680.21),
  (47, 10, 'VW-RNG-010-US5', 'US 5', 2.50, 0.00, 2000.00, 6500.00, 2238.50),
  (48, 10, 'VW-RNG-010-US6', 'US 6', 2.50, 0.00, 2000.00, 6500.00, 2238.50),
  (49, 10, 'VW-RNG-010-US7', 'US 7', 2.50, 0.00, 2000.00, 6500.00, 2238.50),
  (50, 10, 'VW-RNG-010-US8', 'US 8', 2.50, 0.00, 2000.00, 6500.00, 2238.50),
  (51, 10, 'VW-RNG-010-US9', 'US 9', 2.50, 0.00, 2000.00, 6500.00, 2238.50),
  (52, 11, 'VW-RNG-011-US5', 'US 5', 3.00, 1500.00, 2500.00, 12000.00, 4286.20),
  (53, 11, 'VW-RNG-011-US6', 'US 6', 3.00, 1500.00, 2500.00, 12000.00, 4286.20),
  (54, 11, 'VW-RNG-011-US7', 'US 7', 3.00, 1500.00, 2500.00, 12000.00, 4286.20),
  (55, 11, 'VW-RNG-011-US8', 'US 8', 3.00, 1500.00, 2500.00, 12000.00, 4286.20),
  (56, 11, 'VW-RNG-011-US9', 'US 9', 3.00, 1500.00, 2500.00, 12000.00, 4286.20),
  (57, 12, 'VW-RNG-012-US5', 'US 5', 2.40, 3500.00, 4000.00, 54500.00, 21878.41),
  (58, 12, 'VW-RNG-012-US6', 'US 6', 2.40, 3500.00, 4000.00, 54500.00, 21878.41),
  (59, 12, 'VW-RNG-012-US7', 'US 7', 2.40, 3500.00, 4000.00, 54500.00, 21878.41),
  (60, 12, 'VW-RNG-012-US8', 'US 8', 2.40, 3500.00, 4000.00, 54500.00, 21878.41),
  (61, 12, 'VW-RNG-012-US9', 'US 9', 2.40, 3500.00, 4000.00, 54500.00, 21878.41),
  (62, 13, 'VW-NCK-013-16IN', '16 in', 2.80, 30000.00, 6000.00, 132000.00, 52774.82),
  (63, 13, 'VW-NCK-013-18IN', '18 in', 2.80, 30000.00, 6000.00, 132000.00, 52774.82),
  (64, 14, 'VW-NCK-014-16IN', '16 in', 4.50, 0.00, 3000.00, 71500.00, 29959.53),
  (65, 14, 'VW-NCK-014-18IN', '18 in', 4.50, 0.00, 3000.00, 71500.00, 29959.53),
  (66, 14, 'VW-NCK-014-20IN', '20 in', 4.50, 0.00, 3000.00, 71500.00, 29959.53),
  (67, 15, 'VW-NCK-015-16IN', '16 in', 2.00, 3000.00, 3000.00, 45000.00, 17982.01),
  (68, 15, 'VW-NCK-015-18IN', '18 in', 2.00, 3000.00, 3000.00, 45000.00, 17982.01),
  (69, 16, 'VW-NCK-016-16IN', '16 in', 3.50, 0.00, 4500.00, 60500.00, 25468.52),
  (70, 16, 'VW-NCK-016-18IN', '18 in', 3.50, 0.00, 4500.00, 60500.00, 25468.52),
  (71, 17, 'VW-NCK-017-16IN', '16 in', 2.60, 9000.00, 5000.00, 74000.00, 29576.62),
  (72, 17, 'VW-NCK-017-18IN', '18 in', 2.60, 9000.00, 5000.00, 74000.00, 29576.62),
  (73, 18, 'VW-NCK-018-16IN', '16 in', 6.00, 0.00, 2500.00, 9000.00, 3072.41),
  (74, 18, 'VW-NCK-018-18IN', '18 in', 6.00, 0.00, 2500.00, 9000.00, 3072.41),
  (75, 18, 'VW-NCK-018-20IN', '20 in', 6.00, 0.00, 2500.00, 9000.00, 3072.41),
  (76, 19, 'VW-NCK-019-16IN', '16 in', 2.20, 0.00, 3000.00, 40500.00, 16180.21),
  (77, 19, 'VW-NCK-019-18IN', '18 in', 2.20, 0.00, 3000.00, 40500.00, 16180.21),
  (78, 20, 'VW-NCK-020-16IN', '16 in', 3.00, 6000.00, 5000.00, 72500.00, 28973.02),
  (79, 20, 'VW-NCK-020-18IN', '18 in', 3.00, 6000.00, 5000.00, 72500.00, 28973.02),
  (80, 21, 'VW-NCK-021-16IN', '16 in', 4.00, 2000.00, 3000.00, 15500.00, 5381.60),
  (81, 21, 'VW-NCK-021-18IN', '18 in', 4.00, 2000.00, 3000.00, 15500.00, 5381.60),
  (82, 22, 'VW-NCK-022-16IN', '16 in', 9.00, 160000.00, 20000.00, 516000.00, 206368.01),
  (83, 22, 'VW-NCK-022-18IN', '18 in', 9.00, 160000.00, 20000.00, 516000.00, 206368.01),
  (84, 23, 'VW-EAR-023-ONESIZE', 'One size', 1.20, 0.00, 2000.00, 23000.00, 9189.21),
  (85, 24, 'VW-EAR-024-ONESIZE', 'One size', 1.40, 22000.00, 4000.00, 86000.00, 34387.41),
  (86, 25, 'VW-EAR-025-ONESIZE', 'One size', 2.00, 3500.00, 3500.00, 47500.00, 18982.01),
  (87, 26, 'VW-EAR-026-ONESIZE', 'One size', 2.20, 0.00, 2500.00, 39000.00, 15680.21),
  (88, 27, 'VW-EAR-027-ONESIZE', 'One size', 4.00, 0.00, 2200.00, 7500.00, 2581.60),
  (89, 28, 'VW-EAR-028-ONESIZE', 'One size', 1.50, 2000.00, 2000.00, 12000.00, 4143.10),
  (90, 29, 'VW-EAR-029-ONESIZE', 'One size', 1.40, 12000.00, 4000.00, 64000.00, 24387.41),
  (91, 30, 'VW-EAR-030-ONESIZE', 'One size', 4.50, 45000.00, 12000.00, 210000.00, 83959.53),
  (92, 31, 'VW-EAR-031-ONESIZE', 'One size', 1.30, 0.00, 2500.00, 25500.00, 10288.31),
  (93, 32, 'VW-EAR-032-ONESIZE', 'One size', 2.40, 6000.00, 4500.00, 62000.00, 24878.41),
  (94, 33, 'VW-BRC-033-6P5IN', '6.5 in', 3.00, 0.00, 2500.00, 51000.00, 20473.02),
  (95, 33, 'VW-BRC-033-7IN', '7 in', 3.00, 0.00, 2500.00, 51000.00, 20473.02),
  (96, 33, 'VW-BRC-033-7P5IN', '7.5 in', 3.00, 0.00, 2500.00, 51000.00, 20473.02),
  (97, 34, 'VW-BRC-034-6P5IN', '6.5 in', 9.00, 150000.00, 25000.00, 572500.00, 228919.05),
  (98, 34, 'VW-BRC-034-7IN', '7 in', 9.00, 150000.00, 25000.00, 572500.00, 228919.05),
  (99, 34, 'VW-BRC-034-7P5IN', '7.5 in', 9.00, 150000.00, 25000.00, 572500.00, 228919.05),
  (100, 35, 'VW-BRC-035-S', 'S', 12.00, 0.00, 6000.00, 173000.00, 77892.07),
  (101, 35, 'VW-BRC-035-M', 'M', 12.00, 0.00, 6000.00, 173000.00, 77892.07),
  (102, 35, 'VW-BRC-035-L', 'L', 12.00, 0.00, 6000.00, 173000.00, 77892.07),
  (103, 36, 'VW-BRC-036-6P5IN', '6.5 in', 3.50, 6000.00, 4000.00, 77500.00, 30968.52),
  (104, 36, 'VW-BRC-036-7IN', '7 in', 3.50, 6000.00, 4000.00, 77500.00, 30968.52),
  (105, 36, 'VW-BRC-036-7P5IN', '7.5 in', 3.50, 6000.00, 4000.00, 77500.00, 30968.52),
  (106, 37, 'VW-BRC-037-6P5IN', '6.5 in', 5.00, 0.00, 2200.00, 7500.00, 2677.01),
  (107, 37, 'VW-BRC-037-7IN', '7 in', 5.00, 0.00, 2200.00, 7500.00, 2677.01),
  (108, 37, 'VW-BRC-037-7P5IN', '7.5 in', 5.00, 0.00, 2200.00, 7500.00, 2677.01),
  (109, 38, 'VW-BRC-038-6P5IN', '6.5 in', 7.00, 0.00, 3000.00, 10500.00, 3667.81),
  (110, 38, 'VW-BRC-038-7IN', '7 in', 7.00, 0.00, 3000.00, 10500.00, 3667.81),
  (111, 38, 'VW-BRC-038-7P5IN', '7.5 in', 7.00, 0.00, 3000.00, 10500.00, 3667.81),
  (112, 39, 'VW-BRC-039-S', 'S', 6.00, 8000.00, 5000.00, 122500.00, 48946.04),
  (113, 39, 'VW-BRC-039-M', 'M', 6.00, 8000.00, 5000.00, 122500.00, 48946.04),
  (114, 39, 'VW-BRC-039-L', 'L', 6.00, 8000.00, 5000.00, 122500.00, 48946.04),
  (115, 40, 'VW-BRC-040-S', 'S', 8.00, 0.00, 4500.00, 116500.00, 52428.05),
  (116, 40, 'VW-BRC-040-M', 'M', 8.00, 0.00, 4500.00, 116500.00, 52428.05),
  (117, 40, 'VW-BRC-040-L', 'L', 8.00, 0.00, 4500.00, 116500.00, 52428.05)
on conflict (variant_id) do nothing;

-- Sets
insert into app.bundles (bundle_id, name, discount_pct) values
  (1, 'Celeste Set', 0.1000),
  (2, 'Perle Set', 0.1000),
  (3, 'Rosalie Set', 0.1000),
  (4, 'Etoile Set', 0.1000)
on conflict (bundle_id) do nothing;

insert into app.bundle_items (bundle_id, product_id) values
  (1, 4),
  (1, 17),
  (1, 29),
  (2, 9),
  (2, 15),
  (2, 25),
  (3, 12),
  (3, 19),
  (3, 31),
  (4, 3),
  (4, 13),
  (4, 24)
on conflict (bundle_id, product_id) do nothing;

-- Promotions (percent discounts are fractions: 0.10 = 10 percent)
insert into app.promotions (promotion_id, name, campaign_type, discount_type, discount_value, start_date, end_date) values
  (1, 'Holiday Collection 2024', 'seasonal', 'percent', 0.1000, '2024-11-15', '2024-12-24'),
  (2, 'Valentine''s Collection 2025', 'seasonal', 'percent', 0.0000, '2025-02-01', '2025-02-14'),
  (3, 'Mother''s Day Collection 2025', 'seasonal', 'percent', 0.0000, '2025-05-01', '2025-05-11'),
  (4, 'Holiday Collection 2025', 'seasonal', 'percent', 0.1500, '2025-11-15', '2025-12-24'),
  (5, 'Valentine''s Collection 2026', 'seasonal', 'percent', 0.1000, '2026-02-01', '2026-02-14'),
  (6, 'Mother''s Day Collection 2026', 'seasonal', 'percent', 0.1000, '2026-05-01', '2026-05-10'),
  (7, 'Midyear Sale 2026', 'category', 'percent', 0.1500, '2026-06-01', '2026-06-30')
on conflict (promotion_id) do nothing;

insert into app.promotion_targets (target_id, promotion_id, category_id, product_id) values
  (1, 1, null, 21),
  (2, 1, null, 38),
  (3, 1, null, 39),
  (4, 2, null, 12),
  (5, 2, null, 19),
  (6, 2, null, 31),
  (7, 3, null, 20),
  (8, 3, null, 32),
  (9, 3, null, 36),
  (10, 4, null, 21),
  (11, 4, null, 38),
  (12, 4, null, 39),
  (13, 4, 2, null),
  (14, 5, null, 12),
  (15, 5, null, 19),
  (16, 5, null, 31),
  (17, 5, 1, null),
  (18, 6, null, 20),
  (19, 6, null, 32),
  (20, 6, null, 36),
  (21, 7, 3, null),
  (22, 7, 4, null)
on conflict (target_id) do nothing;

-- Move each identity counter past the IDs loaded above, so rows added later
-- (by the simulator or the storefront) get fresh IDs instead of clashing.
select setval(pg_get_serial_sequence('app.categories', 'category_id'), (select max(category_id) from app.categories));
select setval(pg_get_serial_sequence('app.collections', 'collection_id'), (select max(collection_id) from app.collections));
select setval(pg_get_serial_sequence('app.products', 'product_id'), (select max(product_id) from app.products));
select setval(pg_get_serial_sequence('app.product_variants', 'variant_id'), (select max(variant_id) from app.product_variants));
select setval(pg_get_serial_sequence('app.bundles', 'bundle_id'), (select max(bundle_id) from app.bundles));
select setval(pg_get_serial_sequence('app.promotions', 'promotion_id'), (select max(promotion_id) from app.promotions));
select setval(pg_get_serial_sequence('app.promotion_targets', 'target_id'), (select max(target_id) from app.promotion_targets));
