-- Odstávky s časem (Michal 5. 12. 2026): „nastavovat za jak dlouho se má vypnout a na jak dlouho se má vypnout“
-- a „u vypnutých boxů jde zpět upravit důvod“. Web a appka Myčka Klub pak ukážou „mimo provoz do 18:00“.
--  - začátek smí být až 7 dní dopředu (naplánované vypnutí, na webu nejdřív v „Plánujeme“),
--  - konec jde zadat hned při vypnutí nebo později (na jak dlouho, nejvýš 30 dní): po něm je zařízení samo zase
--    v provozu, nic se nemusí zapínat; konec teď (Zase v provozu) funguje jako dřív,
--  - důvod a konec smí upravit každý ze směny, začátek jen u naplánované odstávky, která ještě nezačala;
--    zrušení naplánované = Zase v provozu před začátkem (začátek = konec, nikde se neukáže),
--  - jedno zařízení nesmí být ve stejnou dobu mimo provoz dvakrát (i naplánovaně).
-- Web (server 1.37+) bere začátek a konec ze zprávy odstávky (trigger web_odstavky beze změny).
-- Jde pustit znovu.

create or replace function public.odstavka_zmena() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if public.z_appky() then
      new.zalozil := auth.uid();
      new.zalozeno := now();
      new.ukoncil := null;
      new.ukonceno := null;
      -- začátek: hned, nebo naplánovaný nejvýš 7 dní dopředu („za jak dlouho se má vypnout“, 028)
      if new.zacatek is null or new.zacatek < now() - interval '12 hours' then
        new.zacatek := now();
      elsif new.zacatek > now() + interval '7 days' then
        raise exception 'Odstávku jde naplánovat nejvýš 7 dní dopředu.';
      end if;
      -- konec rovnou při vypnutí = na jak dlouho (pak je samo zase v provozu), nejvýš 30 dní
      if new.konec is not null and (new.konec <= new.zacatek or new.konec > new.zacatek + interval '30 days') then
        raise exception 'Konec odstávky musí být po začátku, nejvýš 30 dní.';
      end if;
    end if;
  elsif public.z_appky() then
    -- směna smí upravit důvod a konec (na jak dlouho), začátek jen u naplánované, která ještě nezačala (028)
    if not public.je_spravce() then
      if (new.zarizeni, new.ukol_id) is distinct from (old.zarizeni, old.ukol_id) then
        raise exception 'Zařízení odstávky nejde změnit. Ukonči ji a vypni to správné.';
      end if;
      if new.zacatek is distinct from old.zacatek then
        if old.zacatek <= now() then raise exception 'Začátek už běžící odstávky nejde změnit.'; end if;
        if new.zacatek < now() then new.zacatek := now(); end if; -- naplánovaná „hned“
      end if;
    end if;
    if new.zacatek is distinct from old.zacatek and new.zacatek > now() + interval '7 days' then
      raise exception 'Odstávku jde naplánovat nejvýš 7 dní dopředu.';
    end if;
    new.zalozil := old.zalozil;
    new.zalozeno := old.zalozeno;
    if new.konec is null then
      new.ukoncil := null;
      new.ukonceno := null;
    elsif new.konec is not distinct from old.konec then
      new.ukoncil := old.ukoncil;
      new.ukonceno := old.ukonceno;
      if new.konec < new.zacatek then raise exception 'Konec odstávky musí být po začátku, nejvýš 30 dní.'; end if;
    elsif new.konec <= now() + interval '5 minutes' then
      -- Zase v provozu teď; naplánovaná, která ještě nezačala, se tím zruší (začátek = konec)
      if new.konec > now() then new.konec := now(); end if;
      if new.konec < new.zacatek then new.zacatek := new.konec; end if;
      new.ukoncil := auth.uid();
      new.ukonceno := now();
    else
      -- nový předpokládaný konec (na jak dlouho), nejvýš 30 dní
      if new.konec <= new.zacatek or new.konec > greatest(new.zacatek, now()) + interval '30 days' then
        raise exception 'Konec odstávky musí být po začátku, nejvýš 30 dní.';
      end if;
      new.ukoncil := null;
      new.ukonceno := null;
    end if;
  end if;
  -- jedno zařízení nesmí být ve stejnou dobu mimo provoz dvakrát (i naplánovaně, 028)
  if public.z_appky() and (new.konec is null or new.konec > new.zacatek) and exists (
    select 1 from public.odstavka x
    where x.zarizeni = new.zarizeni and x.id <> new.id and (x.konec is null or x.konec > x.zacatek)
      and x.zacatek < coalesce(new.konec, 'infinity'::timestamptz) and coalesce(x.konec, 'infinity'::timestamptz) > new.zacatek
  ) then
    raise exception 'Tohle zařízení je v tu dobu už mimo provoz.';
  end if;
  return new;
end $$;

-- Po vložení klíče webu se pošlou i naplánované a ty s koncem dopředu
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
