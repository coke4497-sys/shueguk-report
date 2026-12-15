-- 108 오답하기 — '이 답이 정답인 이유' 칸을 뺀다 (2026-12-12 원장님 "학생이 수정하는 과정에서 내가 틀린 답을 고른 이유만 기록합니다.
-- 새로운 답을 선택한 후 제출하고 정답 여부를 확인합니다.")
-- hwork_fix = 실제 DB 본문(102·073 반영) 그대로 + why_right 를 받지 않아도 된다(보내면 종전처럼 남김 — 옛 화면 호환).
-- hwork_meta = 실제 DB 본문(105) + card 문항의 해설 ex — 한 문항씩 바로 정답을 보일 때 해설도 함께
--   (같은 날 원장님 "어휘테스트도 빈칸 채우기와 유사하게 학생이 답안을 입력한 후 바로 정답을 확인해 지식을 쌓도록" — 허브 wkly.html 이 어휘에 card·ex 를 싣는다).
-- 두 함수를 다시 정의하는 마이그레이션(102·104·105 등)을 돌리면 그 뒤 108 도.
CREATE OR REPLACE FUNCTION public.hwork_fix(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s public.hwork_submissions; q text := coalesce(p->>'q',''); it jsonb; rv jsonb; cur jsonb; tries jsonb;
        wrong text; ww text; wr text; pick text; ok boolean; nwrong int; ncleared int; first_ok int;
        ts_now text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI');
begin
  -- 같은 제출을 동시에 고치지 않게 줄을 잠근다
  select * into s from hwork_submissions
   where id = case when coalesce(p->>'id','') ~ '^\d{1,18}$' then (p->>'id')::bigint else -1 end
     and retry_key is not null and retry_key = coalesce(p->>'key','')
   for update;
  if s.id is null then return jsonb_build_object('ok', false, 'error', '제출 기록을 찾을 수 없습니다. 처음부터 다시 제출해 주세요.'); end if;
  it := s.detail->q;
  if it is null or coalesce(it->>'ok','') <> 'false' then
    return jsonb_build_object('ok', false, 'error', '오답하기 할 문항이 아닙니다.', 'reason', 'not_wrong');
  end if;
  rv := coalesce(s.review, '{}'::jsonb);
  cur := coalesce(rv->q, jsonb_build_object('tries', '[]'::jsonb));
  if cur ? 'cleared_at' then return jsonb_build_object('ok', false, 'error', '이미 클리어한 문항입니다.', 'reason', 'cleared'); end if;
  tries := coalesce(cur->'tries', '[]'::jsonb);
  wrong := case when jsonb_array_length(tries) = 0 then coalesce(it->>'mine','') else coalesce(tries->-1->>'pick','') end;
  ww := btrim(coalesce(p->>'why_wrong','')); wr := btrim(coalesce(p->>'why_right',''));
  pick := btrim(coalesce(p->>'pick',''));
  if ww = '' then return jsonb_build_object('ok', false, 'error', q || '번: 내가 틀린 답을 고른 이유를 적어 주세요.', 'reason', 'why_wrong'); end if;
  if pick = '' then return jsonb_build_object('ok', false, 'error', q || '번: 다시 고른 답을 넣어 주세요.', 'reason', 'pick'); end if;
  if char_length(ww) > 300 or char_length(wr) > 300 or char_length(pick) > 200 then
    return jsonb_build_object('ok', false, 'error', q || '번: 칸마다 300자까지 적을 수 있어요.', 'reason', 'long');
  end if;
  if it->>'type' = 'text' and it->>'multi' = 'true' then ok := hwork_multi_ok_(pick, it->>'ans');
  elsif it->>'type' = 'text' then ok := hwork_text_ok_(pick, it->>'ans');
  elsif coalesce(it->>'ans','') = '*' then ok := true;
  else ok := hwork_ans_ok_(pick, it->>'ans'); end if;
  tries := tries || jsonb_build_array(jsonb_build_object('wrong', wrong, 'why_wrong', ww, 'pick', pick, 'ok', ok, 'at', ts_now)
             || case when wr <> '' then jsonb_build_object('why_right', wr) else '{}'::jsonb end);
  cur := jsonb_set(cur, '{tries}', tries);
  if ok then cur := cur || jsonb_build_object('cleared_at', ts_now); end if;
  rv := rv || jsonb_build_object(q, cur);
  select count(*) into nwrong from jsonb_each(s.detail) e(k, v) where (v->>'ok') = 'false';  -- 응답용
  select count(*) filter (where v ? 'cleared_at'),
         count(*) filter (where v ? 'cleared_at' and coalesce(v->>'via','') <> 'qa' and jsonb_array_length(coalesce(v->'tries','[]'::jsonb)) = 1)
    into ncleared, first_ok from jsonb_each(rv) e(k, v);
  update hwork_submissions
     set review = rv, retry_got = first_ok, retry_at = coalesce(retry_at, ts_now),
         review_at = case when hwork_fix_done_(s.detail, rv) then coalesce(review_at, ts_now) else null end
   where id = s.id;
  return jsonb_build_object('ok', true, 'q', q, 'correct', ok, 'wrong', case when ok then null else pick end,
    'tries', jsonb_array_length(tries), 'cleared', ncleared, 'total', nwrong, 'done', hwork_fix_done_(s.detail, rv),
    'ans', case when ok then it->>'ans' else null end);
end $function$;

CREATE OR REPLACE FUNCTION public.hwork_meta(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t text := coalesce(p->>'teacher',''); c text := coalesce(p->>'code','');
        hw record; d text; items jsonb; gb boolean; rs boolean;
begin
  select * into hw from hwork_homeworks where teacher = t and code = c limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'H WORK을 찾을 수 없습니다: ' || t || ' / ' || c);
  end if;
  if hw.data is null or hw.data = '{}'::jsonb then
    return jsonb_build_object('ok', false, 'error', '정답 데이터(C칸)가 비어 있습니다.');
  end if;
  select coalesce(jsonb_object_agg(k, jsonb_strip_nulls(jsonb_build_object('type', v->>'type', 'btns', v->'btns', 'grid', v->'grid',
           'photo', case when v->>'photo' = 'true' then true end,
           'sec', nullif(v->>'sec',''), 'lab', nullif(v->>'lab',''), 'multi', case when v->>'multi' = 'true' then true end,
           'bl', case when jsonb_typeof(v->'bl') = 'array' then v->'bl' end,
           'card', case when v->>'card' = 'true' then true end,
           'key', case when v->>'card' = 'true' then v->>'ans' end,
           'ex', case when v->>'card' = 'true' then nullif(v->>'ex','') end))), '{}'::jsonb)
    into items from jsonb_each(coalesce(hw.data->'items','{}'::jsonb)) e(k, v);
  d := hwork_due_(hw.due);
  gb := coalesce(jsonb_typeof(hw.data->'bank') = 'object', false);
  rs := (not gb) and exists (select 1 from hwork_src_items s where s.code = hw.code and s.active);
  return jsonb_build_object('ok', true, 'meta', jsonb_build_object(
    'teacher', coalesce(nullif(hw.data->>'teacher',''), t),
    'code', coalesce(nullif(hw.data->>'code',''), c),
    'count', case when coalesce(hw.data->>'count','') ~ '^\d+$' then (hw.data->>'count')::int else 0 end,
    'schools', coalesce(hw.data->'schools','[]'::jsonb),
    'items', items, 'due', d, 'closed', hwork_closed_(d),
    'bank', gb or rs,
    'style', case when gb then 'gbank' when rs then 'real' else '' end));
end $function$;
