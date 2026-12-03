-- 098 H WORK 사진 제출 문항 (2026-12-02 원장님 — 백지 테스트·문법 개념 필사)
-- 원장님 결정: 1) 문항 하나 = 사진 한 장(페이지 한 장씩) 2) 사진 필수 3) 보관 기간은 추후 결정.
--   · 출제: data.items[q] = {type:'essay', photo:true, ans:'(예시 답 또는 빈 값)'} — 채점하지 않는 서술형이라
--     hwork_grade_(067)·Code.gs 는 그대로다. 학생 답 칸 글자는 화면이 '(사진 제출)'로 채워 보낸다.
--   · hwork_meta = 068 본문 그대로 + 문항마다 photo 표시(정답은 여전히 안 내보냄).
--   · 표 hwork_answer_photos(제출 × 문항 한 줄, 사진은 data URL — question_queue 사진과 같은 방식, 1280px JPEG).
--     제출이 지워지면 함께 지워진다(cascade). 교사만 직접 읽고 쓴다(045 규칙).
--   · 학생은 함수로만 — hwork_photo_put(p {id, key, q, photo}) 제출 열쇠(retry_key)로 확인, 사진 문항만,
--     덮어씀 / hwork_photo_get(p {id, key}) = {q: photo}.
-- 다시 실행해도 안전하다. 068 을 다시 돌리면 hwork_meta 가 photo 없는 본문으로 돌아가니 그 뒤 098 도 다시 돌릴 것.

create table if not exists public.hwork_answer_photos (
  id bigserial primary key,
  sub_id bigint not null references public.hwork_submissions(id) on delete cascade,
  q text not null check (q ~ '^\d{1,3}$'),
  photo text not null check (photo ~ '^data:image/(jpeg|png|webp);base64,' and char_length(photo) <= 2000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (sub_id, q)
);

drop trigger if exists hwork_answer_photos_touch on public.hwork_answer_photos;
create trigger hwork_answer_photos_touch before update on public.hwork_answer_photos
for each row execute function public.set_updated_at();

alter table public.hwork_answer_photos enable row level security;
drop policy if exists teacher_all on public.hwork_answer_photos;
create policy teacher_all on public.hwork_answer_photos for all to authenticated using (true) with check (true);

revoke all privileges on public.hwork_answer_photos from anon;
revoke all privileges on public.hwork_answer_photos from authenticated;
grant select, insert, update, delete on public.hwork_answer_photos to authenticated;
grant usage, select on sequence public.hwork_answer_photos_id_seq to authenticated;

-- ── 과제 구성 (068 hwork_meta + photo) ─────────────────────────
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
  select coalesce(jsonb_object_agg(k, jsonb_strip_nulls(jsonb_build_object('type', v->>'type',
           'photo', case when jsonb_typeof(v->'photo') = 'boolean' and (v->>'photo')::boolean then true end))), '{}'::jsonb)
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

-- ── 학생: 사진 올리기 ─────────────────────────────────────────
create or replace function public.hwork_photo_put(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare s hwork_submissions; vq text := coalesce(p->>'q',''); ph text := coalesce(p->>'photo',''); it jsonb;
begin
  s := hwork_row_(p);
  if s.id is null then return jsonb_build_object('ok', false, 'error', '제출을 찾을 수 없습니다.'); end if;
  if vq !~ '^\d{1,3}$' then return jsonb_build_object('ok', false, 'error', '문항 번호가 이상합니다.'); end if;
  select h.data->'items'->vq into it from hwork_homeworks h where h.teacher = s.teacher and h.code = s.code limit 1;
  if not coalesce(jsonb_typeof(it->'photo') = 'boolean' and (it->>'photo')::boolean, false) then
    return jsonb_build_object('ok', false, 'error', '사진 제출 문항이 아닙니다.', 'reason', 'not_photo');
  end if;
  if ph !~ '^data:image/(jpeg|png|webp);base64,' then
    return jsonb_build_object('ok', false, 'error', '사진 파일이 아닙니다.', 'reason', 'bad_photo');
  end if;
  if char_length(ph) > 2000000 then
    return jsonb_build_object('ok', false, 'error', '사진이 너무 큽니다.', 'reason', 'too_big');
  end if;
  insert into hwork_answer_photos(sub_id, q, photo) values (s.id, vq, ph)
    on conflict (sub_id, q) do update set photo = excluded.photo;
  return jsonb_build_object('ok', true, 'q', vq);
end $$;

-- ── 학생: 내가 올린 사진 ──────────────────────────────────────
create or replace function public.hwork_photo_get(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s hwork_submissions; r jsonb;
begin
  s := hwork_row_(p);
  if s.id is null then return jsonb_build_object('ok', false, 'error', '제출을 찾을 수 없습니다.'); end if;
  select coalesce(jsonb_object_agg(a.q, a.photo), '{}'::jsonb) into r from hwork_answer_photos a where a.sub_id = s.id;
  return jsonb_build_object('ok', true, 'photos', r);
end $$;

revoke all on function public.hwork_photo_put(jsonb), public.hwork_photo_get(jsonb) from public;
grant execute on function public.hwork_meta(jsonb), public.hwork_photo_put(jsonb), public.hwork_photo_get(jsonb) to anon, authenticated;

do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'private' and p.proname = 'audit_attach') then
    perform private.audit_attach('hwork_answer_photos');
  end if;
end $$;
