-- 110: 학생 페이지 — 2027 시간표(12/14 개편 계획) 미리 보기 (2026-12-12 원장님 "슈퍼스타 페이지 학생 시간표에 2027 시간표로" + "신입생도 동일하게")
-- 허브 「2027 전체 시간표 계획」(tt_plan_config·tt_plan_students, plan '27전체-정규'·'27전체-내신')에서 내 반만 돌려준다.
-- 학생 확인은 031 review_me_(접근코드 key 또는 학생ID student).
-- 계획 줄 잇기:
--   이름 = 정확히 → 끝 A 붙여서 → 끝 A 떼고. 계획 이름 끝의 '(…)' 메모는 떼되, 등록 전 표기(입학·예비·미정·입테·상담·체험)는 잇지 않는다.
--   학교 = 같거나 한쪽이 비었거나, 고1로 올라가는 학생(2026 중등 3학년·2027 고등 1학년, 지금 학교가 '…중')의 계획 학교가 '…고'일 때만
--          (예비 고1 계획에는 진학할 고등학교가 적혀 있다 — 신입생 포함).
--   같은 조건으로 이 계획 줄에 이어지는 재원생이 둘 이상이면(동명이인) 잇지 않는다 — 학교가 다른 학생 데이터를 잇지 않기 위해.
-- 반 정보는 내 반(ga·na)만 — 다른 학생 이름은 내보내지 않는다.

create or replace function private.plan27_ok_(r public.tt_plan_students, s public.students)
returns boolean language sql immutable set search_path = public as $$
  select s.name <> ''
     and not (r.student ~ '\(([^)]*(입학|예비|미정|입테|상담|체험)[^)]*)\)\s*$')
     and regexp_replace(r.student, '\s*\([^)]*\)\s*$', '') in (s.name, s.name || 'A', regexp_replace(s.name, 'A$', ''))
     and ( r.school = '' or coalesce(s.school, '') = '' or r.school = s.school
        or (r.school ~ '고$' and coalesce(s.school, '') ~ '중'
            and coalesce(s.grade, '') ~ '(2026 중등 3학년|2027 고등 1학년)') )
$$;

create or replace function public.plan27_mine(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me public.students%rowtype;
        v_plan text; r public.tt_plan_students%rowtype; cfg public.tt_plan_config%rowtype;
        out jsonb := '{}'::jsonb; n int;
begin
  me := public.review_me_(p);
  if me.id is null then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  foreach v_plan in array array['27전체-정규', '27전체-내신'] loop
    r := null;
    select x.* into r from public.tt_plan_students x
     where x.plan = v_plan and not x.excluded and private.plan27_ok_(x, me)
     order by (x.student = me.name) desc, (x.school = coalesce(me.school, '')) desc, (x.student = me.name || 'A') desc, x.id
     limit 1;
    if r.id is null then continue; end if;
    select count(*) into n from public.students s
     where coalesce(s.enrolled, '') !~ '^(퇴원|n|no|off|x|중단|비재원|졸업)$' and private.plan27_ok_(r, s);
    if n > 1 then continue; end if;
    select * into cfg from public.tt_plan_config where plan = v_plan;
    out := out || jsonb_build_object(v_plan, jsonb_build_object('ga', r.ga, 'na', r.na,
      'classes', (select coalesce(jsonb_agg(jsonb_build_object('id', c->>'id', 'part', c->>'part', 'day', c->>'day',
                    'start', c->>'start', 'end', c->>'end', 'center', c->>'center')), '[]'::jsonb)
                  from jsonb_array_elements(cfg.classes) c where c->>'id' in (r.ga, r.na))));
  end loop;
  return jsonb_build_object('ok', true, 'plans', out, 'from', '2026-12-14');
end $$;

revoke all on function private.plan27_ok_(public.tt_plan_students, public.students) from public, anon, authenticated;
revoke all on function public.plan27_mine(jsonb) from public;
grant execute on function public.plan27_mine(jsonb) to anon, authenticated;
