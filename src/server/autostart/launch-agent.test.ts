import { describe, expect, it } from "vitest";

import { BACKUP_INTERVAL_SECONDS, backupAgentPlist } from "./launch-agent.ts";

const INPUT = {
  workingDirectory: "/Users/me/code/job-digger",
  path: "/Users/me/.nvm/versions/node/v26.13.1/bin:/usr/local/bin:/usr/bin:/bin",
  logFile: "/Users/me/Library/Logs/job-digger/backup.log",
};

describe("backupAgentPlist", () => {
  it("is a launchd property list with the job label", () => {
    const plist = backupAgentPlist(INPUT);

    expect(plist).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n/);
    expect(plist).toContain("<!DOCTYPE plist");
    // A literal, not the constant: `backup:off` finds the installed job by this name.
    expect(plist).toContain(
      "<key>Label</key>\n    <string>local.job-digger.backup</string>",
    );
  });

  it("backs up Neon from the repository folder once Docker answers, at most once a day", () => {
    const plist = backupAgentPlist(INPUT);

    expect(plist).toContain(
      "<key>WorkingDirectory</key>\n    <string>/Users/me/code/job-digger</string>",
    );
    expect(plist).toContain("<string>/bin/sh</string>");
    expect(plist).toContain(
      "until docker info &gt;/dev/null 2&gt;&amp;1; do sleep 5; done; exec npm run db:backup:neon -- --if-due",
    );
  });

  it("tries on login and every hour: an interval missed in sleep is skipped, not caught up", () => {
    const plist = backupAgentPlist(INPUT);

    expect(plist).toContain("<key>RunAtLoad</key>\n    <true/>");
    expect(plist).toContain(
      `<key>StartInterval</key>\n    <integer>${BACKUP_INTERVAL_SECONDS}</integer>`,
    );
    expect(BACKUP_INTERVAL_SECONDS).toBe(3600);
  });

  it("is not restarted: the next interval is the retry", () => {
    expect(backupAgentPlist(INPUT)).not.toContain("KeepAlive");
  });

  it("gives the job the PATH where node, npm and docker live", () => {
    expect(backupAgentPlist(INPUT)).toContain(
      `<key>PATH</key>\n      <string>${INPUT.path}</string>`,
    );
  });

  it("writes both output streams to the log file", () => {
    const plist = backupAgentPlist(INPUT);

    expect(plist).toContain(
      `<key>StandardOutPath</key>\n    <string>${INPUT.logFile}</string>`,
    );
    expect(plist).toContain(
      `<key>StandardErrorPath</key>\n    <string>${INPUT.logFile}</string>`,
    );
  });

  it("escapes XML special characters in paths", () => {
    const plist = backupAgentPlist({
      ...INPUT,
      workingDirectory: "/Users/me/R&D <apps>",
    });

    expect(plist).toContain("<string>/Users/me/R&amp;D &lt;apps&gt;</string>");
  });
});
