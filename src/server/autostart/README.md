# src/server/autostart - the daily Neon backup

The Mac backs up the online database once a day through a LaunchAgent of the built-in `launchd`, with no new dependencies (task [7.06](../../../tasks/7.06-neon-data-migration.md)). Why the backups are needed, how to set them up, check them and restore from one: [db README](../db/README.md#backups-of-neon).

| File                   | Contents                                                                       |
| ---------------------- | ------------------------------------------------------------------------------ |
| `launch-agent.ts`      | `backupAgentPlist` - the job description for `launchd` (plist), `BACKUP_LABEL` |
| `launch-agent.test.ts` | What exactly goes into the plist                                               |
| `autostart.ts`         | The runner: `npm run backup:on`, `npm run backup:off`                          |

## How it works

- The job is `local.job-digger.backup` in `~/Library/LaunchAgents`. The `local.` prefix is there because the project has no domain like the usual `com.example.*`.
- On login and every hour (`RunAtLoad`, `StartInterval` 3600) it waits for Docker (`docker info`) and runs `npm run db:backup:neon -- --if-due`, so there is at most one backup a day. An hour that falls in sleep is skipped by `launchd`, not caught up (`man launchd.plist`), and the next one tries again.
- No `KeepAlive`: a failed backup is retried by the next interval.
- The job runs in the folder where `backup:on` was run and takes whatever code is checked out there, a task branch included. The installed plist keeps the command above until the next `backup:on`, so `db:backup:neon` and `--if-due` keep their names.
- `launchd` does not read `~/.zshrc`, so the job's `PATH` is written at `backup:on`: the folder of the `node` that ran the script (nvm) and the folder of `docker`. After changing the Node version, run `npm run backup:on` again.
- Docker Desktop has to be running: `pg_dump` comes from a throwaway `postgres:18` container.
- The log is `~/Library/Logs/job-digger/backup.log` (stdout and stderr together).

The job has run since 12.12.2026, since 22.12.2026 from the development folder. Not checked live: waiting while Docker is off.
