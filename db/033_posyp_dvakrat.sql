-- Posyp dvakrát denně (Michal 6. 12. 2026, 0:55): „Když bude naměřená teplota pod minus dva a níž a prognóza trend
-- klesající s přihlédnutím na budoucí mráz (aby se za 2 hodiny nemělo zase razantně oteplovat), musí se sypat, když se
-- přijde do práce a před odchodem z práce. Upozorňovat toho, kdo je na směně.“ A na kartě tlačítko „Později“.
--
-- Počasí posuzuje appka (pocasi.json: naměřeno na stanici ČHMÚ Kralupy a předpověď ALADIN, logika.js pravidloPosypu):
-- naměřeno −2 °C a méně a v příštích 2 hodinách se podle předpovědi neoteplí nad nulu. Když to platí, appka založí
-- na dnešek výzvu (tabulka posyp_vyzva, funkce posyp_vyzvat):
--   prichod – po prvním příchodu dne (kdo je v práci, tomu appka posyp připomene),
--   odchod  – když odchází poslední, kdo je v práci (appka se zeptá při ťuknutí ODCHOD).
-- Výzvu vyřídí ťuknutí „Posypáno“ nebo „Není třeba sypat“ (zápis v tabulce posyp, kdokoli z týmu; posyp před chvílí –
-- do 2 hodin – výzvu vyřídí hned). „Později“ ji odloží (výchozí 30 minut).
-- Kdo je v práci a výzva visí, dostane oznámení do telefonu přes server webu (posyp_pripominky, pg_cron po 5 minutách):
-- 10 minut po vzniku (do té doby stačí hláška v appce), pak každých 30 minut, nejvýš 6×; po odložení hned, jak odklad
-- vyprší. V nočním klidu (Nastavení, výchozí 20–7 h) nic. Kdo je v práci: běží mu docházka (píchl PŘÍCHOD a ještě
-- neodešel), nebo má teď směnu podle rozpisu. Skript jde pustit znovu.

-- ---------------------------------------------------------------------
-- 1) Výzvy k posypu: jedna na den a chvíli (po příchodu / před odchodem)
-- ---------------------------------------------------------------------
create table if not exists public.posyp_vyzva (
  den date not null,
  slot text not null check (slot in ('prichod', 'odchod')),
  stav text not null default 'ceka' check (stav in ('ceka', 'posypano', 'nesypat', 'propadlo')),
  vznik timestamptz not null default now(),
  zalozil uuid references public.osoba (id) on delete set null,
  teplota numeric check (teplota is null or teplota between -60 and 60),   -- počasí, když výzva vznikla
  duvod text check (duvod is null or char_length(duvod) <= 200),
  odlozeno_do timestamptz,                                                  -- „Později“
  odlozil uuid references public.osoba (id) on delete set null,
  upozorneno timestamptz,                                                   -- poslední oznámení do telefonu
  upozorneni int not null default 0,
  vyrizeno timestamptz,
  vyridil uuid references public.osoba (id) on delete set null,
  posyp_id uuid,          -- zápis v tabulce posyp (bez cizího klíče: zrušení omylem výzvu zase otevře, viz trigger)
  primary key (den, slot)
);
alter table public.posyp_vyzva enable row level security;
drop policy if exists posyp_vyzva_cte on public.posyp_vyzva;
create policy posyp_vyzva_cte on public.posyp_vyzva for select to authenticated using (public.je_pracuje() or public.nahled_smi('rutina'));
revoke insert, update, delete, truncate on public.posyp_vyzva from anon, authenticated;

-- Kdo je teď v práci: běží mu docházka (bez odchodu, nejvýš 16 hodin), nebo má podle rozpisu směnu.
create or replace function public.posyp_v_praci(p_ted timestamptz default now()) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct x.id), '{}') from (
    select d.osoba_id as id from public.dochazka d join public.osoba o on o.id = d.osoba_id
     where o.aktivni and d.odchod is null and d.prichod <= p_ted + interval '5 minutes' and d.prichod > p_ted - interval '16 hours'
    union
    select s.osoba_id from public.smena s join public.osoba o on o.id = s.osoba_id
     where o.aktivni and s.den = (p_ted at time zone 'Europe/Prague')::date
       and s.zacatek <= (p_ted at time zone 'Europe/Prague')::time and s.konec > (p_ted at time zone 'Europe/Prague')::time
  ) x
$$;
revoke all on function public.posyp_v_praci(timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2) Appka: stav dne, založit výzvu, odložit
-- ---------------------------------------------------------------------
create or replace function public.posyp_dnes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_den date := public.dnes();
  v_lide uuid[] := public.posyp_v_praci(now());
  v_ja uuid := auth.uid();
begin
  if not (public.je_pracuje() or public.nahled_smi('rutina')) then raise exception 'Posyp vidí jen tým.'; end if;
  return jsonb_build_object(
    'den', v_den,
    'sloty', (select coalesce(jsonb_object_agg(v.slot, jsonb_build_object('stav', v.stav, 'vznik', v.vznik, 'zalozil', v.zalozil,
        'teplota', v.teplota, 'duvod', v.duvod, 'odlozeno_do', v.odlozeno_do, 'odlozil', v.odlozil, 'upozorneni', v.upozorneni,
        'vyrizeno', v.vyrizeno, 'vyridil', v.vyridil)), '{}'::jsonb)
      from public.posyp_vyzva v where v.den = v_den),
    'v_praci', to_jsonb(v_lide),
    'prvni_prichod', (select min(d.prichod) from public.dochazka d where d.den = v_den),
    'ja_v_praci', coalesce(v_ja = any (v_lide), false),
    'posledni', coalesce(v_ja = any (v_lide), false) and cardinality(v_lide) = 1);
end $$;

create or replace function public.posyp_vyzvat(p_slot text, p_teplota numeric default null, p_duvod text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_den date := public.dnes();
  v public.posyp_vyzva;
  p public.posyp;
begin
  if not public.je_clen() then raise exception 'Posyp zapisuje jen tým.'; end if;
  if p_slot is null or p_slot not in ('prichod', 'odchod') then raise exception 'Neznámá výzva k posypu.'; end if;
  insert into public.posyp_vyzva (den, slot, zalozil, teplota, duvod)
  values (v_den, p_slot, auth.uid(), case when p_teplota between -60 and 60 then round(p_teplota, 1) end,
          nullif(left(btrim(coalesce(p_duvod, '')), 200), ''))
  on conflict (den, slot) do nothing;
  select * into v from public.posyp_vyzva x where x.den = v_den and x.slot = p_slot;
  -- posypáno (nebo „není třeba“) před chvílí: výzva je hned vyřízená, znovu se nesype
  if v.stav = 'ceka' then
    select * into p from public.posyp x where x.druh in ('posyp', 'nesypat') and x.kdy > now() - interval '2 hours' and x.kdy <= now() + interval '5 minutes'
     order by x.kdy desc limit 1;
    if p.id is not null then
      update public.posyp_vyzva x set stav = case when p.druh = 'nesypat' then 'nesypat' else 'posypano' end,
             vyrizeno = p.kdy, vyridil = p.zapsal, posyp_id = p.id
       where x.den = v_den and x.slot = p_slot
      returning * into v;
    end if;
  end if;
  return to_jsonb(v);
end $$;

create or replace function public.posyp_odlozit(p_slot text, p_minut int default 30) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v public.posyp_vyzva;
begin
  if not public.je_clen() then raise exception 'Posyp odkládá jen tým.'; end if;
  update public.posyp_vyzva x
     set odlozeno_do = now() + make_interval(mins => greatest(5, least(240, coalesce(p_minut, 30)))), odlozil = auth.uid()
   where x.den = public.dnes() and x.slot = p_slot and x.stav = 'ceka'
  returning * into v;
  if v.den is null then raise exception 'Tahle výzva k posypu už neplatí – někdo už posypal.'; end if;
  return to_jsonb(v);
end $$;

-- ---------------------------------------------------------------------
-- 3) Ťuknutí „Posypáno“ / „Není třeba sypat“ vyřídí dnešní výzvy; zrušení omylem je zase otevře
-- ---------------------------------------------------------------------
create or replace function public.posyp_vyrid_vyzvy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.druh in ('posyp', 'nesypat') then
      update public.posyp_vyzva v
         set stav = case when new.druh = 'nesypat' then 'nesypat' else 'posypano' end,
             vyrizeno = new.kdy, vyridil = new.zapsal, posyp_id = new.id
       where v.den = (new.kdy at time zone 'Europe/Prague')::date and v.stav = 'ceka';
    end if;
    return new;
  end if;
  update public.posyp_vyzva v set stav = 'ceka', vyrizeno = null, vyridil = null, posyp_id = null
   where v.posyp_id = old.id and v.stav in ('posypano', 'nesypat');
  return old;
end $$;
drop trigger if exists posyp_vyrid_vyzvy on public.posyp;
create trigger posyp_vyrid_vyzvy after insert or delete on public.posyp for each row execute function public.posyp_vyrid_vyzvy();
revoke all on function public.posyp_vyrid_vyzvy() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4) Připomínky do telefonu tomu, kdo je v práci (pg_cron po 5 minutách)
-- ---------------------------------------------------------------------
create or replace function public.posyp_pripominky(p_ted timestamptz default now()) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_den date := (p_ted at time zone 'Europe/Prague')::date;
  v_hm text := to_char(p_ted at time zone 'Europe/Prague', 'HH24:MI');
  v_klid jsonb;
  v_od text;
  v_do text;
  v_lide uuid[];
  v record;
  v_n int := 0;
  v_text text;
begin
  -- včerejší a starší nevyřízené výzvy propadnou, po dvou měsících se smažou
  update public.posyp_vyzva x set stav = 'propadlo' where x.den < v_den and x.stav = 'ceka';
  delete from public.posyp_vyzva x where x.den < v_den - 60;
  -- noční klid (Nastavení, výchozí 20:00–7:00): do telefonu nic
  select n.hodnota into v_klid from public.nastaveni n where n.klic = 'nocni_klid';
  v_od := coalesce(v_klid ->> 'od', '20:00');
  v_do := coalesce(v_klid ->> 'do', '07:00');
  if v_od ~ '^\d{2}:\d{2}$' and v_do ~ '^\d{2}:\d{2}$' and v_od <> v_do
     and ((v_od < v_do and v_hm >= v_od and v_hm < v_do) or (v_od > v_do and (v_hm >= v_od or v_hm < v_do))) then
    return 0;
  end if;
  v_lide := public.posyp_v_praci(p_ted);
  if cardinality(v_lide) = 0 then return 0; end if;
  for v in select * from public.posyp_vyzva x
            where x.den = v_den and x.stav = 'ceka' and x.upozorneni < 6
              and case when x.odlozeno_do is not null and x.odlozeno_do > p_ted then false
                       when x.odlozeno_do is not null and (x.upozorneno is null or x.upozorneno < x.odlozeno_do) then true
                       else x.vznik <= p_ted - interval '10 minutes' and (x.upozorneno is null or x.upozorneno <= p_ted - interval '30 minutes') end
            order by x.slot desc loop
    v_text := case when v.teplota is not null
                   then 'Mrzne (' || replace(replace(to_char(v.teplota, 'FM990.0'), '.', ','), '-', '−') || ' °C) a nemá se oteplit. ' else '' end
      || 'Posyp a v appce ťukni Posypáno, nebo Není třeba sypat.';
    perform public.web_poslat('INSERT', 'posyp_vyzva', jsonb_build_object(
      'id', gen_random_uuid(), 'den', v.den, 'slot', v.slot,
      'nazev', case when v.slot = 'prichod' then 'Posyp po příchodu' else 'Posyp před odchodem' end
               || case when v.odlozeno_do is not null and v.odlozeno_do <= p_ted then ' (odložený)' else '' end,
      'text', v_text, 'osoby', to_jsonb(v_lide)), null);
    update public.posyp_vyzva x set upozorneno = p_ted, upozorneni = x.upozorneni + 1 where x.den = v.den and x.slot = v.slot;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

revoke all on function public.posyp_dnes(), public.posyp_vyzvat(text, numeric, text), public.posyp_odlozit(text, int),
  public.posyp_pripominky(timestamptz) from public, anon, authenticated;
grant execute on function public.posyp_dnes(), public.posyp_vyzvat(text, numeric, text), public.posyp_odlozit(text, int) to authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    perform cron.schedule('posyp-pripominky', '2-59/5 * * * *', 'select public.posyp_pripominky()');
  end if;
end $$;
