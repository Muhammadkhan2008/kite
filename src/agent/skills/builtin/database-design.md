---
name: database-design
description: Design tables, relations, indexes and migrations for PostgreSQL, MySQL or SQLite.
icon: library_add_check
words: schema, migration, database design
---

1. Write down the questions the app will ask of the data. Tables come from the things, indexes from the questions.
2. Tables: a primary key on each (bigint identity or uuid), created_at with time zone, NOT NULL unless empty means something, CHECK for allowed values, foreign keys with a decided ON DELETE, UNIQUE where doubles would be wrong. Money as integer cents or numeric, never float. A list in a column is a second table.
3. Indexes: foreign keys, what WHERE and ORDER BY use together (in that order), partial ones for a small busy part. Not on everything: each one slows writing.
4. Migrations: numbered files, each in a transaction, never edited after they ran. On a big live table: add the column as nullable, fill it in parts, then set NOT NULL; CREATE INDEX CONCURRENTLY in PostgreSQL.
5. Before a change on real data: a dump (postgres_dump, sqlite_backup) and a count of rows before and after.
6. Check: run the migration on an empty database, put in a few rows, run the main questions with postgres_explain and look for sequential scans on big tables.
