// Runs a command that dies with --watch-pid. Playwright SIGKILLs its runner without
// reaping the web server, which would otherwise keep the port bound.
import { spawn } from "node:child_process";

const argv = process.argv.slice(2);
const sep = argv.indexOf("--");
const watchPid = Number(argv[argv.indexOf("--watch-pid") + 1]);
const cmd = argv.slice(sep + 1);
if (sep < 0 || !cmd.length || !Number.isInteger(watchPid) || watchPid <= 0) {
  console.error("usage: e2e-server.mjs --watch-pid <pid> -- <command...>");
  process.exit(2);
}

const child = spawn(cmd[0], cmd.slice(1), { stdio: ["inherit", "inherit", "inherit"] });

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  child.kill("SIGTERM");
  setTimeout(() => child.kill("SIGKILL"), 3000).unref();
}

child.on("exit", (code, signal) => process.exit(stopping ? 0 : (code ?? (signal ? 1 : 0))));
child.on("error", (e) => {
  console.error(e.message);
  process.exit(1);
});

for (const s of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(s, stop);

setInterval(() => {
  try {
    process.kill(watchPid, 0);
  } catch (e) {
    if (e.code === "ESRCH") stop();
  }
}, 500);

// The parent may signal as soon as it reads this line, so every handler
// must already be installed; a signal before them kills this wrapper and orphans the child.
console.log(`child ${child.pid}`);
