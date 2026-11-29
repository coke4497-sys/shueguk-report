-- 097: wkly shueguk — 주간 학습지 한 호 (2026-11-29 원장님 "슈핏과 H WORK 출제를 이용한 주간 학습지 wkly shueguk").
-- 한 행 = 학년·연도의 한 호. 칸(slots) = 문학 수업교재 · 독서 수업교재 · DAY01~07 — 칸마다 저장한 Shuefit 문제지와 어휘 주차를 담는다.
--   slots = [{key:'d3', label:'DAY03 문학 + 독서', items:[{kind:'r', subject:'문학', paper:12, title:'…'} | {kind:'g', paper:25, title:'…'}
--                                                       | {kind:'v', code:'h1', week:3, mode:'test'|'study', title:'고1 3주차 어휘'}]}]
--   hw    = {d3:{teacher, code, n, at}} — DAY마다 낸 H WORK 과제 하나(과제 이름 'wkly shueguk 고1 3호 · DAY03').
-- 문항 원문은 Shuefit 표(reading_items·gbank_items)와 어휘 자료(shueguk-voca data)에 그대로 있고, 출제할 때 hwork_src_items 로 옮긴다(068 길).
-- 교사 전용(045 규칙 — authenticated 전체 허용), 공개 키 차단, 시트 사본 없음, 090 누가 기록. 다시 실행해도 안전하다.

create table if not exists public.wkly_issues (
  id bigint generated always as identity primary key,
  year int not null check (year between 2020 and 2100),
  grade text not null check (grade in ('중1','중2','중3','고1','고2','고3')),
  no int not null check (no between 1 and 99),
  week date,
  title text not null default '' check (char_length(title) <= 80),
  slots jsonb not null default '[]'::jsonb check (jsonb_typeof(slots) = 'array'),
  hw jsonb not null default '{}'::jsonb check (jsonb_typeof(hw) = 'object'),
  teacher text not null default '',
  print_date date,
  school text not null default '' check (char_length(school) <= 30),
  updated_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (year, grade, no)
);

drop trigger if exists wkly_issues_touch on public.wkly_issues;
create trigger wkly_issues_touch before update on public.wkly_issues
for each row execute function public.set_updated_at();

alter table public.wkly_issues enable row level security;
drop policy if exists teacher_all on public.wkly_issues;
create policy teacher_all on public.wkly_issues for all to authenticated using (true) with check (true);

revoke all privileges on public.wkly_issues from anon;
revoke all privileges on public.wkly_issues from authenticated;
grant select, insert, update, delete on public.wkly_issues to authenticated;
grant usage, select on sequence public.wkly_issues_id_seq to authenticated;

select private.audit_attach('wkly_issues');
