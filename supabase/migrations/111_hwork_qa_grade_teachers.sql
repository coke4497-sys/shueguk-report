-- 111 · H WORK 학생 질문 → 그 학생 학년 담당 선생님에게도 슈톡 업무 카드 (2026-12-16 원장님 "학생의 h work는 각 학년 담당 선생님께 보이도록")
--   072 hwork_qa_to_task_ 본문 + 학년 담당 선생님. 과제를 낸 선생님(s.teacher) 카드는 그대로 두고, 그 학생 학년(2027 학년도 기준)의
--   담당 선생님 카드에도 같은 할 일 한 줄(hw_ref 같음)을 올린다. 답장하면 072 첫 갈래가 hw_ref 의 모든 할 일을 완료로 바꾸고,
--   hwork_qa_post 의 push 는 hw_ref 의 모든 할 일 번호를 돌려주므로 휴대폰 알림도 모두에게 간다.
--   학년 담당 표 = H WORK 저장소 hw-teacher.js WKLY_GRADE 와 같은 값(두 벌 — 고치면 함께).
--   학생 학년: 제출의 grade('고2') — 학원 학년도가 2026-12-14 에 바뀌었으므로 그 전 제출은 한 학년 올려 본다.
--   다시 돌려도 안전(create or replace).

create or replace function private.hwork_grade_key_(g text, ts text) returns text
language plpgsql immutable as $$
declare x text := regexp_replace(coalesce(g,''), '\s', '', 'g'); m text[]; k text;
        lad text[] := array['초4','초5','초6','중1','중2','중3','고1','고2','고3']; i int;
begin
  m := regexp_match(x, '(초|중|고)[등학교]*([0-9])');
  if m is null then return ''; end if;
  k := m[1] || m[2];
  if x ~ '^[0-9]{4}' then return k; end if;                       -- '2027 고등 1학년' — 학년도가 붙은 값
  if ts is not null and left(ts, 10) < '2026-12-14' then          -- 학년도가 바뀌기 전 제출 — 한 학년 올림
    i := array_position(lad, k);
    if i is null or i >= array_length(lad, 1) then return ''; end if;
    return lad[i + 1];
  end if;
  return k;
end $$;

create or replace function private.hwork_grade_teachers_(g text, ts text) returns text[]
language sql immutable as $$
  select case private.hwork_grade_key_(g, ts)
    when '고3' then array['이수경','배선주','우현정']
    when '고2' then array['김현지','김덕기','이한슬','남주혜']
    when '고1' then array['김지원','이승연','김사명','남주혜']
    when '중3' then array['이은지','박예솔']
    else array[]::text[] end
$$;

create or replace function public.hwork_qa_to_task_()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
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
                         or btrim(t.display_name) = any (private.hwork_grade_teachers_(s.grade, s.ts)))   -- 학년 담당 (111)
  loop n := n + 1;
    update msg_tasks set text = txt, hand_push = who.user_id, hand_by = who.user_id, seen_at = null, updated_at = now()
     where hw_ref = ref and status = '대기' and assignee = who.user_id;
    if not found then
      insert into msg_tasks (message_id, assignee, assignee_name, requester, requester_name, text, hand_push, hand_by, hw_ref)
      values (null, who.user_id, who.display_name, who.user_id, 'H WORK 질문', txt, who.user_id, who.user_id, ref);
    end if;
  end loop;
  if n = 0 then   -- 담당 이름이 계정과 다르면(묶음 이름 등) 원장님께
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

revoke all on function private.hwork_grade_key_(text, text) from public, anon, authenticated;
revoke all on function private.hwork_grade_teachers_(text, text) from public, anon, authenticated;
