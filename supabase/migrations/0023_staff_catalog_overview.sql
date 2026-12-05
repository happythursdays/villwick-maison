-- 0023_staff_catalog_overview.sql
-- Maison Vill-Wick (villwick-maison), milestone M6 (admin overview).
--
-- Gives the admin overview a catalog summary for Super Admins and Admins:
--   - counts of active and archived products, sizes on sale, and the average
--     margin of the sizes on sale at today's list price and unit cost;
--   - active products by category;
--   - products that need attention: a size priced below its unit cost, a size
--     with a margin under 50% (the catalog normally sits at 55% to 65%), or an
--     active product with no size on sale.
--
-- Reads the catalog tables only; no customer or order data.
-- Requires 0001 to 0022. Run once in the Supabase SQL editor.

create or replace function app.staff_catalog_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_thin numeric := 50;
begin
  perform app.check_catalog_staff();

  return (
    with sizes as (
      select v.product_id, v.list_price, v.current_unit_cost, v.is_active,
             case when v.list_price > 0
                  then (v.list_price - v.current_unit_cost) / v.list_price * 100 end as margin_pct
        from app.product_variants v
    ),
    products as (
      select p.product_id, p.name, c.name as category, p.is_active,
             count(s.*) filter (where s.is_active) as sizes_on_sale,
             min(s.margin_pct) filter (where s.is_active) as lowest_margin,
             bool_or(s.list_price < s.current_unit_cost) filter (where s.is_active) as below_cost
        from app.products p
        join app.categories c on c.category_id = p.category_id
        left join sizes s on s.product_id = p.product_id
       group by p.product_id, p.name, c.name, p.is_active
    )
    select jsonb_build_object(
      'active', (select count(*) from products where is_active),
      'archived', (select count(*) from products where not is_active),
      'sizes_on_sale', (select coalesce(sum(sizes_on_sale), 0) from products where is_active),
      'avg_margin_pct', (select round(avg(s.margin_pct), 1)
                           from sizes s join products p on p.product_id = s.product_id
                          where s.is_active and p.is_active),
      'thin_margin_pct', v_thin,
      'by_category', (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'active', n) order by n desc, category), '[]'::jsonb)
                        from (select category, count(*) as n from products where is_active group by category) t),
      'attention', (select coalesce(jsonb_agg(jsonb_build_object(
                              'product_id', product_id, 'name', name, 'category', category,
                              'issue', issue, 'lowest_margin', round(lowest_margin, 1))
                            order by rank, lowest_margin nulls first, name), '[]'::jsonb)
                      from (
                        select p.*,
                               case when p.sizes_on_sale = 0 then 'no_sizes'
                                    when p.below_cost then 'below_cost'
                                    else 'thin_margin' end as issue,
                               case when p.below_cost then 1 when p.sizes_on_sale = 0 then 2 else 3 end as rank
                          from products p
                         where p.is_active
                           and (p.sizes_on_sale = 0 or p.below_cost or p.lowest_margin < v_thin)
                      ) a)
    )
  );
end;
$$;

revoke execute on function app.staff_catalog_overview() from public, anon;
grant execute on function app.staff_catalog_overview() to authenticated;
