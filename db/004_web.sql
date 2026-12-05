-- Propojení s webem myckakralupy.cz.
-- Vypnutí a zapnutí boxu nebo vysavače (odstavka) a změny úkolů (ukol) se hned posílají
-- na web ve stejném tvaru jako Supabase Database Webhooks: {type, table, schema, record, old_record}.
-- Klíč (hlavička Authorization ze správy webu → Systém → Zkopírovat hlavičku) vkládá správce v appce:
-- Správa → Nastavení → Propojení s webem. Ukládá se do Supabase Vault, v kódu ani v repozitáři není.
-- Dokud klíč není vložený, nic se neposílá. Chyba webu nikdy nezablokuje zápis v appce.

create or replace function public.web_poslat(p_typ text, p_tabulka text, p_novy jsonb, p_stary jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_hlavicka text;
begin
  select ds.decrypted_secret into v_hlavicka from vault.decrypted_secrets ds where ds.name = 'web_servis_hlavicka';
  if coalesce(v_hlavicka, '') = '' then return null; end if;
  return net.http_post(
    url := 'https://api.myckakralupy.cz/api/servis/udalost',
    body := jsonb_build_object('type', p_typ, 'table', p_tabulka, 'schema', 'public', 'record', p_novy, 'old_record', p_stary),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', v_hlavicka),
    timeout_milliseconds := 5000);
end $$;
revoke all on function public.web_poslat(text, text, jsonb, jsonb) from public, anon, authenticated;

create or replace function public.web_udalost() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.web_poslat(tg_op, tg_table_name,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end,
    case when tg_op = 'INSERT' then null else to_jsonb(old) end);
  return null;
exception when others then
  raise warning 'web_udalost: %', sqlerrm;
  return null;
end $$;
revoke all on function public.web_udalost() from public, anon, authenticated;

-- Původní webhooky z dashboardu (se zástupným klíčem) nahrazují tyhle dva triggery.
drop trigger if exists "web-stav-zavady" on public.ukol;
drop trigger if exists "web-odstavky" on public.odstavka;
drop trigger if exists web_stav_zavady on public.ukol;
drop trigger if exists web_odstavky on public.odstavka;
create trigger web_stav_zavady after update on public.ukol
  for each row execute function public.web_udalost();
create trigger web_odstavky after insert or update or delete on public.odstavka
  for each row execute function public.web_udalost();

-- Správce vloží hlavičku z webu. Přijme „Authorization: Bearer …“, „Bearer …“ i samotný klíč.
-- Hned potom pošle webu všechna platná a naplánovaná vypnutí, aby web věděl, co je a bude mimo provoz.
create or replace function public.nastav_propojeni_webu(hlavicka text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v text := btrim(coalesce(hlavicka, ''));
  v_id uuid;
  v_poslano int := 0;
  o record;
begin
  if not public.je_spravce() then raise exception 'Propojení s webem nastavuje jen správce.'; end if;
  v := btrim(v, E' \t\r\n"''');
  v := regexp_replace(v, '^authorization\s*:\s*', '', 'i');
  v := regexp_replace(v, '^bearer\s+', '', 'i');
  if length(v) < 16 or v ~ '\s' then
    raise exception 'Tohle nevypadá jako klíč z webu. Ve správě webu (Systém) klikni na „Zkopírovat hlavičku“ a vlož to sem znovu.';
  end if;
  v := 'Bearer ' || v;
  select s.id into v_id from vault.secrets s where s.name = 'web_servis_hlavicka';
  if v_id is null then
    perform vault.create_secret(v, 'web_servis_hlavicka', 'Hlavička Authorization pro web myckakralupy.cz (servisní události)');
  else
    perform vault.update_secret(v_id, v);
  end if;
  for o in select * from public.odstavka where konec is null or konec > now() order by zacatek loop
    perform public.web_poslat('INSERT', 'odstavka', to_jsonb(o), null);
    v_poslano := v_poslano + 1;
  end loop;
  return jsonb_build_object('poslano', v_poslano);
end $$;
revoke all on function public.nastav_propojeni_webu(text) from public, anon;
grant execute on function public.nastav_propojeni_webu(text) to authenticated;

-- Stav pro správce: je klíč vložený a co web odpověděl na poslední zprávy (pg_net je drží asi 6 hodin).
create or replace function public.stav_propojeni_webu() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Stav propojení s webem vidí jen správce.'; end if;
  return jsonb_build_object(
    'nastaveno', exists (select 1 from vault.secrets s where s.name = 'web_servis_hlavicka'),
    'zmeneno', (select s.updated_at from vault.secrets s where s.name = 'web_servis_hlavicka'),
    'odpovedi', coalesce((
      select jsonb_agg(jsonb_build_object('cas', r.created, 'kod', r.status_code, 'chyba', r.error_msg,
        'text', left(r.content, 200)) order by r.created desc)
      from (select * from net._http_response x order by x.created desc limit 5) r), '[]'::jsonb));
end $$;
revoke all on function public.stav_propojeni_webu() from public, anon;
grant execute on function public.stav_propojeni_webu() to authenticated;
