-- 117 버튼·단답 문제 = 한 문항씩 바로 정답, 오답하기 없음 (2026-12-17 원장님 "버튼 누르는 문제나 단답형 문제는 오답처리를 하지 않고 문제를 푼 후 답을 바로 보여주세요")
-- 모든 문항이 OX·단답(type 'text' — 말 버튼 btns·칸 채우기 grid·모두 고르기 포함)인 과제는 card 문항으로 본다.
-- 5지선다·서술형이 하나라도 섞인 과제는 종전대로(오답하기). 데이터는 그대로 — 이미 낸 과제에도 바로 적용.
-- hwork_meta = 109 본문 + 판정 넓힘 + auto(원래 card 가 아닌 문항 — 화면이 낱말 버튼 넷·초성 힌트·빈칸 안내를 붙이지 않음)
-- hwork_submit = 109 본문 + 같은 판정으로 제출 때 review_at.
-- 109 를 다시 돌리면 그 뒤 117 도.
CREATE OR REPLACE FUNCTION public.hwork_meta(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t text := coalesce(p->>'teacher',''); c text := coalesce(p->>'code','');
        hw record; d text; items jsonb; gb boolean; rs boolean; allox boolean;   -- allox = 모든 문항이 OX·단답(117)
begin
  select * into hw from hwork_homeworks where teacher = t and code = c limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'H WORK을 찾을 수 없습니다: ' || t || ' / ' || c);
  end if;
  if hw.data is null or hw.data = '{}'::jsonb then
    return jsonb_build_object('ok', false, 'error', '정답 데이터(C칸)가 비어 있습니다.');
  end if;
  -- 모든 문항이 OX·단답(말 버튼·칸 채우기 포함)인 과제는 한 문항씩 바로 정답·해설(card) — 109 OX 퀴즈 · 117 단답
  allox := jsonb_typeof(hw.data->'items') = 'object'
           and exists (select 1 from jsonb_each(hw.data->'items'))
           and not exists (select 1 from jsonb_each(hw.data->'items') e(k, v) where coalesce(v->>'type','') not in ('ox','text'));
  select coalesce(jsonb_object_agg(k, jsonb_strip_nulls(jsonb_build_object('type', v->>'type', 'btns', v->'btns', 'grid', v->'grid',
           'photo', case when v->>'photo' = 'true' then true end,
           'sec', nullif(v->>'sec',''), 'lab', nullif(v->>'lab',''), 'multi', case when v->>'multi' = 'true' then true end,
           'bl', case when jsonb_typeof(v->'bl') = 'array' then v->'bl' end,
           'card', case when v->>'card' = 'true' or allox then true end,
           'auto', case when allox and coalesce(v->>'card','') <> 'true' then true end,   -- 117: 화면이 낱말 버튼·초성 힌트를 붙이지 않는다
           'key', case when v->>'card' = 'true' or allox then v->>'ans' end,
           'ex', case when v->>'card' = 'true' or allox then coalesce(nullif(v->>'ex',''),
                   (select nullif(left(regexp_replace(coalesce(si.expl,''), '<[^>]+>', '', 'g'), 600), '') from hwork_src_items si
                     where si.code = hw.code and si.active and k ~ '^\d{1,6}$' and si.no = k::int limit 1)) end))), '{}'::jsonb)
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

CREATE OR REPLACE FUNCTION public.hwork_submit(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t text := coalesce(p->>'teacher',''); c text := coalesce(p->>'code','');
        hw record; d text; r jsonb; v_id bigint; v_key text; v_an int := 0; v_as int := 0; v_tl jsonb := null;
        ts_now text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI');
begin
  select * into hw from hwork_homeworks where teacher = t and code = c limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'H WORK을 찾을 수 없습니다: ' || t || ' / ' || c);
  end if;
  d := hwork_due_(hw.due);
  if hwork_closed_(d) then
    return jsonb_build_object('ok', false, 'error', '마감된 과제입니다 (마감 ' || d || '). 선생님께 문의해 주세요.');
  end if;
  if hw.data is null or hw.data = '{}'::jsonb then
    return jsonb_build_object('ok', false, 'error', '정답 데이터(C칸)가 비어 있습니다.');
  end if;
  r := hwork_grade_(hw.data, coalesce(p->'answers','{}'::jsonb));
  -- 화면 이탈(다른 앱·화면 끔) 횟수·초 — 화면이 센 값, 이상한 값은 0·상한으로
  if coalesce(p->'away'->>'n','') ~ '^\d{1,6}$' then v_an := least((p->'away'->>'n')::int, 9999); end if;
  if coalesce(p->'away'->>'sec','') ~ '^\d{1,9}$' then v_as := least((p->'away'->>'sec')::int, 86400); end if;
  -- 풀이 시간 기록(078) — 화면이 센 구간 목록. 모양만 보고(객체·크기) 그대로 둔다
  if jsonb_typeof(p->'time') = 'object' and length((p->'time')::text) <= 20000
     and jsonb_typeof(coalesce(p->'time'->'sessions','[]'::jsonb)) = 'array'
     and jsonb_array_length(coalesce(p->'time'->'sessions','[]'::jsonb)) <= 60 then
    v_tl := p->'time';
  end if;
  v_key := replace(gen_random_uuid()::text, '-', '');
  insert into hwork_submissions (ts,teacher,code,school,grade,name,got,total,answers,detail,questions,retry_key,away_n,away_sec,timelog)
  values (ts_now, t, c, coalesce(p->>'school',''), coalesce(p->>'grade',''), coalesce(p->>'name',''),
          (r->>'got')::int, (r->>'total')::int,
          coalesce(p->'answers','{}'::jsonb), r->'detail', coalesce(p->'questions','{}'::jsonb), v_key, v_an, v_as, v_tl)
  returning id into v_id;
  -- 한 화면 한 문항 빈칸(card, 105) — 정답을 바로 보여 주고 오답하기가 없으니, 모든 문항이 card 면 제출로 끝낸 것으로 친다
  if exists (select 1 from jsonb_each(coalesce(hw.data->'items','{}'::jsonb)) e(k, v))
     and (not exists (select 1 from jsonb_each(coalesce(hw.data->'items','{}'::jsonb)) e(k, v) where coalesce(v->>'card','') <> 'true')
          or not exists (select 1 from jsonb_each(coalesce(hw.data->'items','{}'::jsonb)) e(k, v) where coalesce(v->>'type','') not in ('ox','text'))) then   -- OX 퀴즈(109) · OX·단답만인 과제(117)
    update hwork_submissions set review_at = now() where id = v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'key', v_key,
    'result', jsonb_set(r, '{detail}', hwork_hide_wrong_(r->'detail')),
    'student', jsonb_build_object('teacher', t, 'code', c, 'school', coalesce(p->>'school',''),
                                  'grade', coalesce(p->>'grade',''), 'name', coalesce(p->>'name','')));
end $function$;
