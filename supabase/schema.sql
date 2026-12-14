-- ספריית הידע שלי: מבנה הנתונים
-- רץ בתוך פרויקט העסק הקיים. לא נוגע בטבלאות אחרות.

-- 1. תוסף לטביעות משמעות (embeddings)
create extension if not exists vector with schema extensions;

-- 2. הטבלה
create table if not exists public.library_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('link', 'youtube', 'file')),
  url text,
  file_path text,
  file_type text,
  title text,
  summary text,
  tags jsonb not null default '[]'::jsonb,
  topic text,
  content_text text,
  note text,
  status text check (status in ('to_read', 'read', 'important')),
  ai_state text not null default 'pending' check (ai_state in ('pending', 'done', 'partial', 'failed')),
  embedding extensions.vector(768),
  search_text tsvector generated always as (
    to_tsvector('simple',
      coalesce(title, '') || ' ' ||
      coalesce(summary, '') || ' ' ||
      coalesce(tags::text, '') || ' ' ||
      coalesce(note, '') || ' ' ||
      coalesce(left(content_text, 20000), ''))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint library_items_url_unique unique (user_id, url),
  constraint library_items_has_source check (url is not null or file_path is not null)
);

comment on table public.library_items is 'ספריית הידע שלי: פריט אחד בכל שורה (קישור, סרטון או קובץ)';

-- 3. אינדקסים
create index if not exists library_items_user_created_idx on public.library_items (user_id, created_at desc);
create index if not exists library_items_search_idx on public.library_items using gin (search_text);
create index if not exists library_items_embedding_idx on public.library_items using hnsw (embedding extensions.vector_cosine_ops);

-- 4. עדכון אוטומטי של updated_at
create or replace function public.library_items_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists library_items_touch on public.library_items;
create trigger library_items_touch
  before update on public.library_items
  for each row execute function public.library_items_touch();

-- 5. הרשאות ברמת שורה (Row Level Security)
alter table public.library_items enable row level security;

revoke all on public.library_items from anon;

drop policy if exists library_items_select on public.library_items;
create policy library_items_select on public.library_items
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists library_items_insert on public.library_items;
create policy library_items_insert on public.library_items
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists library_items_update on public.library_items;
create policy library_items_update on public.library_items
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists library_items_delete on public.library_items;
create policy library_items_delete on public.library_items
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 6. חיפוש לפי משמעות
create or replace function public.match_library_items(query_embedding extensions.vector(768), match_count int default 20)
returns table (id uuid, title text, summary text, topic text, kind text, similarity float)
language sql
stable
security invoker
set search_path = ''
as $$
  select li.id, li.title, li.summary, li.topic, li.kind,
         1 - (li.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.library_items li
  where li.embedding is not null
  order by li.embedding operator(extensions.<=>) query_embedding
  limit least(match_count, 50);
$$;

revoke execute on function public.match_library_items(extensions.vector, int) from anon, public;
grant execute on function public.match_library_items(extensions.vector, int) to authenticated;

-- 7. תיקיית קבצים פרטית
insert into storage.buckets (id, name, public, file_size_limit)
values ('library-files', 'library-files', false, 20971520)
on conflict (id) do nothing;

drop policy if exists library_files_select on storage.objects;
create policy library_files_select on storage.objects
  for select to authenticated
  using (bucket_id = 'library-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists library_files_insert on storage.objects;
create policy library_files_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'library-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists library_files_delete on storage.objects;
create policy library_files_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'library-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 7. אהבתי: סימון פריט כדי לזכור לחזור אליו
alter table public.library_items add column if not exists favorite boolean not null default false;
create index if not exists library_items_user_favorite_idx on public.library_items (user_id, created_at desc) where favorite;

-- 8. אוספים: רשימות שהמשתמש בוחר בעצמו (הוחל במסד ב-14.12.2026, הגרסה המלאה עם ההרשאות במיגרציה "collections")
--    collections (id, user_id, name, created_at), collection_items (collection_id, item_id, user_id, created_at)
--    וגם skills.my_note: הערה אישית לסקיל בארגז הכלים
