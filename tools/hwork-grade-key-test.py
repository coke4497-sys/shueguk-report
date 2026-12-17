import re, subprocess, json, sys
"""H WORK 학년 담당 대조 — 질문 업무(DB private.hwork_grade_key_/teachers_, 111·112·115)와
'확인 필요' 슈톡 알림(tools/hwork_qa_draft.py grade_key·GRADE_TEACHERS)이 같은 선생님을 고르는지.
쓰기: PGHOST=/home/pgtest PGPORT=5499 PGUSER=postgres python3 tools/hwork-grade-key-test.py (로컬 PostgreSQL 전용 — 원격에 돌리지 말 것)"""
import glob, os
HERE = os.path.dirname(os.path.abspath(__file__))
def _sql():
    out = []
    for n in ('111', '112', '115'):
        p = glob.glob(os.path.join(HERE, '..', 'supabase', 'migrations', n + '_*.sql'))[0]
        take = False
        for line in open(p, encoding='utf-8'):
            if 'create or replace function private.hwork_grade' in line: take = True
            if take: out.append(line)
            if take and line.rstrip().endswith('$$;'): take = False
    return ''.join(out)
subprocess = __import__('subprocess')
subprocess.run(['psql', '-qc', 'drop database if exists hwgk'], check=True)
subprocess.run(['psql', '-qc', 'create database hwgk'], check=True)
subprocess.run(['psql', '-qd', 'hwgk', '-v', 'ON_ERROR_STOP=1', '-c', 'create schema private'], check=True)
subprocess.run(['psql', '-qd', 'hwgk', '-v', 'ON_ERROR_STOP=1'], input=_sql(), text=True, check=True)
src = open(os.path.join(HERE, 'hwork_qa_draft.py'), encoding='utf-8').read()
ns = {'re': re}
blk = src[src.index('GRADE_TEACHERS = {'):src.index('def tell_teachers')]
exec(blk, ns)
cases = [('2026 고등 1학년', '2026-12-17 10:00'),   # 가상 학생 — 2027 학년도 고2
         ('2026 고등 1학년', '2026-12-10 10:00'), ('2027 고등 1학년', '2026-12-17'), ('2027 고등 2학년', '2026-12-17'),
         ('2026 중등 3학년', '2026-12-17'), ('2026 고등 3학년', '2026-12-17'), ('2025 고등 1학년', '2026-12-17'),
         ('고1', '2026-12-10 09:00'), ('고1', '2026-12-17 09:00'), ('중2', '2026-12-17'), ('고3', '2026-12-01'),
         ('2026 초등 6학년', '2026-12-17'), ('2026 초등 3학년', '2026-12-17'), ('', '2026-12-17'), ('고등 2학년', None)]
bad = 0
for g, ts in cases:
    q = "select private.hwork_grade_key_(%s,%s)||'|'||coalesce(array_to_string(private.hwork_grade_teachers_(%s,%s),','),'')" % (
        "'%s'" % g, ("'%s'" % ts) if ts else 'null', "'%s'" % g, ("'%s'" % ts) if ts else 'null')
    out = subprocess.run(['psql', '-Atd', 'hwgk', '-c', q], capture_output=True, text=True).stdout.strip()
    sk, st = out.split('|')
    pk = ns['grade_key'](g, ts); pt = ','.join(ns['GRADE_TEACHERS'].get(pk) or [])
    ok = sk == pk and st == pt
    bad += not ok
    print('OK ' if ok else 'BAD', repr(g), ts, '| 질문', sk, st, '| 알림', pk, pt)
print('불일치', bad)
sys.exit(1 if bad else 0)
