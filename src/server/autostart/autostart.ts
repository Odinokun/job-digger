/**
 * The daily Neon backup as a job of macOS `launchd` (task 7.06):
 *
 * - `npm run backup:on` - write the LaunchAgent and start it now;
 * - `npm run backup:off` - stop the job and remove it.
 *
 * The LaunchAgent remembers the folder it was turned on from and runs the code
 * checked out there. A helper script, never imported into the app.
 */
import { execFileSync } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { BACKUP_LABEL, backupAgentPlist } from "./launch-agent.ts";

const home = os.homedir();
const plistFile = path.join(
  home,
  "Library/LaunchAgents",
  `${BACKUP_LABEL}.plist`,
);
const logFile = path.join(home, "Library/Logs/job-digger/backup.log");
const domain = `gui/${os.userInfo().uid}`;
const service = `${domain}/${BACKUP_LABEL}`;

const command = process.argv[2];

switch (command) {
  case "backup-on":
    await turnOn();
    break;
  case "backup-off":
    await turnOff();
    break;
  default:
    throw new Error(
      `Unknown command "${command}": use backup-on or backup-off`,
    );
}

async function turnOn(): Promise<void> {
  // `node` is the one running this script (from nvm), `docker` as the terminal
  // sees it. After changing the Node version the job has to be turned on again.
  const docker = run("/bin/sh", ["-c", "command -v docker"]);
  const searchPath = [
    ...new Set([
      path.dirname(process.execPath),
      path.dirname(docker),
      "/usr/bin",
      "/bin",
    ]),
  ].join(":");

  await mkdir(path.dirname(plistFile), { recursive: true });
  await mkdir(path.dirname(logFile), { recursive: true });
  await writeFile(
    plistFile,
    backupAgentPlist({
      workingDirectory: process.cwd(),
      path: searchPath,
      logFile,
    }),
  );

  // Turning it on again replaces the old job: first remove it if it exists.
  launchctl(["bootout", service], { mayFail: true });
  launchctl(["bootstrap", domain, plistFile]);
  console.log("Daily Neon backup is on, log:", logFile);
}

async function turnOff(): Promise<void> {
  launchctl(["bootout", service], { mayFail: true });
  await rm(plistFile, { force: true });
  console.log("Daily Neon backup is off.");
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
