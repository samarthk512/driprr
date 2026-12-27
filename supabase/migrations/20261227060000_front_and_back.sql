-- Pictures that only the 3D model uses: the garment's front and back, cut out, often from a shop's website.
-- Files: {user_id}/{item_id}/front-{random}.webp and back-{random}.webp. A new picture gets a new name, so nothing shows an old one.
alter table public.wardrobe_items
  add column front_path text,
  add column back_path text,
  add constraint wardrobe_items_front_path_check
    check (starts_with(front_path, user_id::text || '/' || id::text || '/')),
  add constraint wardrobe_items_back_path_check
    check (starts_with(back_path, user_id::text || '/' || id::text || '/'));

grant update (front_path, back_path) on public.wardrobe_items to authenticated;
