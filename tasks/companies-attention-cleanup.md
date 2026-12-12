# Порожня вкладка Needs attention

Робота з даними автора онлайн, поза етапами. Мета: у вкладці Needs attention не лишається жодної компанії. Спершу компанії з позначкою has errors, потім сторінки, які застосунок не читає (Unsupported page).

## Стан на 12.12.2026

Needs attention: 44 компанії, з них 6 з has errors, решта з непрочитаними сторінками. Джерела, що впали на останній перевірці (`/api/failed-sources`), перевірені запитами з Mac:

| Компанія | Джерело | Збій онлайн | З Mac | Висновок |
| --- | --- | --- | --- | --- |
| Boosta | `boosta.peopleforce.io/careers` | not-found | 404 | дошки більше нема; Greenhouse і BambooHR працюють — прибрати джерело |
| Innovecs | `job-boards.greenhouse.io/innovecs` | not-found | API 404 | компанія переїхала на Workable (джерело вже є) — прибрати Greenhouse |
| Quartsoft | `careers.quartsoft.com` | not-found | 200 | та сама PeopleForce-дошка, що й `quartsoft.peopleforce.io` (працює) — прибрати дубль |
| Brainrocket | `job-boards.eu.greenhouse.io/brainrocketltd` (+ дубль з `?gh_src=myjobs.greenhouse`) | unreadable | API 200 | парсер не приймає EU-хост; прибрати дубль з `gh_src` |
| Hacksawgaming | `hacksawoperations.bamboohr.com/careers` | bad-status 500 | 200 | лише з Vercel; останній успіх — ще локальна перевірка |
| Brainstack | `brainstack.bamboohr.com/careers` | bad-status 500 | 200 | так само, has errors ще нема (один збій) |
| SoftServe | дві власні сторінки на `career.softserveinc.com` | unreadable | 302 на себе, з cookie 403 | сайт увімкнув захист від ботів; обходити не можна (CLAUDE.md, Security) |
| Yozmatech | `yozmatech.com/careers` | bad-status 403 | 403 | схоже на захист, поки один збій |

BambooHR у Boosta і Brainrocket онлайн працює, тож 500 — або тимчасовий збій, або блокування IP дата-центрів частиною сайтів ([7.16](7.16-datacenter-ip-sites.md)).

Greenhouse EU: `boards-api.greenhouse.io/v1/boards/brainrocketltd/jobs` віддає 13 вакансій з посиланнями на `job-boards.eu.greenhouse.io`, тобто звичайне API обслуговує і EU-дошки. У 3.06 EU-хост виключили, бо API не було підтверджене (`BOARD_HOSTS` у `src/server/parsers/greenhouse.ts`).

## Кроки

- [ ] Автор чистить дані через Edit: Boosta (PeopleForce), Innovecs (Greenhouse), Quartsoft (`careers.quartsoft.com`), Brainrocket (дубль з `gh_src`)
- [ ] Окрема задача з кодом: Greenhouse EU-хост (тест, збережена відповідь, `platform.ts` і пошук за назвою — за чеклістом «How to add a platform», де стосується)
- [ ] BambooHR 500: подивитися через пару днів, чи повторюється; якщо так — у 7.16
- [ ] SoftServe і Yozmatech: рішення автора — Link only чи видалити сторінки
- [ ] Unsupported-сторінки (38 компаній): переглянути кожну, згрупувати (власний сайт, невідома ATS, захист), запропонувати парсер, рецепт власної сторінки або Link only
- [ ] Needs attention порожня
