-- 💬 Chat s AI pro všechny (Michal 7. 12. 2026: „Implementuj tu AI pro všechny. Mohlo by jim to radit, co mají dělat.“)
--
-- • Chat (db/037, funkce ai-chat) smí každý, kdo chodí do práce: správce, zaměstnanec i brigádník (nahlížející ne).
-- • Každý jen se svými právy – stejně jako v appce:
--     zaměstnanec: přehled, vlastní docházka, závady a úkoly (i změnit), servis, motohodiny, rutina, zápisník, nákup,
--                  sklad, kontakty, návody, lidé; zapisuje úkony, motohodiny, závady, zápisník, nákup, rutinu, posyp,
--     brigádník:   přehled, vlastní docházka, závady a úkoly, servis, rutina, zápisník, kontakty, návody; nahlásí
--                  závadu (jen závadu), zápisník, rutina, posyp.
--   Tržby, cizí docházku, panel myčky a robota, doplňování docházky vidí a dělá jen správce. Z přehledu dostanou
--   ostatní jen svoji dnešní docházku (ne cizí) a bez hlídače.
-- • Aby jeden člověk nevyčerpal Gemini zdarma pro všechny: ostatní nejvýš 30 zpráv za den (správce bez limitu).
--   Zprávy se počítají v ai_zaznam (nastroj „_zprava“, bez obsahu) a v Moje AI se nevypisují.
-- • Správce chat každému zapne nebo vypne (Michal: „ať jim tu AI můžu vypínat a zapínat“) – Správa → Lidé → člověk,
--   osoba.ai_chat (výchozí zapnuto). Správce má chat vždycky.
-- Skript jde pustit znovu.

alter table public.osoba add column if not exists ai_chat boolean not null default true;

-- Co kdo smí v chatu (null = všechno – správce).
create or replace function public.ai_chat_nastroje(p_role text) returns text[]
language sql immutable set search_path = '' as $$
  select case p_role
    when 'spravce' then null
    when 'zamestnanec' then array['prehled', 'dochazka', 'ukoly', 'servis', 'motohodiny', 'rutina', 'zapisnik', 'nakupy', 'sklad',
      'kontakty', 'navody', 'lide', 'zalozit_ukol', 'zmenit_ukol', 'zapsat_servis', 'zapsat_motohodiny', 'zapisnik_pridat',
      'pridat_nakup', 'rutina_odskrtnout', 'posyp_zapsat']
    when 'brigada' then array['prehled', 'dochazka', 'ukoly', 'servis', 'rutina', 'zapisnik', 'kontakty', 'navody',
      'zalozit_ukol', 'zapisnik_pridat', 'rutina_odskrtnout', 'posyp_zapsat']
    else array[]::text[] end
$$;

-- Kdo smí chatovat: aktivní správce, nebo zaměstnanec či brigádník s platným přístupem a zapnutým chatem. Vrací roli, jinak null.
create or replace function public.ai_chat_role(p_osoba uuid) returns text
language sql stable security definer set search_path = '' as $$
  select o.role from public.osoba o
   where o.id = p_osoba and o.aktivni and o.role in ('spravce', 'zamestnanec', 'brigada')
     and (o.role = 'spravce' or ((o.platnost_do is null or o.platnost_do > now()) and o.ai_chat))
$$;

-- Chat v appce (db/037): nástroj jménem přihlášeného člověka, jen s jeho právy. Volá jen funkce ai-chat (servisní klíč).
create or replace function public.ai_chat(p_osoba uuid, p_nastroj text, p_vstup jsonb default '{}') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_o public.osoba;
  v_role text := public.ai_chat_role(p_osoba);
  v_smi text[];
  v jsonb;
  v_vstup jsonb := case when jsonb_typeof(p_vstup) = 'object' then p_vstup else '{}'::jsonb end;
  v_nastroj text := lower(btrim(coalesce(p_nastroj, '')));
  v_zaznam jsonb;
begin
  if v_role is null then return jsonb_build_object('ok', false, 'chyba', 'Chat s AI ti správce nezapnul (nebo nejsi v týmu myčky).'); end if;
  select * into v_o from public.osoba o where o.id = p_osoba;
  v_smi := public.ai_chat_nastroje(v_role);
  if v_smi is not null and not (v_nastroj = any (v_smi)) then
    return jsonb_build_object('ok', false, 'chyba', 'Tohle v chatu může jen správce – zeptej se Michala, nebo to udělej v appce, kde to smíš.');
  end if;
  if (select count(*) from public.ai_zaznam z where z.osoba_id = v_o.id and z.pristup_id is null and z.nastroj <> '_zprava'
        and z.kdy > now() - interval '1 minute') >= 60 then
    return jsonb_build_object('ok', false, 'chyba', 'Moc dotazů za minutu – chvíli počkej.');
  end if;
  -- ostatní jen svoje: docházka jen vlastní, brigádník nahlásí jen závadu
  if v_role <> 'spravce' then
    if v_nastroj = 'dochazka' then
      if public.ai_osoba(coalesce(nullif(v_vstup ->> 'osoba', ''), v_o.jmeno)) is distinct from v_o.id then
        return jsonb_build_object('ok', false, 'chyba', 'Vidíš jen svoji docházku.');
      end if;
      v_vstup := v_vstup || jsonb_build_object('osoba', v_o.jmeno);
    elsif v_nastroj = 'zalozit_ukol' and v_role = 'brigada' then
      v_vstup := v_vstup || jsonb_build_object('druh', 'zavada');
    end if;
  end if;
  perform public.ai_podpis(v_o.id);
  perform set_config('mycka.ai', 'chat v appce', true);
  delete from public.ai_zaznam z where z.kdy < now() - interval '90 days';
  v_zaznam := case when length(v_vstup::text) > 2000 then jsonb_build_object('zkraceno', left(v_vstup::text, 2000)) else v_vstup end;
  begin
    v := public.ai_proved(v_nastroj, v_vstup);
    if v_role <> 'spravce' and v_nastroj = 'prehled' and jsonb_typeof(v) = 'object' then
      v := (v - 'hlidac_nevideno') || jsonb_build_object('dochazka_dnes',
        coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(v -> 'dochazka_dnes', '[]'::jsonb)) x where x ->> 'kdo' = v_o.jmeno), '[]'::jsonb));
    end if;
    insert into public.ai_zaznam (osoba_id, nastroj, vstup, ok) values (v_o.id, left(v_nastroj, 40), v_zaznam, true);
    return jsonb_build_object('ok', true, 'vysledek', v);
  exception when others then
    insert into public.ai_zaznam (osoba_id, nastroj, vstup, ok, chyba) values (v_o.id, left(v_nastroj, 40), v_zaznam, false, left(sqlerrm, 300));
    return jsonb_build_object('ok', false, 'chyba', sqlerrm);
  end;
end $$;

-- Před každou zprávou do Gemini: smí ještě dnes? (ostatní 30 zpráv za den, správce bez limitu). Zapíše jen počet.
create or replace function public.ai_chat_zprava(p_osoba uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_role text := public.ai_chat_role(p_osoba);
  v_dnes int;
  v_limit int;
begin
  if v_role is null then return jsonb_build_object('ok', false, 'chyba', 'Chat s AI ti správce nezapnul (nebo nejsi v týmu myčky).'); end if;
  v_limit := case when v_role = 'spravce' then null else 30 end;
  select count(*) into v_dnes from public.ai_zaznam z
   where z.osoba_id = p_osoba and z.nastroj = '_zprava' and z.kdy >= (public.dnes()::timestamp at time zone 'Europe/Prague');
  if v_limit is not null and v_dnes >= v_limit then
    return jsonb_build_object('ok', false, 'chyba', format('Dnes už jsi chatu napsal %s zpráv – víc zdarma nejde. Zítra zase.', v_dnes));
  end if;
  insert into public.ai_zaznam (osoba_id, nastroj, ok) values (p_osoba, '_zprava', true);
  return jsonb_build_object('ok', true, 'role', v_role, 'zbyva', case when v_limit is null then null else v_limit - v_dnes - 1 end);
end $$;

-- Je chat připojený? (všem, kdo chodí do práce; kdy se klíč měnil, jen správci)
create or replace function public.ai_gemini_stav() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.je_pracuje() then raise exception 'Chat s AI má jen tým myčky.'; end if;
  return jsonb_build_object(
    'pripojeno', exists (select 1 from vault.secrets s where s.name = 'gemini_klic'),
    'smim', public.ai_chat_role(auth.uid()) is not null,
    'zmeneno', case when public.je_spravce() then (select s.updated_at from vault.secrets s where s.name = 'gemini_klic') end);
end $$;

-- Moje AI: v záznamu i kdo psal v chatu (počty zpráv se nevypisují).
create or replace function public.ai_pristupy() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Přístupy pro AI vidí jen správce.'; end if;
  return jsonb_build_object(
    'pristupy', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nazev', a.nazev, 'zacatek', a.zacatek, 'vytvoreno', a.vytvoreno,
        'vytvoril', a.vytvoril, 'pouzito', a.pouzito, 'pouziti', a.pouziti, 'zruseno', a.zruseno) order by a.zruseno nulls first, a.vytvoreno desc), '[]'::jsonb)
      from public.ai_pristup a),
    'zaznam', (select coalesce(jsonb_agg(jsonb_build_object('kdy', z.kdy, 'pristup', coalesce(a.nazev, '💬 ' || coalesce(o.jmeno, 'chat v appce')),
        'nastroj', z.nastroj, 'ok', z.ok, 'chyba', z.chyba) order by z.kdy desc), '[]'::jsonb)
      from (select * from public.ai_zaznam x where x.nastroj <> '_zprava' order by x.kdy desc limit 40) z
      left join public.ai_pristup a on a.id = z.pristup_id
      left join public.osoba o on o.id = z.osoba_id));
end $$;

revoke all on function public.ai_chat_nastroje(text), public.ai_chat_role(uuid), public.ai_chat(uuid, text, jsonb),
  public.ai_chat_zprava(uuid) from public, anon, authenticated;
revoke all on function public.ai_gemini_stav(), public.ai_pristupy() from public, anon;
grant execute on function public.ai_gemini_stav(), public.ai_pristupy() to authenticated;
