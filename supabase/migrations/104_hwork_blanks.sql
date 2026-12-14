-- 104 — H WORK 빈칸 과제: 직접 입력 + 사진 올리기 (2026-12-10 원장님 "h work 빈칸 입력 과제는 직접 입력과 사진 올리기 모두 가능해야합니다")
--   · 주간지 복습 빈칸(허브 wkly.html — DAY마다 서술형 사진 한 문항, mark 'count')의 문항 정보에 bl = [{t:절 제목, n:빈칸 수}] 를 둔다.
--     정답은 들어 있지 않다(정답은 ans 에만 — hwork_meta 는 ans 를 보내지 않는다).
--   · hwork_meta(p) — 102 본문 그대로 + 문항마다 bl. 학생 화면(H WORK hwork.html)이 절마다 빈칸 입력 칸을 그린다.
-- 다시 실행해도 안전하다. 100·101·102 의 hwork_meta 를 다시 돌리면 그 뒤 104 도.

create or replace function public.hwork_meta(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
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
           'bl', case when jsonb_typeof(v->'bl') = 'array' then v->'bl' end))), '{}'::jsonb)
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
end $$;

grant execute on function public.hwork_meta(jsonb) to anon, authenticated;
