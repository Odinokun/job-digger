# Без ручних pull і migrate після merge

**Поза етапами** · рішення автора з розмови

Після кожного merge автор робив два ручні кроки: `git pull --ff-only` у клоні `job-digger-app` і `npm run db:migrate` у базі розробки. Забудеш — щось тихо ламається: dev-база без нової колонки (так уже було з 0016), бекап зі старого коду.

## Рішення автора (13.12.2026)

- **Міграції бази розробки — самі перед `npm run dev`**, скриптом `predev` ([npm scripts](https://docs.npmjs.com/cli/v11/using-npm/scripts#npm-run-user-defined)). Невдала міграція зупиняє npm ([Exiting](https://docs.npmjs.com/cli/v11/using-npm/scripts#exiting)), тож dev не стартує на старій схемі. Ціна: коли `npm run dev` запускає Claude, база розробки теж мігрує; прямий `npm run db:migrate` для Claude лишається забороненим.
- **Pull у клоні — лише після merge, що змінив код бекапу** (`backup.ts`, `backup-plan.ts`, `neon.ts`, `src/server/autostart/`). Код бекапу використовує тільки вбудовані модулі Node, `pg_dump` знімає всю базу незалежно від схеми, тож `npm ci` не потрібен ніколи.
- **Раз на 2 тижні Claude читає `~/Library/Logs/job-digger/backup.log`.** Якщо останній вдалий бекап старший за два дні — автор робить бекап руками, CSV export у Settings і pull у клоні.

## Кроки

- [x] `predev` у `package.json`
- [x] Документація: README (Running locally), `src/server/db/README.md`, `.claude/README.md`, `WORKING-INSTANCE.md` (Updating), CLAUDE.md
- [x] Ручна перевірка: `npm run dev` спершу виконав `drizzle-kit migrate` («migrations applied successfully»), потім `next dev`; сам сервер не піднявся лише тому, що вже працював dev автора на 3000
