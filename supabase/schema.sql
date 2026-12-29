-- Schema per i dati condivisi. Eseguilo una volta in Supabase: SQL Editor > New query > Run.

create table if not exists public.docs (
  col        text not null,
  id         text not null,
  data       jsonb not null,
  date       text,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);
create index if not exists docs_col_date on public.docs (col, date);

-- Unione ricorsiva di oggetti JSON: gli oggetti si fondono, tutto il resto si sostituisce.
create or replace function public.jsonb_merge_deep(a jsonb, b jsonb) returns jsonb
language sql immutable as $$
  select case
    when jsonb_typeof(a) = 'object' and jsonb_typeof(b) = 'object' then
      coalesce((
        select jsonb_object_agg(k,
          case when jsonb_exists(a, k) and jsonb_exists(b, k) then public.jsonb_merge_deep(a -> k, b -> k)
               when jsonb_exists(b, k) then b -> k
               else a -> k end)
        from (select jsonb_object_keys(a) as k union select jsonb_object_keys(b)) t
      ), '{}'::jsonb)
    else b end
$$;

-- Aggiornamento atomico di un documento: due persone che modificano campi diversi non si sovrascrivono.
create or replace function public.doc_update(p_col text, p_id text, p_data jsonb) returns void
language plpgsql as $$
begin
  update public.docs
     set data = public.jsonb_merge_deep(data, p_data),
         date = coalesce(p_data ->> 'date', date),
         updated_at = now()
   where col = p_col and id = p_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end $$;

-- Sicurezza: solo gli utenti che hanno fatto l'accesso possono leggere e scrivere.
alter table public.docs enable row level security;
drop policy if exists "docs_select" on public.docs;
drop policy if exists "docs_insert" on public.docs;
drop policy if exists "docs_update" on public.docs;
create policy "docs_select" on public.docs for select to authenticated using (true);
create policy "docs_insert" on public.docs for insert to authenticated with check (true);
create policy "docs_update" on public.docs for update to authenticated using (true) with check (true);

-- Aggiornamenti in tempo reale tra colleghi.
alter publication supabase_realtime add table public.docs;
