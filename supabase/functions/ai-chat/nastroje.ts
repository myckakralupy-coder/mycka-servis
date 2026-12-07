// Nástroje pro chat s AI v appce – STEJNÉ jako konektor pro Grok a Clauda (supabase/functions/ai/index.ts, bez „navod“:
// chat má návod celý v pokynech). Provádí je databáze: public.ai_chat → public.ai_proved (db/037).
// Když přibude nebo se změní nástroj, změň ho v obou souborech – hlídá to test/test_ai_chat.mjs.
export type Nastroj = { name: string; title: string; description: string; inputSchema: Record<string, unknown>; annotations: Record<string, unknown> };
const cteni = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const zapis = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const objekt = (vlastnosti: Record<string, unknown> = {}, povinne: string[] = []) =>
  ({ type: 'object', properties: vlastnosti, ...(povinne.length ? { required: povinne } : {}), additionalProperties: false });
const text = (popis: string) => ({ type: 'string', description: popis });
const den = (popis: string) => ({ type: 'string', description: `${popis} (YYYY-MM-DD, nebo „dnes“, „vcera“)` });
const MISTA = { type: 'array', items: { type: 'string' }, description: 'Místa: box1–box5, vys1–vys4, mycka' };

export const NASTROJE: Nastroj[] = [
  { name: 'prehled', title: 'Přehled teď', description: 'Co je teď v myčce: kdo je v práci, dnešní docházka, posyp (výzvy po příchodu / před odchodem), otevřené závady a úkoly, odstávky, chyby panelu, dnešní rutina, poslední motohodiny, dnešní připomínky ze zápisníku, nepřečtený hlídač.', inputSchema: objekt(), annotations: cteni },
  { name: 'dochazka', title: 'Docházka', description: 'Úseky docházky (příchod–odchod) a součet hodin po lidech za období. Výchozí: od začátku měsíce do dneška, všichni.', inputSchema: objekt({ od: den('Od'), do: den('Do'), osoba: text('Jméno člověka (bez něj všichni)') }), annotations: cteni },
  { name: 'ukoly', title: 'Závady a úkoly', description: 'Seznam závad (něco nefunguje) a úkolů (co je potřeba udělat) s id, místy, stavem a popisem.', inputSchema: objekt({ stav: { type: 'string', enum: ['otevrene', 'hotove', 'vse'], description: 'Výchozí otevrene' }, druh: { type: 'string', enum: ['zavada', 'ukol'] }, limit: { type: 'integer', minimum: 1, maximum: 200 } }), annotations: cteni },
  { name: 'servis', title: 'Servis', description: 'Plány servisu (intervaly v motohodinách nebo dnech), poslední provedení na každém místě, poslední motohodiny a úkony za posledních N dní. Z toho poznáš, co je na řadě.', inputSchema: objekt({ dni: { type: 'integer', minimum: 1, maximum: 400, description: 'Úkony za posledních N dní, výchozí 30' } }), annotations: cteni },
  { name: 'motohodiny', title: 'Motohodiny', description: 'Odečty motohodin (OPH) čerpadel boxů 1–5 od data (výchozí posledních 60 dní).', inputSchema: objekt({ od: den('Od') }), annotations: cteni },
  { name: 'rutina', title: 'Denní rutina', description: 'Položky denní kontroly (id, sekce, jestli pro každý box) a co je ke dni odškrtnuté.', inputSchema: objekt({ den: den('Den, výchozí dnes') }), annotations: cteni },
  { name: 'zapisnik', title: 'Zápisník', description: 'Zápisník a připomínky (sdílené a správcovy vlastní), výchozí jen nehotové.', inputSchema: objekt({ vcetne_hotovych: { type: 'boolean' } }), annotations: cteni },
  { name: 'nakupy', title: 'Nákupní seznam', description: 'Co koupit, co je objednané a co dorazilo za posledních 30 dní.', inputSchema: objekt(), annotations: cteni },
  { name: 'sklad', title: 'Sklad dílů', description: 'Náhradní díly: kolik je skladem, minimální zásoba, kritičnost.', inputSchema: objekt(), annotations: cteni },
  { name: 'kontakty', title: 'Kontakty', description: 'Důležité kontakty (servis, dodavatelé, havárie) s telefonem a čím se zabývají.', inputSchema: objekt({ hledat: text('Hledat v názvu, kategorii, čím se zabývá') }), annotations: cteni },
  { name: 'navody', title: 'Návody v appce', description: 'Návody „Jak na to“ z appky: bez id seznam, s id celý návod.', inputSchema: objekt({ id: text('Id návodu ze seznamu') }), annotations: cteni },
  { name: 'trzby', title: 'Tržby a náklady', description: 'Měsíční tržby (vstup z uzávěrky) a náklady po druzích za rok.', inputSchema: objekt({ rok: { type: 'integer', minimum: 2020, maximum: 2100 } }), annotations: cteni },
  { name: 'panel', title: 'Panel myčky a robot', description: 'Stav robota, který čte panel myčky přes vzdálený přístup: poslední snímek, kontrola chyb, běhy a chyby, které teď na panelu svítí.', inputSchema: objekt(), annotations: cteni },
  { name: 'lide', title: 'Lidé', description: 'Kdo v myčce pracuje (jméno a role).', inputSchema: objekt(), annotations: cteni },
  { name: 'zalozit_ukol', title: 'Založit závadu nebo úkol', description: 'Nová závada (něco nefunguje) nebo úkol (co je potřeba udělat). Uvidí ji celý tým v appce.', inputSchema: objekt({ nazev: text('Krátce co a kde, třeba „Box 3 – červená pistole kape“'), popis: text('Podrobnosti'), druh: { type: 'string', enum: ['zavada', 'ukol'], description: 'Výchozí zavada' }, mista: MISTA, urgentni: { type: 'boolean', description: 'Stojí kvůli tomu provoz?' } }, ['nazev']), annotations: zapis },
  { name: 'zmenit_ukol', title: 'Změnit závadu nebo úkol', description: 'Změní stav (otevreno, ceka_na_dily, hotovo) nebo připíše poznámku. Id vrátí ukoly.', inputSchema: objekt({ id: text('Id závady/úkolu'), stav: { type: 'string', enum: ['otevreno', 'ceka_na_dily', 'hotovo'] }, poznamka: text('Co se udělalo / proč') }, ['id']), annotations: zapis },
  { name: 'zapsat_servis', title: 'Zapsat servisní úkon', description: 'Zapíše provedený úkon: z plánu servisu (plan_id ze servis) nebo mimo plán (nazev). Motohodiny se dopočítají samy, když je nepošleš.', inputSchema: objekt({ plan_id: text('Id plánu ze servis'), nazev: text('Úkon mimo plán'), mista: MISTA, datum: den('Kdy, výchozí dnes'), mth: { type: 'number' }, naklady: { type: 'number', description: 'Kč' }, poznamka: text('Poznámka'), kdo: text('Kdo úkon udělal (jméno), výchozí správce') }), annotations: zapis },
  { name: 'zapsat_motohodiny', title: 'Zapsat motohodiny', description: 'Odečet motohodin (OPH) jednoho boxu. Databáze odmítne menší číslo než minule nebo víc než 24 mth za den.', inputSchema: objekt({ box: text('box1–box5'), mth: { type: 'number' }, datum: den('Výchozí dnes') }, ['box', 'mth']), annotations: zapis },
  { name: 'zapisnik_pridat', title: 'Přidat do zápisníku', description: 'Zápis nebo úkol do zápisníku, s připomínkou (do telefonu) v daný čas, nebo při příchodu do práce (vyskočí v appce po ťuknutí PŘÍCHOD). Výchozí vidí všichni. První řádek textu je nadpis.', inputSchema: objekt({ text: text('Text (první řádek je nadpis)'), pripomenout: text('Kdy připomenout (2026-12-06T08:00, pražský čas)'), pri_prichodu: { type: 'boolean', description: 'Připomenout při příchodu do práce – každému, kdo to vidí, jednou (místo času, ne obojí)' }, jen_pro_me: { type: 'boolean', description: 'Uvidí jen ten, kdo píše' }, ukol: { type: 'boolean', description: 'Odškrtávací úkol (výchozí ano)' } }, ['text']), annotations: zapis },
  { name: 'pridat_nakup', title: 'Přidat na nákupní seznam', description: 'Položka na nákupní seznam.', inputSchema: objekt({ co: text('Co koupit'), kolik: text('Kolik, třeba „2 ks“'), kategorie: { type: 'string', enum: ['dil', 'chemie', 'drogerie', 'ostatni'] }, urgentni: { type: 'boolean' }, poznamka: text('Poznámka') }, ['co']), annotations: zapis },
  { name: 'dochazka_pridat', title: 'Doplnit docházku', description: 'Doplní úsek docházky (příchod–odchod) člověku. Vždy s důvodem – zapíše se do záznamu změn.', inputSchema: objekt({ osoba: text('Jméno'), den: den('Den'), od: text('Příchod 08:00 (s dnem) nebo ISO'), do: text('Odchod 16:30 nebo ISO'), duvod: text('Proč se doplňuje') }, ['osoba', 'od', 'do', 'duvod']), annotations: zapis },
  { name: 'dochazka_upravit', title: 'Opravit docházku', description: 'Opraví příchod nebo odchod úseku (id z dochazka). Vyplacené úseky ne. Vždy s důvodem.', inputSchema: objekt({ id: text('Id úseku'), od: text('Nový příchod'), do: text('Nový odchod'), duvod: text('Proč') }, ['id', 'duvod']), annotations: zapis },
  { name: 'rutina_odskrtnout', title: 'Odškrtnout rutinu', description: 'Odškrtne položky denní rutiny (za posledních 7 dní). Položky vrátí rutina; u položek „pro každý box“ pošli i misto.', inputSchema: objekt({ den: den('Výchozí dnes'), zapisy: { type: 'array', items: { type: 'object', properties: { polozka: { type: 'string' }, misto: { type: 'string' }, hodnota: { type: 'string', description: 'Naměřená hodnota u položek s jednotkou (třeba tlak)' }, problem: { type: 'string', description: 'Když něco nebylo v pořádku' } }, required: ['polozka'] } } }, ['zapisy']), annotations: zapis },
  { name: 'posyp_zapsat', title: 'Zapsat posyp', description: 'Posypáno, není třeba sypat, nebo odhrnutý sníh. Posyp a „není třeba“ vyřídí dnešní výzvu k posypu.', inputSchema: objekt({ druh: { type: 'string', enum: ['posyp', 'nesypat', 'odhrnuti'], description: 'Výchozí posyp' } }), annotations: zapis },
  { name: 'robot', title: 'Pustit robota panelu', description: 'Robot se přihlásí k panelu myčky: snimek = vyfotí přehled, kontrola = zkontroluje červené chyby. Trvá pár minut, výsledek vrátí panel.', inputSchema: objekt({ prikaz: { type: 'string', enum: ['snimek', 'kontrola'] } }), annotations: { ...zapis, openWorldHint: true } },
];

// Co kdo smí v chatu (Michal 7. 12.: „AI pro všechny“) – STEJNĚ jako databáze (db/039, ai_chat_nastroje), ta to hlídá
// znovu. Správce všechno. Hlídá test/test_ai_chat.mjs.
export const NASTROJE_ROLE: Record<string, string[] | null> = {
  spravce: null,
  zamestnanec: ['prehled', 'dochazka', 'ukoly', 'servis', 'motohodiny', 'rutina', 'zapisnik', 'nakupy', 'sklad',
    'kontakty', 'navody', 'lide', 'zalozit_ukol', 'zmenit_ukol', 'zapsat_servis', 'zapsat_motohodiny', 'zapisnik_pridat',
    'pridat_nakup', 'rutina_odskrtnout', 'posyp_zapsat'],
  brigada: ['prehled', 'dochazka', 'ukoly', 'servis', 'rutina', 'zapisnik', 'kontakty', 'navody',
    'zalozit_ukol', 'zapisnik_pridat', 'rutina_odskrtnout', 'posyp_zapsat'],
};
export const nastrojeProRoli = (role: string): Nastroj[] => {
  const smi = role in NASTROJE_ROLE ? NASTROJE_ROLE[role] : [];
  return smi === null ? NASTROJE : NASTROJE.filter((n) => smi.includes(n.name));
};
