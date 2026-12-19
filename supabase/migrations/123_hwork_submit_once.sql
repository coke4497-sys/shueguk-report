-- 123 · H WORK 같은 과제 두 번 내기 막기 (2026-12-19 원장님 "조윤호B 혈액형 판정 백지 테스트 했는데 또 리스트에 남아있어 — 제출이 안 되도록")
-- 12/16 이후 5명이 같은 과제를 두 번 냈다(1분~17분 사이). hwork_submit = 117 본문 + 앞 제출이 있으면 거절.
-- 117 을 다시 돌리면 123 도.
CREATE OR REPLACE FUNCTION public.hwork_submit(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t text := coalesce(p->>'teacher',''); c text := coalesce(p->>'code','');
        hw record; d text; r jsonb; v_id bigint; v_key text; v_an int := 0; v_as int := 0; v_tl jsonb := null; v_dup bigint;
        ts_now text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI');
begin
  select * into hw from hwork_homeworks where teacher = t and code = c limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'H WORK을 찾을 수 없습니다: ' || t || ' / ' || c);
  end if;
  -- 같은 학생이 같은 과제를 두 번 내지 않게(123) — 이름·학교·학년이 같은 제출이 있으면 받지 않는다.
  -- 다시 풀려면 선생님이 [제출 초기화]로 앞 제출을 지운다. 동시에 두 번 눌러도 한쪽만 들어가게 잠근다.
  if btrim(coalesce(p->>'name','')) <> '' then
    perform pg_advisory_xact_lock(hashtext('hwsub:' || t || '|' || c || '|' || btrim(p->>'name') || '|' || btrim(coalesce(p->>'school',''))));
    select id into v_dup from hwork_submissions
     where teacher = t and code = c and btrim(name) = btrim(p->>'name')
       and btrim(school) = btrim(coalesce(p->>'school',''))
       and btrim(grade) = btrim(coalesce(p->>'grade',''))
     order by id desc limit 1;
    if v_dup is not null then
      return jsonb_build_object('ok', false, 'error', 'already', 'already', true, 'id', v_dup,
        'message', '이미 제출한 과제예요. 다시 풀어야 하면 결과 화면의 [다시 입력하기]로 선생님께 요청해 주세요.');
    end if;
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
