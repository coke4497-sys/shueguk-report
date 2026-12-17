-- 119 · H WORK 센터 학생 = 수업 장소로 (2026-12-17 원장님 "학생이 수업하는 장소를 보면 구분이 분명합니다")
--   118 은 학교(도래울)로 갈랐다 — 도래울중인데 화정센터에서 수업하는 학생(한준서·송민하·박수경)이 남주혜 담당이 되는 문제.
--   센터 학생 = tt_classes('이 주만' w* 제외) 반 위치가 센터인 반의 명단에 있고, 학생정보에 이름이 꼭 같은 한 명이 있으며
--   그 학교가 제출 학교와 같은 학생(학교가 다른 학생은 잇지 않는다). 센터 학생은 그 센터 담당만(원장님은 과제 출제자라 그대로 받음).
--   H WORK hw-teacher.js CENTER · tools/hwork_qa_draft.py CENTER_TEACHERS 와 세 벌 — 고치면 함께. 118 을 다시 돌리면 119 도.
create or replace function private.hwork_nm_(n text) returns text
language sql immutable as $$ select regexp_replace(regexp_replace(coalesce(n, ''), '\(.*?\)', '', 'g'), '\s', '', 'g') $$;
create or replace function private.hwork_sch_(x text) returns text
language sql immutable as $$ select regexp_replace(regexp_replace(regexp_replace(coalesce(x, ''), '\s', '', 'g'), '고등학교$', '고'), '중학교$', '중') $$;
-- 매개변수 이름은 p_ — students 의 열 이름(school)과 겹치면 열로 읽힌다.
create or replace function private.hwork_center_teachers_(p_nm text, p_school text) returns text[]
language sql stable security definer set search_path to 'public' as $$
  select coalesce(array_agg(distinct tch), array[]::text[]) from (
    select unnest(case c.location when '도래울센터' then array['남주혜'] else array[]::text[] end) tch
      from tt_classes c
     where c.location in ('도래울센터') and c.class_id not like 'w%'
       and exists (select 1 from regexp_split_to_table(coalesce(c.roster, ''), '\s+') tk
                    where private.hwork_nm_(tk) <> '' and private.hwork_nm_(tk) = private.hwork_nm_(p_nm))
       and (select count(*) from students st where private.hwork_nm_(st.name) = private.hwork_nm_(p_nm)) = 1
       and exists (select 1 from students st where private.hwork_nm_(st.name) = private.hwork_nm_(p_nm)
                    and private.hwork_sch_(st.school) = private.hwork_sch_(p_school))
  ) z
$$;
create or replace function private.hwork_grade_teachers_(p_g text, p_ts text, p_school text, p_nm text) returns text[]
language sql stable security definer set search_path to 'public' as $$
  select case when cardinality(private.hwork_center_teachers_(p_nm, p_school)) > 0
              then private.hwork_center_teachers_(p_nm, p_school)      -- 센터 학생은 그 센터 담당만
              else private.hwork_grade_teachers_(p_g, p_ts) end
$$;
drop function if exists private.hwork_grade_teachers_(text, text, text);
revoke all on function private.hwork_nm_(text) from public, anon, authenticated;
revoke all on function private.hwork_sch_(text) from public, anon, authenticated;
revoke all on function private.hwork_center_teachers_(text, text) from public, anon, authenticated;
revoke all on function private.hwork_grade_teachers_(text, text, text, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.hwork_qa_to_task_()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s public.hwork_submissions; ref text; who record; txt text; n int := 0;
begin
  ref := 'hw:' || new.sub_id || ':' || new.q;
  if new.who = '선생님' then
    update msg_tasks set status = '완료', done_by_name = left(coalesce(nullif(new.name,''), '선생님'), 40), done_at = now(),
                         hand_push = null, updated_at = now()
     where hw_ref = ref and status = '대기';
    return new;
  end if;
  select * into s from hwork_submissions where id = new.sub_id;
  if s.id is null then return new; end if;
  txt := hwork_qa_task_text_(s, new.q, new.body);
  for who in
    select t.user_id, t.display_name from teacher_accounts t
     where t.active and (btrim(t.display_name) = btrim(coalesce(s.teacher,''))
                         or btrim(t.display_name) = any (private.hwork_grade_teachers_(s.grade, s.ts, s.school, s.name)))
  loop n := n + 1;
    update msg_tasks set text = txt, hand_push = who.user_id, hand_by = who.user_id, seen_at = null, updated_at = now()
     where hw_ref = ref and status = '대기' and assignee = who.user_id;
    if not found then
      insert into msg_tasks (message_id, assignee, assignee_name, requester, requester_name, text, hand_push, hand_by, hw_ref)
      values (null, who.user_id, who.display_name, who.user_id, 'H WORK 질문', txt, who.user_id, who.user_id, ref);
    end if;
  end loop;
  if n = 0 then
    for who in select t.user_id, t.display_name from teacher_accounts t where t.active and t.role = 'admin' loop
      update msg_tasks set text = txt, hand_push = who.user_id, hand_by = who.user_id, seen_at = null, updated_at = now()
       where hw_ref = ref and status = '대기' and assignee = who.user_id;
      if not found then
        insert into msg_tasks (message_id, assignee, assignee_name, requester, requester_name, text, hand_push, hand_by, hw_ref)
        values (null, who.user_id, who.display_name, who.user_id, 'H WORK 질문', txt, who.user_id, who.user_id, ref);
      end if;
    end loop;
  end if;
  return new;
end $function$;
