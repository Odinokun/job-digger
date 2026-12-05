/**
 * Starting the working instance on macOS login (task 6.10):
 *
 * - `npm run autostart:on` - write the LaunchAgent and start it now;
 * - `npm run autostart:off` - stop the server and remove the autostart;
 * - `npm run app:restart` - restart the server after `npm run app:update`;
 * - `npm run backup:on` / `backup:off` - the daily Neon backup after the move
 *   online (task 7.06), a job of its own.
 *
 * It runs only from the clone on `main`, like `app:update`: the LaunchAgent
 * remembers the folder it was turned on from. A helper script, never imported
 * into the app.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  AUTOSTART_LABEL,
  BACKUP_LABEL,
  backupAgentPlist,
  type LaunchAgentInput,
  launchAgentPlist,
} from "./launch-agent.ts";

interface Job {
  label: string;
  plist: (input: LaunchAgentInput) => string;
  logName: string;
  /** Printed after turning it on. */
  onMessage: string;
}

/** The app server, started on login (task 6.10). */
const APP: Job = {
  label: AUTOSTART_LABEL,
  plist: launchAgentPlist,
  logName: "app.log",
  onMessage: "Autostart is on. Server: http://127.0.0.1:3100",
};

/** The daily Neon backup (task 7.06). */
const BACKUP: Job = {
  label: BACKUP_LABEL,
  plist: backupAgentPlist,
  logName: "backup.log",
  onMessage: "Daily Neon backup is on",
};

const command = process.argv[2];
const home = os.homedir();
const domain = `gui/${os.userInfo().uid}`;

switch (command) {
  case "on":
    await turnOn(APP);
    break;
  case "off":
    await turnOff(APP, "Autostart is off, server stopped.");
    break;
  case "restart":
    launchctl(["kickstart", "-k", service(APP)]);
    console.log("Restarted. Log:", logFile(APP));
    break;
  case "backup-on":
    await turnOn(BACKUP);
    break;
  case "backup-off":
    await turnOff(BACKUP, "Daily Neon backup is off.");
    break;
  default:
    throw new Error(
      `Unknown command "${command}": use on, off, restart, backup-on or backup-off`,
    );
}

function plistFile(job: Job): string {
  return path.join(home, "Library/LaunchAgents", `${job.label}.plist`);
}

function logFile(job: Job): string {
  return path.join(home, "Library/Logs/job-digger", job.logName);
}

function service(job: Job): string {
  return `${domain}/${job.label}`;
}

async function turnOn(job: Job): Promise<void> {
  const branch = run("git", ["branch", "--show-current"]);

  if (branch !== "main") {
    throw new Error(
      "Autostart jobs are turned on only on main, in the work clone",
    );
  }

  if (job === APP && !existsSync(".next/BUILD_ID")) {
    throw new Error("No production build here: run npm run app:update first");
  }

  // `node` is the one running this script (from nvm), `docker` as the terminal
  // sees it. After changing the Node version the autostart has to be turned on again.
  const docker = run("/bin/sh", ["-c", "command -v docker"]);
  const searchPath = [
    ...new Set([
      path.dirname(process.execPath),
      path.dirname(docker),
      "/usr/bin",
      "/bin",
    ]),
  ].join(":");

  const plist = plistFile(job);
  const log = logFile(job);

  await mkdir(path.dirname(plist), { recursive: true });
  await mkdir(path.dirname(log), { recursive: true });
  await writeFile(
    plist,
    job.plist({
      workingDirectory: process.cwd(),
      path: searchPath,
      logFile: log,
    }),
  );

  // Turning it on again replaces the old job: first remove it if it exists.
  launchctl(["bootout", service(job)], { mayFail: true });
  launchctl(["bootstrap", domain, plist]);
  console.log(`${job.onMessage}, log:`, log);
}

async function turnOff(job: Job, message: string): Promise<void> {
  launchctl(["bootout", service(job)], { mayFail: true });
  await rm(plistFile(job), { force: true });
  console.log(message);
}

function launchctl(
  args: string[],
  { mayFail = false }: { mayFail?: boolean } = {},
): void {
  try {
    execFileSync("launchctl", args, { stdio: mayFail ? "ignore" : "inherit" });
  } catch (error) {
    if (!mayFail) throw error;
  }
}

function run(file: string, args: string[]): string {
  return execFileSync(file, args, { encoding: "utf8" }).trim();
}
