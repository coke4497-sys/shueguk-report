-- 105 H WORK 한 화면 한 문항 빈칸(card) — 2026-12-11 원장님
-- "화면 하나에 하나의 문항만 띄우고 정답을 입력하게 합니다. 제출을 누르면 정답이 보입니다.
--  정확한 정답을 입력한 개수가 집계되고 오답을 하지는 않아요."
-- 문항 정보 card:true 면 hwork_meta 가 정답(key = ans, '/' 인정 답 포함)을 함께 보낸다 — 문항마다 바로 정답을 보여 주려고.
-- 채점은 단답(text) 규칙 그대로. 모든 문항이 card 인 과제는 제출하면 review_at 을 채워 오답하기 없이 끝낸 것으로 친다.
-- hwork_meta = 104 본문 + card·key / hwork_submit = 실제 DB 본문(078) + review_at.
-- 100·101·102·104 의 hwork_meta, 064·066·069·078 의 hwork_submit 을 다시 돌리면 105 도 다시 돌릴 것.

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
           'key', case when v->>'card' = 'true' then v->>'ans' end))), '{}'::jsonb)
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
     and not exists (select 1 from jsonb_each(coalesce(hw.data->'items','{}'::jsonb)) e(k, v) where coalesce(v->>'card','') <> 'true') then
    update hwork_submissions set review_at = now() where id = v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'key', v_key,
    'result', jsonb_set(r, '{detail}', hwork_hide_wrong_(r->'detail')),
    'student', jsonb_build_object('teacher', t, 'code', c, 'school', coalesce(p->>'school',''),
                                  'grade', coalesce(p->>'grade',''), 'name', coalesce(p->>'name','')));
end $function$;
