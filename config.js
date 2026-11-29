// Připojení k databázi. Adresa a veřejný klíč Supabase jsou veřejné z principu –
// data chrání přihlášení a pravidla v databázi (Row Level Security), ne utajení klíče.
// Prázdné hodnoty = ukázkový režim (vše jen v telefonu).
window.MYCKA_CONFIG = {
  supabaseUrl: '',
  supabaseKlic: '',
  // Jen pro ukázku na vlastní adrese (ne v náhledu Claude): kamery naživo přes server webu.
  kameryVUkazce: false,
};
