-- 113 H WORK Codex 검토 반영 (2026-12-16) — ① 모두 고르기 문항의 detail 에 multi ② 사진 올리기 잠금
--   · hwork_fix 는 저장된 detail 의 multi 를 보고 엄격 채점(hwork_multi_ok_)을 고른다. 102 의 hwork_grade_ 가
--     detail 에 multi 를 넣지 않아, 오답하기에서는 정답보다 더 고른 답도 정답으로 처리됐다.
--   · hwork_grade_ = 102 본문 그대로 + detail 에 multi 한 칸. 이미 낸 제출은 바뀌지 않는다(새 제출부터).
-- 다시 실행해도 안전하다. 102(hwork_grade_)·100(hwork_photo_put)을 다시 돌리면 그 뒤 113 도.

CREATE OR REPLACE FUNCTION public.hwork_grade_(data jsonb, answers jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
declare cnt int := case when coalesce(data->>'count','') ~ '^\d+$' then (data->>'count')::int else 0 end;
        got int := 0; graded int := 0; detail jsonb := '{}'::jsonb;
        q int; item jsonb; mine text; ok boolean;
begin
  for q in 1..cnt loop
    item := coalesce(data->'items'->(q::text), '{}'::jsonb);
    mine := coalesce(answers->>(q::text), '');
    if item->>'type' = 'essay' then
      ok := null;                                                  -- 채점 안 함 (예시 답과 비교)
    elsif coalesce(item->>'ans','') = '*' then
      ok := true;                                                  -- 정답 없는 문항 = 모두 정답 (067)
    elsif item->>'type' = 'text' and item->>'multi' = 'true' then
      ok := hwork_multi_ok_(mine, item->>'ans');                  -- 모두 고르기 — 고른 말이 정답과 꼭 같아야 (102)
    elsif item->>'type' = 'text' then
      ok := hwork_text_ok_(mine, item->>'ans');
    else
      ok := hwork_ans_ok_(mine, item->>'ans');                    -- choice5 · ox 공통 (복수 정답 '3,4' 포함)
    end if;
    if ok is not null then graded := graded + 1; end if;
    if ok then got := got + 1; end if;
    detail := detail || jsonb_build_object(q::text,
      jsonb_strip_nulls(jsonb_build_object('type', item->>'type', 'multi', case when item->>'multi' = 'true' then true end))
      || jsonb_build_object('mine', mine, 'ans', case when item->>'ans' = '*' then '모두 정답' else coalesce(item->>'ans','') end, 'ok', ok));
  end loop;
  return jsonb_build_object('got', got, 'total', graded, 'count', cnt, 'detail', detail);
end $function$;

-- 사진 올리기 — 개수 확인부터 저장까지 제출 줄을 잠가 동시에 올려도 문항당 3장을 넘지 않게 (2026-12-16 Codex 검토)
--   hwork_photo_put = 100 본문 그대로 + 개수 세기 전 'for update' 한 줄. 100 을 다시 돌리면 그 뒤 113 도.
create or replace function public.hwork_photo_put(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.hwork_submissions; q text := btrim(coalesce(p->>'q','')); d text := coalesce(p->>'data','');
        n int; v_id bigint;
begin
  s := hwork_row_(p);
  if s.id is null then return jsonb_build_object('ok', false, 'error', '제출 기록을 찾을 수 없습니다.'); end if;
  if not (s.detail ? q) then return jsonb_build_object('ok', false, 'error', '없는 문항입니다.', 'reason', 'q'); end if;
  if coalesce(s.detail->q->>'type','') <> 'essay' then return jsonb_build_object('ok', false, 'error', '서술형 문항에만 사진을 올릴 수 있어요.', 'reason', 'type'); end if;
  if d !~ '^data:image/(jpeg|png|webp);base64,' then return jsonb_build_object('ok', false, 'error', '그림 파일이 아닙니다.', 'reason', 'data'); end if;
  if char_length(d) > 1500000 then return jsonb_build_object('ok', false, 'error', '사진이 너무 큽니다.', 'reason', 'big'); end if;
  perform 1 from hwork_submissions where id = s.id for update;   -- 같은 제출의 사진 올리기를 차례로
  select count(*) into n from hwork_answer_photos where sub_id = s.id and hwork_answer_photos.q = btrim(coalesce(p->>'q',''));
  if n >= 3 then return jsonb_build_object('ok', false, 'error', '한 문항에 사진은 3장까지예요.', 'reason', 'many'); end if;
  insert into hwork_answer_photos (sub_id, q, data, w, h)
  values (s.id, q, d,
          case when coalesce(p->>'w','') ~ '^\d{1,5}$' then (p->>'w')::int end,
          case when coalesce(p->>'h','') ~ '^\d{1,5}$' then (p->>'h')::int end)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
