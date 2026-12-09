-- סקילים של Claude שהוזכרו בסרטונים ובקישורים בספרייה
-- skills: כרטיס אחד לכל סקיל (גם אם הוזכר בכמה סרטונים)
-- skill_mentions: איפה הסקיל הוזכר, ומה היוצר אמר או הראה עליו

create table if not exists public.skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  -- official = סקיל רשמי של Anthropic, capability = קלוד כבר עושה את זה בלי סקיל,
  -- custom = סקיל אישי של היוצר שאפשר לבנות דומה, unknown = עוד לא נבדק או אין מספיק מידע
  kind text not null default 'unknown' check (kind in ('official', 'capability', 'custom', 'unknown')),
  what_it_does text not null default '' check (char_length(what_it_does) <= 3000),
  explanation text not null default '' check (char_length(explanation) <= 6000),
  how_it_helps text not null default '' check (char_length(how_it_helps) <= 3000),
  how_to_get text not null default '' check (char_length(how_to_get) <= 3000),
  source_url text check (source_url is null or char_length(source_url) <= 1000),
  draft_skill_md text check (draft_skill_md is null or char_length(draft_skill_md) <= 20000),
  -- clear = נאמר ברור בסרטון, guess = רק השם הוזכר וההסבר הוא ניחוש מושכל
  confidence text not null default 'guess' check (confidence in ('clear', 'guess')),
  check_state text not null default 'pending' check (check_state in ('pending', 'done', 'failed')),
  my_state text not null default 'new' check (my_state in ('new', 'installed', 'not_relevant')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- אותו סקיל לא נכנס פעמיים (בלי הבדל בין אותיות גדולות וקטנות)
create unique index if not exists skills_user_name_idx on public.skills (user_id, lower(name));

create table if not exists public.skill_mentions (
  skill_id uuid not null references public.skills(id) on delete cascade,
  item_id uuid not null references public.library_items(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  what_shown text not null default '' check (char_length(what_shown) <= 3000),
  created_at timestamptz not null default now(),
  primary key (skill_id, item_id)
);

create index if not exists skill_mentions_item_idx on public.skill_mentions (item_id);
create index if not exists skill_mentions_user_idx on public.skill_mentions (user_id);

-- עדכון אוטומטי של updated_at (אותה פונקציה של הספרייה)
drop trigger if exists skills_touch on public.skills;
create trigger skills_touch
  before update on public.skills
  for each row execute function public.library_items_touch();

-- הרשאות ברמת שורה (Row Level Security): כל משתמש רואה רק את שלו
alter table public.skills enable row level security;
alter table public.skill_mentions enable row level security;
revoke all on public.skills from anon;
revoke all on public.skill_mentions from anon;

drop policy if exists skills_select on public.skills;
create policy skills_select on public.skills
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists skills_insert on public.skills;
create policy skills_insert on public.skills
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists skills_update on public.skills;
create policy skills_update on public.skills
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists skills_delete on public.skills;
create policy skills_delete on public.skills
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists skill_mentions_select on public.skill_mentions;
create policy skill_mentions_select on public.skill_mentions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists skill_mentions_insert on public.skill_mentions;
create policy skill_mentions_insert on public.skill_mentions
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists skill_mentions_update on public.skill_mentions;
create policy skill_mentions_update on public.skill_mentions
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists skill_mentions_delete on public.skill_mentions;
create policy skill_mentions_delete on public.skill_mentions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- בדיקת אבטחה לפני התקנה
alter table public.skills
  add column if not exists vet_state text not null default 'none' check (vet_state in ('none', 'pending', 'done', 'failed')),
  add column if not exists vet_verdict text check (vet_verdict is null or vet_verdict in ('safe', 'caution', 'danger')),
  add column if not exists vet_worth smallint check (vet_worth is null or vet_worth between 1 and 5),
  add column if not exists vet_report jsonb not null default '{}'::jsonb,
  add column if not exists vet_files jsonb,
  add column if not exists vetted_at timestamptz;
comment on column public.skills.vet_files is 'העותק המדויק של קבצי הסקיל שנבדקו, כדי שההורדה תכיל רק מה שנבדק';
