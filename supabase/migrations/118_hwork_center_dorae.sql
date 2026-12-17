-- 118 · H WORK 도래울센터 = 남주혜 (2026-12-17 원장님 "도래울센터 학생만 남주혜선생님에게 뜨도록")
--   112 표에서 남주혜를 빼고, 학교가 도래울(도래울중·도래울고)인 중1~고2 학생은 남주혜 담당만 — 다른 학년 담당에게는 가지 않는다
--   (같은 날 원장님 "저를 제외하고 본인의 센터학생만 관리" — 원장님은 과제 출제자라 할 일이 그대로 간다).
--   H WORK hw-teacher.js CENTER · tools/hwork_qa_draft.py CENTER_TEACHERS 와 세 벌 — 고치면 함께.
--   hwork_qa_to_task_ 는 실제 DB 본문(111) 그대로 + 학년 담당 호출에 s.school 만 더했다.
create or replace function private.hwork_grade_teachers_(g text, ts text) returns text[]
language sql immutable as $$
  select case private.hwork_grade_key_(g, ts)
    when '고3' then array['이수경','배선주','우현정']
    when '고2' then array['김현지','김덕기','이한슬']
    when '고1' then array['김지원','이승연','김사명']
    when '중3' then array['이은지','박예솔']
    when '중2' then array['박예솔']
    when '중1' then array['박예솔']
    else array[]::text[] end
$$;
create or replace function private.hwork_grade_teachers_(g text, ts text, school text) returns text[]
language sql immutable as $$
  select case when regexp_replace(coalesce(school, ''), '\s', '', 'g') like '도래울%'
               and private.hwork_grade_key_(g, ts) in ('중1','중2','중3','고1','고2')
              then array['남주혜']                          -- 센터 학생은 그 센터 담당만(다른 학년 담당에게는 안 감)
              else private.hwork_grade_teachers_(g, ts) end
$$;
revoke all on function private.hwork_grade_teachers_(text, text) from public, anon, authenticated;
revoke all on function private.hwork_grade_teachers_(text, text, text) from public, anon, authenticated;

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
                         or btrim(t.display_name) = any (private.hwork_grade_teachers_(s.grade, s.ts, s.school)))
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
