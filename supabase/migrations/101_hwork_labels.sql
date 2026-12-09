-- 101 H WORK 교재 번호 · 절 제목 (2026-12-09 원장님 "교재와 h work의 문항 번호가 달라지면 혼란스러워요. 같아야 합니다")
--   · 주간지 복습 빈칸은 인쇄 교재가 절마다 1번부터 센다. 과제는 DAY마다 하나 그대로 두고, 문항 정보에
--     sec(절 제목)·lab(교재 번호)을 실어 학생 화면이 절 제목 아래 1번부터 보여 준다(채점·저장 번호 q 는 그대로).
--   · hwork_meta(p) — 100 본문 그대로 + 문항마다 sec·lab.
-- 다시 실행해도 안전하다. 020·067·068·098·100 을 다시 돌리면 그 뒤 101 도.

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
           'sec', nullif(v->>'sec',''), 'lab', nullif(v->>'lab','')))), '{}'::jsonb)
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
