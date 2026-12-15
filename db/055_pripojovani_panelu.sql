-- Vypínače pro všechno připojování k panelu (Michal 15. 12. 2026: „Potřebuji mít vypínací a zapínací všechny připojování
-- k panelu u sebe.“). V appce Servis → Panel a Správa → Nastavení → 🔌 Připojování k panelu.
--   robot_kontrola   pravidelná kontrola chyb (dřív, db/031)            výchozí vypnuto
--   robot_motohodiny večerní motohodiny (dřív, db/029)                  výchozí zapnuto
--   robot_ekonomika  tržby poslední den v měsíci ve 23:30 (nové)        výchozí zapnuto
--   robot_rucne      snímek, kontrola, motohodiny a tržby na tlačítko i od AI (nové)  výchozí zapnuto
-- Robot se před připojením ptá i sám (funkce panel-bot, akce „smi“); tady se vypnutý běh na GitHubu vůbec nespustí.
-- Skript jde pustit znovu. Navazuje na db/053.

create or replace function public.robot_smi(p_duvod text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select n.hodnota = 'true'::jsonb from public.nastaveni n where n.klic = v.klic), v.vychozi)
    from (select case p_duvod when 'kontrola' then 'robot_kontrola' when 'denne' then 'robot_motohodiny' when 'konec_mesice' then 'robot_ekonomika' else 'robot_rucne' end as klic,
                 p_duvod is distinct from 'kontrola' as vychozi) v
$$;

create or replace function public.robot_spust(p_duvod text, p_spustil uuid default null, p_ted timestamptz default now(),
  p_prikaz text default 'ekonomika') returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_token boolean := exists (select 1 from vault.secrets s where s.name = 'github_robot_token');
  v_id uuid;
  v_hlidac uuid;
begin
  if not public.robot_smi(p_duvod) then
    if p_duvod in ('kontrola', 'denne', 'konec_mesice') then return null; end if;
    raise exception 'Připojování k panelu na tlačítko je vypnuté. Zapneš ho v Servis → Panel → Připojování k panelu.';
  end if;
  if v_token and public.robot_hlidac_zapnuty() then
    v_hlidac := public.robot_hlidac_zivy();
    if v_hlidac is null and p_prikaz = 'kontrola' and p_duvod = 'kontrola' and public.robot_kontrola_interval() < 60 then
      v_hlidac := public.robot_hlidac_spust(p_ted);
    end if;
  end if;
  insert into public.robot_beh (spusteno, duvod, prikaz, spustil, stav, zprava, hlidac)
  values (p_ted, p_duvod, coalesce(p_prikaz, 'ekonomika'), p_spustil, case when v_token then 'ceka' else 'chyba' end,
          case when not v_token then 'Robot se nespustil: chybí GitHub token (Správa → Nastavení → 🤖 Bot tržeb).' end, v_hlidac)
  returning id into v_id;
  if not v_token or v_hlidac is not null then return v_id; end if;
  update public.robot_beh b set pozadavek = public.robot_github(v_id, p_duvod, coalesce(p_prikaz, 'ekonomika')) where b.id = v_id;
  return v_id;
end $$;

revoke all on function public.robot_smi(text), public.robot_spust(text, uuid, timestamptz, text) from public, anon, authenticated;
