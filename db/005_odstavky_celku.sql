-- Odstávky celku (30. 11. 2026): kromě jednotlivých zařízení jde vypnout celá myčka ('mycka')
-- nebo všech 5 boxů najednou ('boxy' – vysavače a měnička jedou dál).
-- Server webu (mycka-api 1.14.4 a novější) je zákazníkům ukáže jako „Myčka je teď mimo provoz“,
-- resp. „Boxy mimo provoz · vysavače jedou“. Webhook web_odstavky se nemění.
alter table public.odstavka drop constraint if exists odstavka_zarizeni_check;
alter table public.odstavka add constraint odstavka_zarizeni_check
  check (zarizeni in ('box1', 'box2', 'box3', 'box4', 'box5', 'vys1', 'vys2', 'vys3', 'vys4', 'menicka', 'mycka', 'boxy'));
