/**
 * The daily Neon backup described for macOS `launchd` - a LaunchAgent, a job of
 * the signed-in user (task 7.06). The keys were checked against
 * `man launchd.plist` on macOS.
 */

/** The job name in `launchd` and the file name in `~/Library/LaunchAgents`. */
export const BACKUP_LABEL = "local.job-digger.backup";

/**
 * How often the job tries, in seconds. `--if-due` makes it one backup a
 * day; trying every hour copes with a Mac that sleeps, since `launchd` skips an
 * interval that falls in sleep (`man launchd.plist`, StartInterval).
 */
export const BACKUP_INTERVAL_SECONDS = 3600;

export interface LaunchAgentInput {
  /** The repository folder: the job takes the code, `.env` and `.env.neon` from there. */
  workingDirectory: string;
  /**
   * The job's `PATH`: `launchd` does not read `~/.zshrc`, so without it it finds
   * neither `node` from nvm nor `docker`.
   */
  path: string;
  /** Where to write the job's stdout and stderr. */
  logFile: string;
}

/**
 * The job's script: wait for Docker, whose throwaway container runs `pg_dump`
 * (`src/server/db/neon.ts`), then back up Neon if a day has passed. An installed
 * job keeps this text until the next `npm run backup:on`.
 */
const BACKUP_SCRIPT =
  "until docker info >/dev/null 2>&1; do sleep 5; done; exec npm run db:backup:neon -- --if-due";

/**
 * The daily Neon backup as a LaunchAgent: on login and every hour, never
 * restarted on failure, since the next interval is the retry.
 */
export function backupAgentPlist({
  workingDirectory,
  path,
  logFile,
}: LaunchAgentInput): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>Label</key>
    <string>${xml(BACKUP_LABEL)}</string>
    <key>ProgramArguments</key>
    <array>
      <string>/bin/sh</string>
      <string>-c</string>
      <string>${xml(BACKUP_SCRIPT)}</string>
    </array>
    <key>WorkingDirectory</key>
    <string>${xml(workingDirectory)}</string>
    <key>EnvironmentVariables</key>
    <dict>
      <key>PATH</key>
      <string>${xml(path)}</string>
    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>StartInterval</key>
    <integer>${BACKUP_INTERVAL_SECONDS}</integer>
    <key>StandardOutPath</key>
    <string>${xml(logFile)}</string>
    <key>StandardErrorPath</key>
    <string>${xml(logFile)}</string>
  </dict>
</plist>
`;
}

function xml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
