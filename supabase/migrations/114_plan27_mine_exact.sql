-- 114: plan27_mine — 이름이 정확히 같은 학생을 먼저 확정 (2026-12-16 Codex 검토)
--   110 은 같은 학교에 '김민서'·'김민서A'가 함께 재원이면 '김민서' 계획 줄에 둘이 이어진다고 세어 두 학생 모두 2027 시간표를 못 봤다.
--   계획 줄 이름이 내 이름과 정확히 같으면 정확히 같은 이름의 재원생만 센다(A를 붙이거나 떼는 대조는 그때 쓰지 않는다).
--   110 본문 그대로 + 그 한 줄. 110 을 다시 돌리면 그 뒤 114 도. 다시 실행해도 안전하다.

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
    -- 계획 이름이 내 이름과 정확히 같으면 정확히 같은 이름의 재원생만 센다('김민서'·'김민서A'가 함께 재원이어도 각자 자기 줄을 본다)
    select count(*) into n from public.students s
     where coalesce(s.enrolled, '') !~ '^(퇴원|n|no|off|x|중단|비재원|졸업)$' and private.plan27_ok_(r, s)
       and (regexp_replace(r.student, '\s*\([^)]*\)\s*$', '') <> me.name or s.name = me.name);
    if n > 1 then continue; end if;
    select * into cfg from public.tt_plan_config where plan = v_plan;
    out := out || jsonb_build_object(v_plan, jsonb_build_object('ga', r.ga, 'na', r.na,
      'classes', (select coalesce(jsonb_agg(jsonb_build_object('id', c->>'id', 'part', c->>'part', 'day', c->>'day',
                    'start', c->>'start', 'end', c->>'end', 'center', c->>'center')), '[]'::jsonb)
                  from jsonb_array_elements(cfg.classes) c where c->>'id' in (r.ga, r.na))));
  end loop;
  return jsonb_build_object('ok', true, 'plans', out, 'from', '2026-12-14');
end $$;
