"""Turn a D1 data export (wrangler d1 export --no-schema) into SQL for PostgreSQL.
D1 writes plain INSERT statements that PostgreSQL accepts as they are; we drop the
SQLite-only lines and move the id counters past the imported rows."""
import sys

TABLES = ('users', 'sessions', 'orders')
SEQ = {'users': 'id', 'orders': 'n'}


def convert(text):
    out = ['BEGIN;']
    for line in text.splitlines():
        if not line.strip() or line.startswith(('PRAGMA ', 'DELETE FROM sqlite_sequence', 'INSERT INTO "sqlite_sequence"', 'INSERT INTO sqlite_sequence')):
            continue
        # a value with a raw newline splits a statement across lines: stop instead of emitting broken SQL
        if not (any(line.startswith(f'INSERT INTO "{t}"') or line.startswith(f'INSERT INTO {t} ') for t in TABLES)
                and line.endswith(');') and line.count("'") % 2 == 0):
            raise SystemExit(f'unexpected line, not converted: {line[:80]}')
        out.append(line)
    for t, col in SEQ.items():
        out.append(f"SELECT setval(pg_get_serial_sequence('{t}','{col}'), COALESCE((SELECT max({col}) FROM {t}), 0) + 1, false);")
    out.append('COMMIT;')
    return '\n'.join(out) + '\n'


if __name__ == '__main__':
    if len(sys.argv) == 1:   # self-check
        sample = ('PRAGMA defer_foreign_keys=TRUE;\n'
                  'INSERT INTO "users" ("id","login_key") VALUES(1,\'ivan\');\n'
                  'DELETE FROM sqlite_sequence;\n'
                  'INSERT INTO "sqlite_sequence" VALUES(\'orders\',3);\n'
                  'INSERT INTO "orders" ("n","stops") VALUES(3,\'["Пекин","It\'\'s"]\');\n')
        r = convert(sample)
        assert 'PRAGMA' not in r and 'sqlite_sequence' not in r, r
        assert r.count('INSERT') == 2 and r.startswith('BEGIN;') and r.rstrip().endswith('COMMIT;'), r
        try:
            convert('INSERT INTO "orders" ("n","wishes") VALUES(4,\'a\nINSERT INTO "users" ("id") VALUES(9);\');')
            raise AssertionError('split statement not rejected')
        except SystemExit:
            pass
        print('self-check ok')
    else:
        sys.stdout.reconfigure(encoding='utf-8')
        sys.stdout.write(convert(open(sys.argv[1], encoding='utf-8').read()))
