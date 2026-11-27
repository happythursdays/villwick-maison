-- 0008_seed_metal_prices.sql
-- Maison Vill-Wick (villwick-maison), milestone M1.
--
-- Loads 72 rows into app.metal_prices: gold, silver and platinum for each month
-- from Nov 2024 to Oct 2026, with a USD to PHP rate per month.
--
-- ALL VALUES ARE SIMULATED. No external price source is used (see the metal
-- price decision in docs/blueprint.md). The series were generated once with a
-- fixed seed (20241101) and are stored here as plain values, so every run of
-- this file gives the same data. Shape: a strong rise in year 1 (Nov 2024 to
-- Oct 2025), then high and sideways in year 2, with random monthly noise.
-- Rows are labelled source_note = 'simulated'.
--
-- price_php_per_gram = price_usd_per_oz x usd_php_rate / 31.1035 (grams per
-- troy ounce), for the pure metal. Purity and loss are applied later, in the
-- cost calculation.
--
-- Requires 0001. Safe to run more than once: existing rows are left alone.

insert into app.metal_prices (price_date, metal, price_usd_per_oz, usd_php_rate, price_php_per_gram, source_note) values
  ('2024-11-01', 'gold', 2650.00, 58.8848, 5016.9505, 'simulated'),
  ('2024-11-01', 'silver', 31.00, 58.8848, 58.6889, 'simulated'),
  ('2024-11-01', 'platinum', 960.00, 58.8848, 1817.4613, 'simulated'),
  ('2024-12-01', 'gold', 2672.31, 58.5492, 5030.3539, 'simulated'),
  ('2024-12-01', 'silver', 32.10, 58.5492, 60.4250, 'simulated'),
  ('2024-12-01', 'platinum', 953.29, 58.5492, 1794.4722, 'simulated'),
  ('2025-01-01', 'gold', 2863.98, 58.9029, 5423.7217, 'simulated'),
  ('2025-01-01', 'silver', 34.73, 58.9029, 65.7707, 'simulated'),
  ('2025-01-01', 'platinum', 980.47, 58.9029, 1856.7855, 'simulated'),
  ('2025-02-01', 'gold', 2987.25, 58.9429, 5661.0085, 'simulated'),
  ('2025-02-01', 'silver', 36.91, 58.9429, 69.9465, 'simulated'),
  ('2025-02-01', 'platinum', 970.19, 58.9429, 1838.5652, 'simulated'),
  ('2025-03-01', 'gold', 3063.13, 59.0991, 5820.1883, 'simulated'),
  ('2025-03-01', 'silver', 37.04, 59.0991, 70.3789, 'simulated'),
  ('2025-03-01', 'platinum', 955.16, 59.0991, 1814.8792, 'simulated'),
  ('2025-04-01', 'gold', 3156.43, 59.4097, 6028.9858, 'simulated'),
  ('2025-04-01', 'silver', 36.63, 59.4097, 69.9657, 'simulated'),
  ('2025-04-01', 'platinum', 991.54, 59.4097, 1893.9056, 'simulated'),
  ('2025-05-01', 'gold', 3243.50, 59.7043, 6226.0163, 'simulated'),
  ('2025-05-01', 'silver', 37.05, 59.7043, 71.1188, 'simulated'),
  ('2025-05-01', 'platinum', 1099.93, 59.7043, 2111.3557, 'simulated'),
  ('2025-06-01', 'gold', 3245.64, 60.3285, 6295.2591, 'simulated'),
  ('2025-06-01', 'silver', 36.23, 60.3285, 70.2719, 'simulated'),
  ('2025-06-01', 'platinum', 1156.15, 60.3285, 2242.4742, 'simulated'),
  ('2025-07-01', 'gold', 3383.76, 60.7593, 6610.0242, 'simulated'),
  ('2025-07-01', 'silver', 38.22, 60.7593, 74.6611, 'simulated'),
  ('2025-07-01', 'platinum', 1213.32, 60.7593, 2370.1665, 'simulated'),
  ('2025-08-01', 'gold', 3464.27, 59.9259, 6674.4739, 'simulated'),
  ('2025-08-01', 'silver', 43.21, 59.9259, 83.2510, 'simulated'),
  ('2025-08-01', 'platinum', 1243.61, 59.9259, 2396.0149, 'simulated'),
  ('2025-09-01', 'gold', 3556.58, 60.3224, 6897.6624, 'simulated'),
  ('2025-09-01', 'silver', 42.46, 60.3224, 82.3473, 'simulated'),
  ('2025-09-01', 'platinum', 1367.13, 60.3224, 2651.4239, 'simulated'),
  ('2025-10-01', 'gold', 3620.96, 60.0472, 6990.4837, 'simulated'),
  ('2025-10-01', 'silver', 41.92, 60.0472, 80.9291, 'simulated'),
  ('2025-10-01', 'platinum', 1402.82, 60.0472, 2708.2294, 'simulated'),
  ('2025-11-01', 'gold', 3556.86, 60.5010, 6918.6293, 'simulated'),
  ('2025-11-01', 'silver', 44.85, 60.5010, 87.2400, 'simulated'),
  ('2025-11-01', 'platinum', 1458.83, 60.5010, 2837.6444, 'simulated'),
  ('2025-12-01', 'gold', 3462.80, 60.3824, 6722.4645, 'simulated'),
  ('2025-12-01', 'silver', 46.43, 60.3824, 90.1363, 'simulated'),
  ('2025-12-01', 'platinum', 1409.14, 60.3824, 2735.6167, 'simulated'),
  ('2026-01-01', 'gold', 3656.51, 60.6546, 7130.5207, 'simulated'),
  ('2026-01-01', 'silver', 44.76, 60.6546, 87.2860, 'simulated'),
  ('2026-01-01', 'platinum', 1356.37, 60.6546, 2645.0425, 'simulated'),
  ('2026-02-01', 'gold', 3761.51, 61.3491, 7419.2696, 'simulated'),
  ('2026-02-01', 'silver', 43.78, 61.3491, 86.3525, 'simulated'),
  ('2026-02-01', 'platinum', 1380.70, 61.3491, 2723.3174, 'simulated'),
  ('2026-03-01', 'gold', 3632.38, 61.5480, 7187.7996, 'simulated'),
  ('2026-03-01', 'silver', 44.43, 61.5480, 87.9186, 'simulated'),
  ('2026-03-01', 'platinum', 1353.68, 61.5480, 2678.6791, 'simulated'),
  ('2026-04-01', 'gold', 3738.40, 61.0984, 7343.5549, 'simulated'),
  ('2026-04-01', 'silver', 43.19, 61.0984, 84.8406, 'simulated'),
  ('2026-04-01', 'platinum', 1326.47, 61.0984, 2605.6616, 'simulated'),
  ('2026-05-01', 'gold', 3798.16, 61.3950, 7497.1638, 'simulated'),
  ('2026-05-01', 'silver', 45.51, 61.3950, 89.8319, 'simulated'),
  ('2026-05-01', 'platinum', 1316.96, 61.3950, 2599.5389, 'simulated'),
  ('2026-06-01', 'gold', 3925.08, 61.8922, 7810.4341, 'simulated'),
  ('2026-06-01', 'silver', 46.28, 61.8922, 92.0916, 'simulated'),
  ('2026-06-01', 'platinum', 1339.19, 61.8922, 2664.8260, 'simulated'),
  ('2026-07-01', 'gold', 4058.89, 62.3618, 8137.9808, 'simulated'),
  ('2026-07-01', 'silver', 45.61, 62.3618, 91.4470, 'simulated'),
  ('2026-07-01', 'platinum', 1478.91, 62.3618, 2965.1804, 'simulated'),
  ('2026-08-01', 'gold', 4051.53, 62.3174, 8117.4407, 'simulated'),
  ('2026-08-01', 'silver', 47.61, 62.3174, 95.3890, 'simulated'),
  ('2026-08-01', 'platinum', 1494.84, 62.3174, 2994.9858, 'simulated'),
  ('2026-09-01', 'gold', 4079.98, 62.6244, 8214.7122, 'simulated'),
  ('2026-09-01', 'silver', 48.71, 62.6244, 98.0737, 'simulated'),
  ('2026-09-01', 'platinum', 1480.95, 62.6244, 2981.7739, 'simulated'),
  ('2026-10-01', 'gold', 3950.00, 62.3496, 7918.1095, 'simulated'),
  ('2026-10-01', 'silver', 51.00, 62.3496, 102.2338, 'simulated'),
  ('2026-10-01', 'platinum', 1525.00, 62.3496, 3056.9917, 'simulated')
on conflict (price_date, metal) do nothing;
