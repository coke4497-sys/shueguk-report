-- 103 H WORK 검사 기록 — 사진 답안 문항의 맞힌 수·ABCF (2026-12-09 원장님 "맞힌 수를 검사 기록으로 남기고 백지 테스트 서술형은 ABCF로 채점")
--   · hwork_submissions.marks jsonb = {문항: {v:'47/54'|'A'|'B'|'C'|'F', by, at}} — 선생님이 채점 화면에서 정한다(클로슈 첨삭 초안이 값을 제안).
--   · hwork_qa_drafts.mark text — 클로슈가 제안한 값(사진 첨삭 초안). 학생에게는 선생님이 정한 marks 만 보인다.
--   · hwork_retry_state — 실제 DB 본문 그대로 + marks. (064·065·070·074·078·094 를 다시 돌리면 그 뒤 103 도.)
-- 다시 실행해도 안전하다.

alter table public.hwork_submissions add column if not exists marks jsonb not null default '{}'::jsonb;
alter table public.hwork_qa_drafts add column if not exists mark text not null default '' check (char_length(mark) <= 20);

CREATE OR REPLACE FUNCTION public.hwork_retry_state(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s public.hwork_submissions; v_done boolean;
begin
  s := hwork_row_(p);
  if s.id is null then return jsonb_build_object('ok', false, 'error', '제출 기록을 찾을 수 없습니다.'); end if;
  v_done := s.review_at is not null or hwork_fix_done_(s.detail, s.review) or s.check_done is not null;
  return jsonb_build_object('ok', true,
    'stage', case when s.review_at is not null or hwork_fix_done_(s.detail, s.review) then 'done' else 'fix' end,
    'teacher', s.teacher, 'code', s.code, 'name', s.name, 'ts', s.ts,
    'got', s.got, 'total', s.total,
    'detail', hwork_hide_wrong_(s.detail),
    'review', s.review, 'answers', hwork_cleared_ans_(s.detail, s.review),
    'all_ans', case when v_done then (select coalesce(jsonb_object_agg(k, coalesce(v->>'ans','')), '{}'::jsonb)
                                        from jsonb_each(coalesce(s.detail,'{}'::jsonb)) e(k, v)) end,
    'reply', (select coalesce(jsonb_object_agg(e.k, e.v || jsonb_build_object('files', hwork_reply_files_(s.id, e.k))), '{}'::jsonb)
                from jsonb_each(coalesce(s.reply, '{}'::jsonb)) e(k, v)),
    'checked', coalesce(s.checked, '{}'::jsonb), 'check_done', s.check_done, 'check_seen_at', s.check_seen_at,
    'time', s.timelog, 'away_n', s.away_n, 'away_sec', s.away_sec, 'marks', coalesce(s.marks, '{}'::jsonb));
end $function$;
