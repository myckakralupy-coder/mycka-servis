-- 💬 Chat s AI přímo v appce (Michal 7. 12. 2026: „Potřebuju mít v servisní aplikaci chat s AI, abych mohl zadávat
-- úkony atd.“ – „dej Gemini na maximální myšlení, co je zdarma, a naplň ji vědomostmi o aplikaci“).
--
-- • Chat běží ve funkci ai-chat (supabase/functions/ai-chat): ověří přihlášení správce, zeptá se Gemini (klíč zdarma
--   z Google AI Studio) a nástroje, které Gemini chce použít, provede přes ai_chat – stejné nástroje jako konektor
--   pro Grok a Clauda (db/034), jménem přihlášeného správce. Zápisy nesou značku „🤖 AI (chat v appce)“ a každé volání
--   je v ai_zaznam (u chatu bez přístupu, s osobou).
-- • Klíč Gemini je v Supabase Vault (gemini_klic) – vkládá ho správce v appce (Moje AI), čte ho jen funkce ai-chat
--   (service_role); appka ho zpátky nedostane, vidí jen, jestli je chat připojený.
-- • ai_proved = jeden nástroj (rozdělovač pro konektor i chat), ai() se tím nemění.
-- Skript jde pustit znovu.

alter table public.ai_zaznam add column if not exists osoba_id uuid references public.osoba (id) on delete set null;
create index if not exists ai_zaznam_osoba on public.ai_zaznam (osoba_id, kdy desc);

-- ---------------------------------------------------------------------
-- Klíč Gemini (Vault)
-- ---------------------------------------------------------------------
create or replace function public.ai_gemini_klic() returns text
language sql stable security definer set search_path = '' as $$
  select ds.decrypted_secret from vault.decrypted_secrets ds where ds.name = 'gemini_klic'
$$;

-- Uloží klíč (null = smaže ho, chat se odpojí).
create or replace function public.ai_gemini_nastav(p_klic text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  select s.id into v_id from vault.secrets s where s.name = 'gemini_klic';
  if p_klic is null then
    if v_id is not null then delete from vault.secrets s where s.id = v_id; end if;
    return;
  end if;
  if p_klic !~ '^[!-~]{20,200}$' then raise exception 'Tohle nevypadá jako klíč Gemini (zkopíruj ho celý, bez mezer).'; end if;
  if v_id is null then
    perform vault.create_secret(p_klic, 'gemini_klic', 'Klíč Gemini API (zdarma, Google AI Studio) pro chat s AI v appce');
  else
    perform vault.update_secret(v_id, p_klic);
  end if;
end $$;

-- Pro appku: je chat připojený? (klíč nikdy)
create or replace function public.ai_gemini_stav() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Chat s AI zatím má jen správce.'; end if;
  return jsonb_build_object(
    'pripojeno', exists (select 1 from vault.secrets s where s.name = 'gemini_klic'),
    'zmeneno', (select s.updated_at from vault.secrets s where s.name = 'gemini_klic'));
end $$;

-- ---------------------------------------------------------------------
-- Jeden nástroj – rozdělovač pro konektor (ai) i chat (ai_chat). Volající nastaví, kdo jedná (ai_podpis).
-- ---------------------------------------------------------------------
create or replace function public.ai_proved(p_nastroj text, p_vstup jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v jsonb;
  v_nastroj text := lower(btrim(coalesce(p_nastroj, '')));
  v_vstup jsonb := case when jsonb_typeof(p_vstup) = 'object' then p_vstup else '{}'::jsonb end;
begin
  v := case v_nastroj
    when 'prehled' then public.ai_n_prehled(v_vstup)
    when 'dochazka' then public.ai_n_dochazka(v_vstup)
    when 'ukoly' then public.ai_n_ukoly(v_vstup)
    when 'servis' then public.ai_n_servis(v_vstup)
    when 'motohodiny' then public.ai_n_motohodiny(v_vstup)
    when 'rutina' then public.ai_n_rutina(v_vstup)
    when 'zapisnik' then public.ai_n_zapisnik(v_vstup)
    when 'nakupy' then public.ai_n_nakupy(v_vstup)
    when 'sklad' then public.ai_n_sklad(v_vstup)
    when 'kontakty' then public.ai_n_kontakty(v_vstup)
    when 'navody' then public.ai_n_navody(v_vstup)
    when 'trzby' then public.ai_n_trzby(v_vstup)
    when 'panel' then public.ai_n_panel(v_vstup)
    when 'lide' then public.ai_n_lide(v_vstup)
    when 'zalozit_ukol' then public.ai_n_zalozit_ukol(v_vstup)
    when 'zmenit_ukol' then public.ai_n_zmenit_ukol(v_vstup)
    when 'zapsat_servis' then public.ai_n_zapsat_servis(v_vstup)
    when 'zapsat_motohodiny' then public.ai_n_zapsat_motohodiny(v_vstup)
    when 'zapisnik_pridat' then public.ai_n_zapisnik_pridat(v_vstup)
    when 'pridat_nakup' then public.ai_n_pridat_nakup(v_vstup)
    when 'dochazka_pridat' then public.ai_n_dochazka_pridat(v_vstup)
    when 'dochazka_upravit' then public.ai_n_dochazka_upravit(v_vstup)
    when 'rutina_odskrtnout' then public.ai_n_rutina_odskrtnout(v_vstup)
    when 'posyp_zapsat' then public.ai_n_posyp_zapsat(v_vstup)
    when 'robot' then public.ai_n_robot(v_vstup)
    else null end;
  if v is null and v_nastroj not in ('navody', 'rutina') then raise exception 'Neznámý nástroj „%“.', p_nastroj; end if;
  return coalesce(v, 'null'::jsonb);
end $$;

-- Konektor (db/034) beze změny chování, jen přes ai_proved.
create or replace function public.ai(p_klic text, p_nastroj text, p_vstup jsonb default '{}') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_p public.ai_pristup;
  v_o public.osoba;
  v jsonb;
  v_vstup jsonb := case when jsonb_typeof(p_vstup) = 'object' then p_vstup else '{}'::jsonb end;
  v_nastroj text := lower(btrim(coalesce(p_nastroj, '')));
  v_zaznam jsonb;
begin
  select * into v_p from public.ai_pristup a
   where a.otisk = encode(sha256(convert_to(coalesce(p_klic, ''), 'UTF8')), 'hex') and a.zruseno is null;
  if v_p.id is null then
    return jsonb_build_object('ok', false, 'pristup', false, 'chyba', 'Neplatný nebo zrušený přístup. Nový vytvoří správce v appce: Správa → 🤖 AI.');
  end if;
  select * into v_o from public.osoba o where o.id = v_p.vytvoril and o.aktivni and o.role = 'spravce';
  if v_o.id is null then
    return jsonb_build_object('ok', false, 'pristup', false, 'chyba', 'Kdo přístup vytvořil, už není správce – přístup neplatí.');
  end if;
  if v_nastroj = '_over' then return jsonb_build_object('ok', true, 'pristup', v_p.nazev, 'jmenem', v_o.jmeno); end if;
  if (select count(*) from public.ai_zaznam z where z.pristup_id = v_p.id and z.kdy > now() - interval '1 minute') >= 60 then
    return jsonb_build_object('ok', false, 'chyba', 'Moc dotazů za minutu – chvíli počkej.');
  end if;
  perform public.ai_podpis(v_o.id);
  perform set_config('mycka.ai', v_p.nazev, true);
  update public.ai_pristup a set pouzito = now(), pouziti = a.pouziti + 1 where a.id = v_p.id;
  delete from public.ai_zaznam z where z.kdy < now() - interval '90 days';
  v_zaznam := case when length(v_vstup::text) > 2000 then jsonb_build_object('zkraceno', left(v_vstup::text, 2000)) else v_vstup end;
  begin
    v := public.ai_proved(v_nastroj, v_vstup);
    insert into public.ai_zaznam (pristup_id, nastroj, vstup, ok) values (v_p.id, left(v_nastroj, 40), v_zaznam, true);
    return jsonb_build_object('ok', true, 'vysledek', v);
  exception when others then
    insert into public.ai_zaznam (pristup_id, nastroj, vstup, ok, chyba) values (v_p.id, left(v_nastroj, 40), v_zaznam, false, left(sqlerrm, 300));
    return jsonb_build_object('ok', false, 'chyba', sqlerrm);
  end;
end $$;

-- ---------------------------------------------------------------------
-- Chat v appce: nástroj jménem přihlášeného správce. Volá jen funkce ai-chat (servisní klíč) poté, co ověřila přihlášení.
-- ---------------------------------------------------------------------
create or replace function public.ai_chat(p_osoba uuid, p_nastroj text, p_vstup jsonb default '{}') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_o public.osoba;
  v jsonb;
  v_vstup jsonb := case when jsonb_typeof(p_vstup) = 'object' then p_vstup else '{}'::jsonb end;
  v_nastroj text := lower(btrim(coalesce(p_nastroj, '')));
  v_zaznam jsonb;
begin
  select * into v_o from public.osoba o where o.id = p_osoba and o.aktivni and o.role = 'spravce';
  if v_o.id is null then return jsonb_build_object('ok', false, 'chyba', 'Chat s AI zatím má jen správce.'); end if;
  if (select count(*) from public.ai_zaznam z where z.osoba_id = v_o.id and z.pristup_id is null and z.kdy > now() - interval '1 minute') >= 60 then
    return jsonb_build_object('ok', false, 'chyba', 'Moc dotazů za minutu – chvíli počkej.');
  end if;
  perform public.ai_podpis(v_o.id);
  perform set_config('mycka.ai', 'chat v appce', true);
  delete from public.ai_zaznam z where z.kdy < now() - interval '90 days';
  v_zaznam := case when length(v_vstup::text) > 2000 then jsonb_build_object('zkraceno', left(v_vstup::text, 2000)) else v_vstup end;
  begin
    v := public.ai_proved(v_nastroj, v_vstup);
    insert into public.ai_zaznam (osoba_id, nastroj, vstup, ok) values (v_o.id, left(v_nastroj, 40), v_zaznam, true);
    return jsonb_build_object('ok', true, 'vysledek', v);
  exception when others then
    insert into public.ai_zaznam (osoba_id, nastroj, vstup, ok, chyba) values (v_o.id, left(v_nastroj, 40), v_zaznam, false, left(sqlerrm, 300));
    return jsonb_build_object('ok', false, 'chyba', sqlerrm);
  end;
end $$;

-- Moje AI: v záznamu „Co AI dělala“ i chat v appce.
create or replace function public.ai_pristupy() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.je_spravce() then raise exception 'Přístupy pro AI vidí jen správce.'; end if;
  return jsonb_build_object(
    'pristupy', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nazev', a.nazev, 'zacatek', a.zacatek, 'vytvoreno', a.vytvoreno,
        'vytvoril', a.vytvoril, 'pouzito', a.pouzito, 'pouziti', a.pouziti, 'zruseno', a.zruseno) order by a.zruseno nulls first, a.vytvoreno desc), '[]'::jsonb)
      from public.ai_pristup a),
    'zaznam', (select coalesce(jsonb_agg(jsonb_build_object('kdy', z.kdy, 'pristup', coalesce(a.nazev, '💬 chat v appce'), 'nastroj', z.nastroj,
        'ok', z.ok, 'chyba', z.chyba) order by z.kdy desc), '[]'::jsonb)
      from (select * from public.ai_zaznam x order by x.kdy desc limit 40) z left join public.ai_pristup a on a.id = z.pristup_id));
end $$;

revoke all on function public.ai_gemini_klic(), public.ai_gemini_nastav(text), public.ai_proved(text, jsonb),
  public.ai_chat(uuid, text, jsonb), public.ai(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.ai_gemini_stav(), public.ai_pristupy() from public, anon;
grant execute on function public.ai_gemini_stav(), public.ai_pristupy() to authenticated;
