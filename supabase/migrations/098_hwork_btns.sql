-- 098 H WORK 버튼으로 답 고르기 (2026-12-02 원장님 "어휘 문법은 간단히 버튼을 눌러 해결하는 방식")
--   · 단답(text) 문항에 고를 말(btns — ['사회 방언','채무',…]) 또는 품사·문장 성분 칸(grid — 어절·단어 짜임과
--     버튼 목록, 정답 없음)을 실으면 학생 화면이 입력칸 대신 버튼을 그린다. 채점은 단답 그대로(누른 말 = 답 글).
--   · hwork_meta(p) — 068 본문 그대로 + 문항마다 btns·grid 를 함께 돌려준다(정답 ans 는 여전히 내보내지 않음).
-- 다시 실행해도 안전하다. 020·067·068 을 다시 돌리면 hwork_meta 가 옛 본문으로 돌아가니 그 뒤 098 도.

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
  select coalesce(jsonb_object_agg(k, jsonb_strip_nulls(jsonb_build_object('type', v->>'type', 'btns', v->'btns', 'grid', v->'grid'))), '{}'::jsonb)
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
