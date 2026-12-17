-- ============================================================
-- 116: H WORK 과제 댓글 (2026-12-16 원장님 "오답중인 학생에게 DM보내기를 하고 싶어요" → "과제 댓글 달기 방식으로 소통")
--   문항 대화(hwork_qa)에 문항 번호 '0' = 과제 전체에 다는 댓글을 둔다. 표·권한은 그대로(q 제약 '^\d{1,3}$' 이 이미 '0'을 받는다).
--   · hwork_qa_post — 072 본문 그대로 + q '0'(과제 댓글)도 받는다(학생 답 칸 mine 은 빈 값).
--   · hwork_qa_task_text_ — 072 본문 그대로 + q '0'이면 '[H WORK 과제 댓글] … 과제 댓글'(슈톡 업무 카드 글).
--   선생님 댓글은 교사 계정이 hwork_qa 에 직접 넣는다(who '선생님', q '0' — 답장과 같은 길, 072 트리거가 그 hw_ref 할 일을 완료로).
-- 다시 실행해도 안전하다. 072 를 다시 돌리면 그 뒤 116 도 다시 돌릴 것.
-- ============================================================

create or replace function public.hwork_qa_post(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.hwork_submissions; q text := btrim(coalesce(p->>'q','')); txt text := btrim(coalesce(p->>'text',''));
        n int; v_id bigint;
begin
  s := hwork_row_(p);
  if s.id is null then return jsonb_build_object('ok', false, 'error', '제출 기록을 찾을 수 없습니다.'); end if;
  if q <> '0' and not (s.detail ? q) then return jsonb_build_object('ok', false, 'error', '없는 문항입니다.', 'reason', 'q'); end if;
  if txt = '' then return jsonb_build_object('ok', false, 'error', '질문을 적어 주세요.', 'reason', 'text'); end if;
  if char_length(txt) > 1000 then return jsonb_build_object('ok', false, 'error', '1000자까지 적을 수 있어요.', 'reason', 'long'); end if;
  select count(*) into n from hwork_qa where sub_id = s.id and who = '학생';
  if n >= 200 then return jsonb_build_object('ok', false, 'error', '질문을 더 남길 수 없습니다. 선생님께 직접 여쭤 주세요.', 'reason', 'many'); end if;
  insert into hwork_qa (sub_id, q, who, name, body, mine)
  values (s.id, q, '학생', s.name, txt, case when q = '0' then '' else hwork_qa_mine_(s, q) end) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'msgs', hwork_qa_rows_(s.id),
    'push', (select coalesce(jsonb_agg(t.id), '[]'::jsonb) from msg_tasks t where t.hw_ref = 'hw:' || s.id || ':' || q and t.hand_push is not null));
end $$;

create or replace function public.hwork_qa_task_text_(s public.hwork_submissions, q text, body text)
returns text language sql immutable set search_path = public as $$
  select left(
    case when q = '0' then '[H WORK 과제 댓글] ' else '[H WORK 질문] ' end
      || coalesce(s.name,'') || '(' || btrim(coalesce(s.school,'') || ' ' || coalesce(s.grade,'')) || ') · '
      || left(regexp_replace(regexp_replace(coalesce(s.code,''), '^SHUEGUK REAL 내신 기출\s*', ''), '^\[[^\]]+\]\s*', ''), 70)
      || case when q = '0' then ' 과제 댓글' else ' ' || q || '번' end
      || chr(10) || left(regexp_replace(btrim(coalesce(body,'')), '\s+', ' ', 'g'), 110)
      || chr(10) || 'https://coke4497-sys.github.io/shueguk-h-work/hwork_result.html?sid=' || s.id || '&q=' || q,
    300);
$$;

revoke all on function public.hwork_qa_task_text_(public.hwork_submissions, text, text) from public;
revoke all on function public.hwork_qa_post(jsonb) from public;
grant execute on function public.hwork_qa_post(jsonb) to anon, authenticated;
