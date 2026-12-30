import {
	maybe,
	name,
	num,
	oneOf,
	option,
	path,
	raw,
	sh,
	shell,
	start,
	text,
	tool,
} from "./kit";

const FILE = path("The database file");
const SQL = text("SQL, one or more statements");
const sqlite = (toolName, description, params, command, options) =>
	tool(toolName, description, { db: FILE, ...params }, command, {
		needs: "sqlite3",
		words: "database sql",
		...options,
	});

const PG = maybe(
	name(
		"Address like postgresql://user:password@host/database. Without it: DATABASE_URL, or the postgres user of this machine",
	),
);
const PSQL = raw("-v ON_ERROR_STOP=1 -P pager=off -X");
/** psql with an address, or as the machine's own database user. */
const psql = (url, database, rest) =>
	url
		? sh`psql ${PSQL} ${url} ${rest}`
		: sh`if [ -n "$DATABASE_URL" ]; then psql ${PSQL} "$DATABASE_URL" ${rest}; else cd /tmp && sudo -n -u postgres psql ${PSQL} ${option("-d", database)} ${rest}; fi`;
const postgres = (toolName, description, params, rest, options) =>
	tool(
		toolName,
		description,
		{
			...params,
			url: PG,
			database: maybe(name("Which database, when no address is given")),
		},
		(args) => psql(args.url, args.database, rest(args)),
		{ needs: "psql", words: "postgresql database sql", ...options },
	);

const MY = {
	login: maybe(
		shell(
			"Options like -u app -psecret -h 127.0.0.1. Without them: root of this machine",
		),
	),
};
const my = (login, rest) =>
	login ? sh`mysql -t ${raw(login)} ${rest}` : sh`sudo -n mysql -t ${rest}`;
const mysql = (toolName, description, params, rest, options) =>
	tool(
		toolName,
		description,
		{ ...params, ...MY },
		(args) => my(args.login, rest(args)),
		{ needs: "mysql", words: "mariadb database sql", ...options },
	);

const REDIS = maybe(
	name("Address like redis://:password@host:6379. Without it: this machine"),
);
const redis = (toolName, description, params, rest) =>
	tool(
		toolName,
		description,
		{ ...params, url: REDIS },
		(args) =>
			start(
				sh`redis-cli ${option("-u", args.url)} --no-auth-warning ${rest(args)}`,
				"-n 1000",
			),
		{ needs: "redis-cli", words: "database cache" },
	);

const MONGO = name(
	"Address with the database's name",
	"mongodb://127.0.0.1:27017/test",
);
const mongo = (toolName, description, params, script) =>
	tool(
		toolName,
		description,
		{ ...params, url: MONGO },
		(args) => sh`mongosh --quiet ${args.url} --eval ${script(args)}`,
		{ needs: "mongosh", words: "mongodb database nosql" },
	);

export default [
	sqlite(
		"sqlite_tables",
		"Tables of a SQLite file and their number of rows",
		{},
		({ db }) =>
			sh`sqlite3 -readonly ${db} "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY 1" | while IFS= read -r t; do printf '%s  %s rows\n' "$t" "$(sqlite3 -readonly ${db} "SELECT count(*) FROM \"$t\"")"; done`,
	),
	sqlite(
		"sqlite_schema",
		"How the tables of a SQLite file are built",
		{ table: maybe(name("Only this one")) },
		({ db, table }) =>
			sh`sqlite3 -readonly ${db} ${`.schema ${table || ""}`.trim()}`,
	),
	sqlite(
		"sqlite_query",
		"Look something up in a SQLite file. It cannot change anything",
		{ sql: SQL },
		({ db, sql }) =>
			start(sh`sqlite3 -readonly -header -column ${db} ${` ${sql}`}`, "-n 300"),
	),
	sqlite(
		"sqlite_run",
		"Change a SQLite file with SQL. A new file is made when it is missing",
		{ sql: SQL },
		({ db, sql }) => sh`sqlite3 -bail -header -column ${db} ${` ${sql}`}`,
	),
	sqlite(
		"sqlite_run_file",
		"Run a file with SQL on a SQLite file",
		{ file: path("The .sql file") },
		({ db, file }) => sh`sqlite3 -bail ${db} < ${file}`,
		{ words: "database migration" },
	),
	sqlite(
		"sqlite_import_csv",
		"Put a CSV file into a table",
		{
			csv: path("CSV file whose first line names the columns"),
			table: name("The table"),
		},
		({ db, csv, table }) =>
			sh`sqlite3 ${db} -cmd ".mode csv" ${`.import "${csv.replace(/["\\]/g, "\\$&")}" ${table}`} && sqlite3 ${db} ${`SELECT count(*) || ' rows' FROM "${table.replaceAll('"', '""')}"`}`,
	),
	sqlite(
		"sqlite_dump",
		"A whole SQLite file as SQL",
		{ to: path("New .sql file") },
		({ db, to }) => sh`sqlite3 -readonly ${db} .dump > ${to} && ls -l ${to}`,
		{ words: "database export" },
	),
	sqlite(
		"sqlite_backup",
		"A safe copy of a SQLite file, also while it is in use",
		{ to: path("New file") },
		({ db, to }) =>
			sh`sqlite3 ${db} ${`.backup "${to.replace(/["\\]/g, "\\$&")}"`} && ls -l ${to}`,
	),
	sqlite(
		"sqlite_check",
		"Whether a SQLite file is damaged",
		{},
		({ db }) => sh`sqlite3 -readonly ${db} "PRAGMA integrity_check"`,
	),
	tool(
		"postgres_install",
		"Install PostgreSQL on the VM and make a database with its own user. The new password goes into a file only you can read",
		{
			database: name("Name of the database and its user", "app"),
			env_file: path(
				"File that gets the DATABASE_URL line, in the project",
				".env",
			),
		},
		({ database, env_file }) => {
			if (!/^[a-z_][a-z0-9_]*$/.test(database))
				throw new Error("database may only have a-z, 0-9 and _");
			return sh`here=$PWD; sudo -n DEBIAN_FRONTEND=noninteractive apt-get -y -o DPkg::Lock::Timeout=180 update; sudo -n DEBIAN_FRONTEND=noninteractive apt-get -y -o DPkg::Lock::Timeout=180 install postgresql && { sudo -n systemctl start postgresql || sudo -n service postgresql start; } >/dev/null 2>&1; timeout 60 sh -c 'until pg_isready -q; do sleep 1; done' && word=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n') && cd /tmp && printf '%s\n' ${`CREATE ROLE ${database} LOGIN PASSWORD '`}"$word"${"';"} ${`CREATE DATABASE ${database} OWNER ${database};`} | sudo -n -u postgres psql -v ON_ERROR_STOP=1 -X && cd "$here" && umask 077 && printf 'DATABASE_URL=postgresql://%s:%s@127.0.0.1:5432/%s\n' ${database} "$word" ${database} >> ${env_file} && chmod 600 ${env_file} && echo "PostgreSQL runs. DATABASE_URL is in "${env_file}`;
		},
		{ on: "vm", needs: "apt-get", timeout: 600, words: "database setup sql" },
	),
	postgres(
		"postgres_databases",
		"Databases of a PostgreSQL server and their size",
		{},
		() =>
			sh`-c ${"SELECT datname, pg_size_pretty(pg_database_size(datname)) AS size FROM pg_database WHERE NOT datistemplate ORDER BY 1"}`,
	),
	postgres(
		"postgres_tables",
		"Tables of a PostgreSQL database with their size",
		{},
		() =>
			sh`-c ${"SELECT schemaname, relname AS table, n_live_tup AS about_rows, pg_size_pretty(pg_total_relation_size(relid)) AS size FROM pg_stat_user_tables ORDER BY 1, 2"}`,
	),
	postgres(
		"postgres_describe",
		"Columns, indexes and rules of a table",
		{ table: name("The table") },
		({ table }) => sh`-c ${`\\d+ ${table}`}`,
		{ words: "postgresql schema" },
	),
	postgres(
		"postgres_query",
		"Look something up. It cannot change anything",
		{ sql: SQL },
		({ sql }) => sh`-c "SET default_transaction_read_only = on" -c ${sql}`,
		{ words: "postgresql select" },
	),
	postgres(
		"postgres_run",
		"Change a database with SQL, all of it or nothing",
		{ sql: SQL },
		({ sql }) => sh`-1 -c ${sql}`,
		{ words: "postgresql insert update create" },
	),
	postgres(
		"postgres_run_file",
		"Run a file with SQL, all of it or nothing",
		{ file: path("The .sql file") },
		({ file }) => sh`-1 -f - < ${file}`,
		{ words: "postgresql migration" },
	),
	postgres(
		"postgres_activity",
		"What a PostgreSQL server does now",
		{},
		() =>
			sh`-c ${"SELECT pid, usename, state, now() - query_start AS since, left(query, 80) AS query FROM pg_stat_activity WHERE datname IS NOT NULL ORDER BY query_start"}`,
		{ words: "postgresql slow locks" },
	),
	postgres(
		"postgres_explain",
		"Why a query is slow",
		{ sql: text("One SELECT") },
		({ sql }) =>
			sh`-c "SET default_transaction_read_only = on" -c ${`EXPLAIN (ANALYZE, BUFFERS) ${sql}`}`,
		{ words: "postgresql performance" },
	),
	tool(
		"postgres_dump",
		"Save a PostgreSQL database to a file",
		{
			to: path("New file"),
			url: PG,
			database: name("Which database, when no address is given", "app"),
		},
		({ to, url, database }) =>
			sh`${url ? sh`pg_dump --no-owner ${url}` : sh`sudo -n -u postgres pg_dump --no-owner ${database}`} > ${to} && ls -l ${to}`,
		{ needs: "pg_dump", timeout: 600, words: "postgresql backup export" },
	),
	mysql(
		"mysql_databases",
		"Databases of a MySQL or MariaDB server",
		{},
		() => sh`-e "SHOW DATABASES"`,
	),
	mysql(
		"mysql_tables",
		"Tables of a MySQL database",
		{ database: name("The database") },
		({ database }) => sh`-e "SHOW TABLE STATUS" ${database}`,
	),
	mysql(
		"mysql_describe",
		"How a MySQL table is built",
		{ database: name("The database"), table: name("The table") },
		({ database, table }) =>
			sh`-e ${`SHOW CREATE TABLE \`${table.replaceAll("`", "``")}\`\\G`} ${database}`,
		{ words: "mariadb schema" },
	),
	mysql(
		"mysql_query",
		"Look something up in MySQL. It cannot change anything",
		{ database: name("The database"), sql: SQL },
		({ database, sql }) =>
			sh`-e ${`SET SESSION TRANSACTION READ ONLY; ${sql}`} ${database}`,
		{ words: "mariadb select" },
	),
	mysql(
		"mysql_run",
		"Change a MySQL database with SQL",
		{ database: maybe(name("The database")), sql: SQL },
		({ database, sql }) => sh`-e ${sql} ${database}`,
		{ words: "mariadb insert update create" },
	),
	tool(
		"mysql_dump",
		"Save a MySQL database to a file",
		{ database: name("The database"), to: path("New file"), ...MY },
		({ database, to, login }) =>
			sh`${login ? raw("mysqldump") : raw("sudo -n mysqldump")} ${raw(login || "")} --single-transaction ${database} > ${to} && ls -l ${to}`,
		{ needs: "mysqldump", timeout: 600, words: "mariadb backup export" },
	),
	redis(
		"redis_info",
		"Whether Redis runs, its memory and number of keys",
		{},
		() =>
			sh`INFO | grep -E '^(redis_version|uptime_in_seconds|used_memory_human|connected_clients|db[0-9]+)'`,
	),
	redis(
		"redis_keys",
		"Keys that match a pattern",
		{ pattern: text("Like user:*", "*") },
		({ pattern }) => sh`--scan --pattern ${pattern}`,
	),
	redis(
		"redis_get",
		"Value of a key, of any kind",
		{ key: text("The key") },
		({ key }) =>
			sh`EVAL ${"local k=KEYS[1] local t=redis.call('TYPE',k).ok if t=='string' then return redis.call('GET',k) elseif t=='hash' then return redis.call('HGETALL',k) elseif t=='list' then return redis.call('LRANGE',k,0,99) elseif t=='set' then return redis.call('SMEMBERS',k) elseif t=='zset' then return redis.call('ZRANGE',k,0,99,'WITHSCORES') else return t end"} 1 ${key}`,
	),
	redis(
		"redis_set",
		"Set a key",
		{
			key: text("The key"),
			value: text("The value"),
			seconds: maybe(num("Forget it after this time")),
		},
		({ key, value, seconds }) =>
			sh`SET ${key} ${value} ${option("EX", seconds)}`,
	),
	redis(
		"redis_delete",
		"Delete a key",
		{ key: text("The key") },
		({ key }) => sh`DEL ${key}`,
	),
	mongo(
		"mongo_collections",
		"Collections of a MongoDB database",
		{},
		() =>
			"db.getCollectionInfos().map(c => c.name + '  ' + db.getCollection(c.name).estimatedDocumentCount()).join('\\n')",
	),
	mongo(
		"mongo_find",
		"Documents that match a filter",
		{
			collection: name("The collection"),
			filter: text("Filter as JSON", "{}"),
			limit: num("How many", 20),
		},
		({ collection, filter, limit }) =>
			`EJSON.stringify(db.getCollection(${JSON.stringify(collection)}).find(EJSON.parse(${JSON.stringify(filter)})).limit(${limit}).toArray(), null, 1)`,
	),
	mongo(
		"mongo_insert",
		"Add documents",
		{ collection: name("The collection"), documents: text("A JSON array") },
		({ collection, documents }) =>
			`db.getCollection(${JSON.stringify(collection)}).insertMany(EJSON.parse(${JSON.stringify(documents)}))`,
	),
	mongo(
		"mongo_update",
		"Change documents that match a filter",
		{
			collection: name("The collection"),
			filter: text("Filter as JSON"),
			change: text('Like {"$set": {"paid": true}}'),
		},
		({ collection, filter, change }) =>
			`db.getCollection(${JSON.stringify(collection)}).updateMany(EJSON.parse(${JSON.stringify(filter)}), EJSON.parse(${JSON.stringify(change)}))`,
	),
	mongo(
		"mongo_delete",
		"Delete documents that match a filter",
		{ collection: name("The collection"), filter: text("Filter as JSON") },
		({ collection, filter }) =>
			`db.getCollection(${JSON.stringify(collection)}).deleteMany(EJSON.parse(${JSON.stringify(filter)}))`,
	),
	tool(
		"supabase_query",
		"Ask a table of a Supabase project over its web address",
		{
			project: name("Like https://abc.supabase.co"),
			table: name("The table"),
			query: text("Like select=*&limit=10", "select=*&limit=10"),
			key_from: name("Environment variable that holds the key", "SUPABASE_KEY"),
			method: oneOf(["GET"], "Only reading", "GET"),
		},
		({ project, table, query, key_from }) => {
			if (!/^[A-Za-z_]\w*$/.test(key_from))
				throw new Error("key_from must be the name of a variable");
			return sh`[ -f .env ] && { set -a; . ./.env; set +a; }; key=$(printenv ${key_from}) || { echo "There is no "${key_from}; exit 1; }; curl -sS -m 30 -H "apikey: $key" -H "Authorization: Bearer $key" ${`${project.replace(/\/+$/, "")}/rest/v1/${encodeURIComponent(table)}?${query}`}`;
		},
		{ needs: "curl", words: "postgres rest" },
	),
];
