-- Which exact product a garment is, when the photo shows it: "Nike", "Air Jordan 1 High", "Pine Green".
-- Null means "not recognised", which is normal for plain clothes.

alter table public.wardrobe_items
  add column brand     text check (char_length(brand) between 1 and 40),
  add column product   text check (char_length(product) between 1 and 60),
  add column colourway text check (char_length(colourway) between 1 and 60);

grant update (brand, product, colourway) on public.wardrobe_items to authenticated;

alter table public.wardrobe_items drop constraint wardrobe_items_user_confirmed_fields_check;
alter table public.wardrobe_items add constraint wardrobe_items_user_confirmed_fields_check
  check (user_confirmed_fields <@ array[
    'name', 'brand', 'product', 'colourway', 'category', 'subcategory', 'main_colour', 'secondary_colours', 'pattern',
    'material', 'fit', 'style_tags', 'seasons', 'warmth', 'formality']);
