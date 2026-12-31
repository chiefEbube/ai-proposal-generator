// Runs the migrations and database tests on a temporary local Postgres cluster.
// Needs initdb, pg_ctl and psql on PATH, or PG_BIN set to their folder.
// It does not touch the Supabase project.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const bin = (name: string) =>
  process.env.PG_BIN ? join(process.env.PG_BIN, name) : name;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer().on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() =>
        address && typeof address === "object"
          ? resolve(address.port)
          : reject(new Error("no free port")),
      );
    });
  });
}

async function main() {
  const dir = mkdtempSync(join(tmpdir(), "proposal-db-"));
  const data = join(dir, "data");
  const port = await freePort();
  const connection = [
    "-X", "-q", "-v", "ON_ERROR_STOP=1",
    "-h", "127.0.0.1", "-p", String(port), "-U", "postgres", "-d", "postgres",
  ];
  const env = { ...process.env, PGCLIENTENCODING: "UTF8" };
  const psql = (...args: string[]) =>
    execFileSync(bin("psql"), [...connection, ...args], {
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    });
  const psqlAsync = (sql: string) =>
    new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
      const child = spawn(bin("psql"), [...connection, "-c", sql], { env });
      let stderr = "";
      child.stderr.on("data", (chunk) => (stderr += chunk));
      child.stdout.resume();
      child.on("error", reject);
      child.on("close", (code) => resolve({ code, stderr }));
    });

  let started = false;
  try {
    execFileSync(
      bin("initdb"),
      ["-D", data, "-U", "postgres", "--auth=trust", "-E", "UTF8", "--no-locale"],
      { stdio: "pipe" },
    );
    const socket = process.platform === "win32" ? "" : ` -k ${dir}`;
    // stdio must be ignored: on Windows the server would hold the pipes open.
    execFileSync(
      bin("pg_ctl"),
      ["start", "-w", "-D", data, "-l", join(dir, "server.log"),
        "-o", `-p ${port} -h 127.0.0.1${socket}`],
      { stdio: "ignore" },
    );
    started = true;

    const migrations = readdirSync("supabase/migrations")
      .filter((name) => name.endsWith(".sql"))
      .sort()
      .map((name) => join("supabase/migrations", name));
    for (const file of ["supabase/tests/stubs.sql", ...migrations]) {
      psql("-f", file);
    }
    psql("-o", join(dir, "results.txt"), "-f", "supabase/tests/security.test.sql");

    await checkDoubleSend(psql, psqlAsync);
    console.log("PASS: database tests");
  } finally {
    if (started) {
      execFileSync(bin("pg_ctl"), ["stop", "-D", data, "-m", "fast", "-w"], {
        stdio: "ignore",
      });
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

/** Two requests at the same moment: only one may approve, and one send. */
async function checkDoubleSend(
  psql: (...args: string[]) => string,
  psqlAsync: (sql: string) => Promise<{ code: number | null; stderr: string }>,
) {
  const value = (sql: string) => psql("-t", "-A", "-c", sql).trim();
  const admin = "00000000-0000-0000-0000-00000000000a";
  const id = value(`select (public.create_proposal('${admin}')).id`);
  value(`select public.save_proposal('${admin}', '${id}', 1, 'generate', p_content => '{}')`);
  value(`select public.transition_proposal('${admin}', '${id}', 'pending_approval')`);
  const approve = `select public.transition_proposal('${admin}', '${id}', 'approved', p_version => 2)`;
  await onlyOne(approve, "approved", "cannot move from approved to approved");

  const send = `select public.transition_proposal('${admin}', '${id}', 'sending', p_pdf_path => 'a.pdf')`;
  await onlyOne(send, "sending", "cannot move from sending to sending");

  async function onlyOne(call: string, event: string, refusal: string) {
    // The first caller stays inside its transaction while the second tries.
    const first = psqlAsync(`begin; ${call}; select pg_sleep(2); commit;`);
    const sleeping = "select count(*) from pg_stat_activity where wait_event = 'PgSleep'";
    for (let attempt = 0; value(sleeping) === "0"; attempt++) {
      if (attempt > 50) throw new Error(`double ${event}: first call never started`);
      await sleep(50);
    }
    const second = await psqlAsync(call);
    const winner = await first;

    const logged = value(
      `select count(*) from public.proposal_log where proposal_id = '${id}' and event = '${event}'`,
    );
    if (
      winner.code !== 0 ||
      second.code === 0 ||
      !second.stderr.includes(refusal) ||
      logged !== "1"
    ) {
      throw new Error(
        `double ${event}: first=${winner.code} second=${second.code} logged=${logged}\n${winner.stderr}${second.stderr}`,
      );
    }
  }
}

main().catch((error) => {
  console.error("FAIL: database tests");
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
