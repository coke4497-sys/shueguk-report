-- ============================================================
-- 100 오답각인 리포트 (2026-12-05 원장님 "무원고2, 화정고2, 화수고2 슈 반 친구들의 오답각인 리포트 — 단원별 수행률, 오답률,
--     꼭 복습할 개념, 단원별 기억할 OX 15문항씩. 오류 문항 빼고" → "슈스 페이지 수업 리포트에 2학년 2학기 기말고사 오답각인 리포트로")
--   · 리포트 묶음(set_key '26-2-기말-고2') 하나에 세 종류 줄:
--       content — 단원별 꼭 복습할 개념·OX 15(모든 반 공통, data = {title, units:{단원:{concepts[], ox[[문장,O|X,해설]]}}})
--       class   — 반마다 한 줄(cls '무원고2' 등, data = {units[], tops:{단원:[{src,stem,w,n}]}} — 학생 이름 없음)
--       student — 학생마다 한 줄(student_code = students.code, data = {name, cls, at, units:{단원:{asg,sub,n,w,fixT,fixD}},
--                 wrong:{단원:[{src,q,done}]}})
--   · 학생 수치는 학생 개인 자료라 저장소에 두지 않고 이 표에만. 학생은 함수 imprint_list(p {key|student})로 자기 줄 +
--     그 묶음의 content + 자기 반 class 줄만 읽는다. 넣기·고치기는 교사(authenticated) — tools/imprint_load.py.
-- ============================================================

create table if not exists public.imprint_reports (
  key          text primary key check (key ~ '^[^\s]{3,120}$'),
  set_key      text not null check (btrim(set_key) <> ''),
  kind         text not null check (kind in ('content','class','student')),
  cls          text not null default '',
  student_code text not null default '',
  data         jsonb not null default '{}'::jsonb,
  visible      boolean not null default true,
  ord          int not null default 0,
  updated_by   text not null default '',
  updated_at   timestamptz not null default now()
);
create index if not exists imprint_reports_code on public.imprint_reports (student_code) where kind = 'student';

alter table public.imprint_reports enable row level security;
drop policy if exists teacher_all on public.imprint_reports;
create policy teacher_all on public.imprint_reports for all to authenticated using (true) with check (true);
revoke all privileges on public.imprint_reports from anon;
revoke all privileges on public.imprint_reports from authenticated;
grant select, insert, update, delete on public.imprint_reports to authenticated;

-- 학생: 내 student 줄(보이는 것) + 그 묶음의 content + 내 반 class 줄. 학생 확인은 031 review_me_.
create or replace function public.imprint_list(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me public.students%rowtype;
begin
  me := public.review_me_(p);
  if me.id is null or btrim(coalesce(me.code,'')) = '' then
    return jsonb_build_object('ok', false, 'error', 'no_student');
  end if;
  return jsonb_build_object('ok', true, 'items', (
    select coalesce(jsonb_agg(jsonb_build_object('set', r.set_key, 'kind', r.kind, 'cls', r.cls, 'data', r.data, 'at', r.updated_at)
                              order by r.ord, r.set_key, r.kind), '[]'::jsonb)
      from public.imprint_reports r
     where r.visible and (
           (r.kind = 'student' and r.student_code = me.code)
        or exists (select 1 from public.imprint_reports s
                    where s.kind = 'student' and s.visible and s.student_code = me.code and s.set_key = r.set_key
                      and (r.kind = 'content' or (r.kind = 'class' and r.cls = s.cls))))));
end $$;

revoke all on function public.imprint_list(jsonb) from public;
grant execute on function public.imprint_list(jsonb) to anon, authenticated;

do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'private' and p.proname = 'audit_attach') then
    perform private.audit_attach('imprint_reports');
  end if;
end $$;
