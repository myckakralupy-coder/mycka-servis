// Připojení k databázi. Adresa a veřejný klíč Supabase jsou veřejné z principu –
// data chrání přihlášení a pravidla v databázi (Row Level Security), ne utajení klíče.
// Prázdné hodnoty = ukázkový režim (vše jen v telefonu).
window.MYCKA_CONFIG = {
  supabaseUrl: 'https://mylyuujwzcvfsenkhmal.supabase.co',
  // veřejný klíč anon (Supabase → Project Settings → API); data chrání přihlášení a RLS, ne utajení klíče
  supabaseKlic: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im15bHl1dWp3emN2ZnNlbmtobWFsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5NzIyOTIsImV4cCI6MjExMTU0ODI5Mn0.pbumfSoCqcfqPlDn66kKluSd-cm8i-zn-Bg-Trnd6dI',
  // Jen pro ukázku na vlastní adrese (ne v náhledu Claude): kamery naživo přes server webu.
  kameryVUkazce: false,
};
