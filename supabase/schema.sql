-- ============================================================================
-- Japan Daily Reader (日本視角・每日新聞日文精讀系統)
-- Supabase PostgreSQL Schema + Auth + Row Level Security (RLS)
--
-- 使用方式：
-- 1. 在 Supabase Dashboard 開啟 SQL Editor
-- 2. 貼上整份檔案內容並點擊 Run
-- 3. 在 Authentication -> Providers 確認已啟用 Email Auth
-- 4. 在網站「系統設定」頁填入 Project URL 與 Publishable / Anon Key 即可跨裝置雙向同步
-- ============================================================================

-- 共用 updated_at 自動更新觸發函式
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. 使用者學習設定與連續天數檔案 (user_learning_profiles)
-- ----------------------------------------------------------------------------
create table if not exists public.user_learning_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb,
  streak_current integer not null default 0 check (streak_current >= 0),
  streak_longest integer not null default 0 check (streak_longest >= 0),
  last_study_date date,
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.user_learning_profiles enable row level security;

drop policy if exists "profiles_select_own" on public.user_learning_profiles;
create policy "profiles_select_own"
  on public.user_learning_profiles for select
  using (auth.uid() = user_id);

drop policy if exists "profiles_insert_own" on public.user_learning_profiles;
create policy "profiles_insert_own"
  on public.user_learning_profiles for insert
  with check (auth.uid() = user_id);

drop policy if exists "profiles_update_own" on public.user_learning_profiles;
create policy "profiles_update_own"
  on public.user_learning_profiles for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "profiles_delete_own" on public.user_learning_profiles;
create policy "profiles_delete_own"
  on public.user_learning_profiles for delete
  using (auth.uid() = user_id);

drop trigger if exists trg_profiles_updated_at on public.user_learning_profiles;
create trigger trg_profiles_updated_at
  before update on public.user_learning_profiles
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. 每日晨報閱讀狀態、畫重點與本篇筆記 (user_article_states)
-- ----------------------------------------------------------------------------
create table if not exists public.user_article_states (
  user_id uuid not null references auth.users (id) on delete cascade,
  edition_id text not null,
  is_read boolean not null default false,
  read_at timestamptz,
  is_bookmarked boolean not null default false,
  highlights jsonb not null default '[]'::jsonb,
  reading_note text not null default '',
  note_tags text[] not null default '{}'::text[],
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, edition_id)
);

create index if not exists idx_user_article_states_updated
  on public.user_article_states (user_id, updated_at desc);

alter table public.user_article_states enable row level security;

drop policy if exists "article_states_select_own" on public.user_article_states;
create policy "article_states_select_own"
  on public.user_article_states for select
  using (auth.uid() = user_id);

drop policy if exists "article_states_insert_own" on public.user_article_states;
create policy "article_states_insert_own"
  on public.user_article_states for insert
  with check (auth.uid() = user_id);

drop policy if exists "article_states_update_own" on public.user_article_states;
create policy "article_states_update_own"
  on public.user_article_states for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "article_states_delete_own" on public.user_article_states;
create policy "article_states_delete_own"
  on public.user_article_states for delete
  using (auth.uid() = user_id);

drop trigger if exists trg_article_states_updated_at on public.user_article_states;
create trigger trg_article_states_updated_at
  before update on public.user_article_states
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. 我的單字與 SRS 進度 (user_vocabulary)
-- ----------------------------------------------------------------------------
create table if not exists public.user_vocabulary (
  user_id uuid not null references auth.users (id) on delete cascade,
  word_key text not null,
  is_custom boolean not null default false,
  custom_data jsonb,
  is_bookmarked boolean not null default false,
  mastery_level smallint not null default 1 check (mastery_level between 1 and 5),
  note text not null default '',
  srs_step smallint not null default 0 check (srs_step between 0 and 5),
  srs_interval_days integer not null default 1 check (srs_interval_days >= 1),
  srs_due_date date not null default current_date,
  srs_review_count integer not null default 0 check (srs_review_count >= 0),
  srs_lapse_count integer not null default 0 check (srs_lapse_count >= 0),
  srs_last_reviewed_at timestamptz,
  deleted_at timestamptz,
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, word_key)
);

create index if not exists idx_user_vocabulary_due
  on public.user_vocabulary (user_id, srs_due_date);

alter table public.user_vocabulary enable row level security;

drop policy if exists "vocabulary_select_own" on public.user_vocabulary;
create policy "vocabulary_select_own"
  on public.user_vocabulary for select
  using (auth.uid() = user_id);

drop policy if exists "vocabulary_insert_own" on public.user_vocabulary;
create policy "vocabulary_insert_own"
  on public.user_vocabulary for insert
  with check (auth.uid() = user_id);

drop policy if exists "vocabulary_update_own" on public.user_vocabulary;
create policy "vocabulary_update_own"
  on public.user_vocabulary for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "vocabulary_delete_own" on public.user_vocabulary;
create policy "vocabulary_delete_own"
  on public.user_vocabulary for delete
  using (auth.uid() = user_id);

drop trigger if exists trg_vocabulary_updated_at on public.user_vocabulary;
create trigger trg_vocabulary_updated_at
  before update on public.user_vocabulary
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. 我的文法與 SRS 進度 (user_grammar)
-- ----------------------------------------------------------------------------
create table if not exists public.user_grammar (
  user_id uuid not null references auth.users (id) on delete cascade,
  grammar_key text not null,
  is_custom boolean not null default false,
  custom_data jsonb,
  is_bookmarked boolean not null default false,
  mastery_level smallint not null default 1 check (mastery_level between 1 and 5),
  note text not null default '',
  srs_step smallint not null default 0 check (srs_step between 0 and 5),
  srs_interval_days integer not null default 1 check (srs_interval_days >= 1),
  srs_due_date date not null default current_date,
  srs_review_count integer not null default 0 check (srs_review_count >= 0),
  srs_lapse_count integer not null default 0 check (srs_lapse_count >= 0),
  srs_last_reviewed_at timestamptz,
  deleted_at timestamptz,
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, grammar_key)
);

create index if not exists idx_user_grammar_due
  on public.user_grammar (user_id, srs_due_date);

alter table public.user_grammar enable row level security;

drop policy if exists "grammar_select_own" on public.user_grammar;
create policy "grammar_select_own"
  on public.user_grammar for select
  using (auth.uid() = user_id);

drop policy if exists "grammar_insert_own" on public.user_grammar;
create policy "grammar_insert_own"
  on public.user_grammar for insert
  with check (auth.uid() = user_id);

drop policy if exists "grammar_update_own" on public.user_grammar;
create policy "grammar_update_own"
  on public.user_grammar for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "grammar_delete_own" on public.user_grammar;
create policy "grammar_delete_own"
  on public.user_grammar for delete
  using (auth.uid() = user_id);

drop trigger if exists trg_grammar_updated_at on public.user_grammar;
create trigger trg_grammar_updated_at
  before update on public.user_grammar
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. 我的筆記集中管理 (user_notes)
-- ----------------------------------------------------------------------------
create table if not exists public.user_notes (
  user_id uuid not null references auth.users (id) on delete cascade,
  note_id text not null,
  edition_id text,
  source_type text not null default 'free' check (source_type in ('article', 'highlight', 'vocab', 'grammar', 'free')),
  title text not null default '',
  quote_text text not null default '',
  content text not null default '',
  tags text[] not null default '{}'::text[],
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz,
  primary key (user_id, note_id)
);

create index if not exists idx_user_notes_updated
  on public.user_notes (user_id, updated_at desc);

alter table public.user_notes enable row level security;

drop policy if exists "notes_select_own" on public.user_notes;
create policy "notes_select_own"
  on public.user_notes for select
  using (auth.uid() = user_id);

drop policy if exists "notes_insert_own" on public.user_notes;
create policy "notes_insert_own"
  on public.user_notes for insert
  with check (auth.uid() = user_id);

drop policy if exists "notes_update_own" on public.user_notes;
create policy "notes_update_own"
  on public.user_notes for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "notes_delete_own" on public.user_notes;
create policy "notes_delete_own"
  on public.user_notes for delete
  using (auth.uid() = user_id);

drop trigger if exists trg_notes_updated_at on public.user_notes;
create trigger trg_notes_updated_at
  before update on public.user_notes
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. 每日學習與複習紀錄 (user_review_logs)
-- ----------------------------------------------------------------------------
create table if not exists public.user_review_logs (
  user_id uuid not null references auth.users (id) on delete cascade,
  log_date date not null,
  read_count integer not null default 0 check (read_count >= 0),
  review_count integer not null default 0 check (review_count >= 0),
  correct_count integer not null default 0 check (correct_count >= 0),
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, log_date)
);

alter table public.user_review_logs enable row level security;

drop policy if exists "review_logs_select_own" on public.user_review_logs;
create policy "review_logs_select_own"
  on public.user_review_logs for select
  using (auth.uid() = user_id);

drop policy if exists "review_logs_insert_own" on public.user_review_logs;
create policy "review_logs_insert_own"
  on public.user_review_logs for insert
  with check (auth.uid() = user_id);

drop policy if exists "review_logs_update_own" on public.user_review_logs;
create policy "review_logs_update_own"
  on public.user_review_logs for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "review_logs_delete_own" on public.user_review_logs;
create policy "review_logs_delete_own"
  on public.user_review_logs for delete
  using (auth.uid() = user_id);

drop trigger if exists trg_review_logs_updated_at on public.user_review_logs;
create trigger trg_review_logs_updated_at
  before update on public.user_review_logs
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. 角色權限最小化（僅允許已登入使用者經 RLS 存取，撤銷未登入 anon 存取）
-- ----------------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select, insert, update, delete on table
  public.user_learning_profiles,
  public.user_article_states,
  public.user_vocabulary,
  public.user_grammar,
  public.user_notes,
  public.user_review_logs
to authenticated;

revoke all on table
  public.user_learning_profiles,
  public.user_article_states,
  public.user_vocabulary,
  public.user_grammar,
  public.user_notes,
  public.user_review_logs
from anon;

