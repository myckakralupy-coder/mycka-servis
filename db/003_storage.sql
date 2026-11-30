-- Úložiště fotek (Supabase Storage): závady, servis, motohodiny a fotky panelu.
-- Fotky jsou soukromé, appka je zobrazuje přes podepsané odkazy na hodinu.
-- Složka „spravce/…“ (fotky panelu s tržbami) je jen pro správce.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotky', 'fotky', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do nothing;

drop policy if exists fotky_cte on storage.objects;
drop policy if exists fotky_vklada on storage.objects;
drop policy if exists fotky_maze on storage.objects;

-- Nahlížející vidí fotky jako zaměstnanec (závady, servis, návody); fotky panelu jen s oblastí „trzby“.
create policy fotky_cte on storage.objects for select to authenticated using (
  bucket_id = 'fotky' and public.je_ctenar()
  and (coalesce((storage.foldername(name))[1], '') <> 'spravce' or public.je_spravce() or public.nahled_smi('trzby')));

-- Brigádník nahraje jen fotky k závadě (složka zavady).
create policy fotky_vklada on storage.objects for insert to authenticated with check (
  bucket_id = 'fotky' and ((public.je_clen()
  and (coalesce((storage.foldername(name))[1], '') <> 'spravce' or public.je_spravce()))
  or (public.je_brigada() and coalesce((storage.foldername(name))[1], '') = 'zavady')));

create policy fotky_maze on storage.objects for delete to authenticated using (
  bucket_id = 'fotky' and public.je_spravce());
