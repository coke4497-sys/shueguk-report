#!/bin/bash
# 098 H WORK 사진 제출 문항 — 로컬 PostgreSQL 검사 (원격에 돌리지 말 것)
# PGHOST=/home/pgtest PGPORT=5499 PGUSER=postgres bash tools/hwork-photo-sql-test.sh
set -u
M=$(cd "$(dirname "$0")/../supabase/migrations" && pwd)
DB=hwphoto_test
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null 2>&1
export PGDATABASE=$DB
export PGOPTIONS="--client-min-messages=warning"
psql -v ON_ERROR_STOP=1 -q <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table if not exists storage.objects (id bigserial primary key, bucket_id text, name text);
alter table storage.objects enable row level security;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
grant usage on schema auth to anon, authenticated;
create schema if not exists private;
create or replace function private.is_active_teacher() returns boolean language sql stable as $$ select true $$;
create or replace function private.audit_attach(t text) returns void language sql as $$ select null::void $$;
grant usage on schema private to anon, authenticated;
SQL
# 070·071·072·082·090_audit_log 는 실제 DB 에만 있는 표·함수를 전제해 로컬에선 건너뛴다(pre3-sql-test 와 같음). 098 은 두 번.
for f in "$M"/0*.sql "$M"/098_hwork_answer_photos.sql; do
  case "$f" in *070_hwork_qa_files_retest*|*071_hwork_retest_parts*|*072_hwork_qa_shuetalk*|*082_hwork_check_task*|*090_audit_log*) continue;; esac
  psql -v ON_ERROR_STOP=1 -q -f "$f" >/dev/null 2>/tmp/hwp_err || { echo "적용 실패: $f $(head -3 /tmp/hwp_err)"; exit 1; }
done
psql -q -c "insert into hwork_homeworks(teacher,code,data) values ('T','P','{\"count\":3,\"items\":{\"1\":{\"type\":\"choice5\",\"ans\":3},\"2\":{\"type\":\"essay\",\"photo\":true,\"ans\":\"\"},\"3\":{\"type\":\"essay\",\"ans\":\"예시\"}}}')"
PASS=0; FAIL=0
q(){ psql -At -c "set role anon; select $1" 2>&1 | tail -1; }
ok(){ if echo "$2" | grep -q -- "$3"; then PASS=$((PASS+1)); else FAIL=$((FAIL+1)); echo "실패: $1 — $2"; fi; }
no(){ if echo "$2" | grep -q -- "$3"; then FAIL=$((FAIL+1)); echo "실패: $1 — $2"; else PASS=$((PASS+1)); fi; }
js(){ python3 -c "import sys,json;d=json.loads(sys.argv[1]);print($2)" "$1"; }
IMG='data:image/jpeg;base64,/9j/AAAA'
M1=$(q "hwork_meta('{\"teacher\":\"T\",\"code\":\"P\"}')")
ok 'meta 2번 photo 표시' "$(js "$M1" "d['meta']['items']['2']")" "'photo': True"
no 'meta 3번 photo 없음' "$(js "$M1" "d['meta']['items']['3']")" "photo"
no 'meta 정답 안 나감' "$M1" '"ans"'
R=$(q "hwork_submit('{\"teacher\":\"T\",\"code\":\"P\",\"name\":\"n\",\"answers\":{\"1\":\"3\",\"2\":\"(사진 제출)\",\"3\":\"x\"}}')")
ok '제출 성공' "$R" '"ok": true'
ok '사진 문항은 채점 안 함' "$(js "$R" "d['result']['detail']['2']['ok']")" '^None$'
ID=$(js "$R" "d['id']"); KEY=$(js "$R" "d['key']")
pp(){ q "hwork_photo_put('{\"id\":$ID,\"key\":\"$1\",\"q\":\"$2\",\"photo\":\"$3\"}')"; }
ok '틀린 열쇠' "$(pp x 2 $IMG)" '찾을 수 없'
ok '사진 문항 아님' "$(pp $KEY 3 $IMG)" 'not_photo'
ok '없는 문항' "$(pp $KEY 9 $IMG)" 'not_photo'
ok '그림 아님' "$(pp $KEY 2 'data:text/html;base64,AAAA')" 'bad_photo'
ok '올리기' "$(pp $KEY 2 $IMG)" '"ok": true'
ok '덮어쓰기' "$(pp $KEY 2 ${IMG}BBBB)" '"ok": true'
ok '한 줄만' "$(psql -At -c "select count(*)||'/'||max(photo) from hwork_answer_photos where sub_id=$ID")" "^1/${IMG}BBBB$"
G=$(q "hwork_photo_get('{\"id\":$ID,\"key\":\"$KEY\"}')")
ok '내 사진 받기' "$(js "$G" "d['photos']['2']")" "^${IMG}BBBB$"
ok '남의 열쇠로 못 받음' "$(q "hwork_photo_get('{\"id\":$ID,\"key\":\"x\"}')")" '찾을 수 없'
ok '너무 큼' "$(psql -At -c "set role anon; select hwork_photo_put(jsonb_build_object('id',$ID,'key','$KEY','q','2','photo','data:image/jpeg;base64,'||repeat('A',2000001)))" | tail -1)" 'too_big'
ok 'anon 표 막힘' "$(q "count(*) from hwork_answer_photos")" 'permission denied'
ok 'authenticated 읽기' "$(psql -At -c "set role authenticated; select count(*) from hwork_answer_photos" | tail -1)" '^1$'
psql -q -c "delete from hwork_submissions where id=$ID"
ok '제출 지우면 사진도' "$(psql -At -c "select count(*) from hwork_answer_photos")" '^0$'

psql -q -d postgres -c "drop database $DB" >/dev/null 2>&1
echo "통과 $PASS · 실패 $FAIL"
[ $FAIL -eq 0 ]
