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

## Unsupported-сторінки (13.12.2026)

Сторінки з Needs attention, які застосунок не читає. Розбір у три групи.

**Є ATS, яку читаємо, і поруч власна сторінка.** Власна сторінка нічого не додає: Link only: Canonical, Ciklum, Coventit, Elk Studios, Empat, Futurragroup, Growe, Hacksawgaming, Iconic21, Intellectsoft, Kissmyapps, Lynksen, Mwdn, Openbet, Pragmaticplaycareers, Pushgaming, Scompler, Solidgate, Star. Evolution і Playtechpeople: їхні сторінки `careers.smartrecruiters.com/...` досі Unsupported, хоча парсер SmartRecruiters з'явився в #197. Причина: `platform` записується один раз, коли сторінку зберігають (`src/lib/companies/platform.ts`), а міграція 0030 лише додала значення в enum. Сторінки, збережені до #197, лишились `unsupported`. Те саме чекає будь-який новий парсер: чекліст «How to add a platform» про вже збережені сторінки нічого не каже. Окремо: Sineeng → `jobs.ashbyhq.com/Sine%20Engineering`, Evolved Ideas → `secret-source.softgarden.io/en/vacancies` (додає автор).

**Майданчик без парсера:** DOU (Uklon, Unitedtech, Wltech), Comeet (Tango), join.com (Whow), Djinni (Insiders). Поки Link only.

**Лише власні сторінки (18 компаній).** Кожну сторінку завантажено з Mac з чесним User-Agent і пропущено через `findLinkGroups`, тобто через ту саму логіку, що й Read as list; потім відкрито в браузері.

| Компанія | Що на сторінці | Пропозиція |
| --- | --- | --- |
| Softswiss | `careers.softswiss.com/` віддає в HTML 26 вакансій групою `careers.softswiss.com/vacancies/`; `/vacancies/` лише 6 (решта на наступних сторінках) | Read as list на `careers.softswiss.com/`, сторінку `/vacancies/` видалити |
| MacPaw | `macpaw.com/careers` віддає в HTML 6 вакансій групою `macpaw.com/careers/`; `/careers-all` показує 13, але список малює JavaScript | Read as list на `/careers` (видно лише частину) або Link only на `/careers-all` — рішення автора |
| Epam | список (`/en/vacancy/...`) малює JavaScript | Link only, лишити одну з `ua`/`en` |
| Adidas | список малює JavaScript; є XML-фід `careers.adidas-group.com/jobs/feed.xml` (усі вакансії світу, 4,7 МБ, SuccessFactors) | Link only на сторінці з фільтром Technology, `/jobs` без фільтра видалити |
| Puma | список малює JavaScript | Link only |
| Playrix | `/job/open` у браузері має 27 вакансій, сервер отримує порожню заготовку (3 КБ); `/careers` і `/jobs` — «This page doesn't exist» | Link only на `/job/open`, `/careers` і `/jobs` видалити |
| Svitla | у браузері список `svitla.com/career/job/...`, сервер отримує заготовку 4,6 КБ без посилань | Link only на сторінці з фільтром країн, `/career/` видалити |
| Qatestlab | список (`/ua/career/...`) підвантажується після завантаження сторінки | Link only |
| Sigma | список (`/vacancy/...`) підвантажується після завантаження | Link only |
| Edvantis | справжня адреса `www.edvantis.com/careers/`; з Mac 403 і з `www`, і без | Link only |
| Rocknapps | 3 вакансії, але «View Details» — кнопки, не посилання | Link only |
| Ikg | вакансії ведуть на Deel (`jobs.deel.com/ikg-group/...`) і 104.com.tw, список малює JavaScript | Link only; парсер Deel — лише окремою задачею |
| Trust Sourcing | посилання «hot positions» на `trust.traffit.com` (Traffit, парсера нема) | Link only або замінити адресою Traffit |
| Evoplay | на `/career` списку вакансій нема взагалі; `/contacts/` — не сторінка вакансій | Link only на `/career`, `/contacts/` видалити |
| Yelk | списку вакансій нема | Link only |
| Unity Bars | три адреси — та сама сторінка, вакансій нема, лише пошта HR | Link only на `/vacancies`, `/careers` і `/jobs` видалити |
| Shouldcode | `/jobs` порожня, `/careers` малює JavaScript | Link only на `/careers`, `/jobs` видалити |
| Zone3000 | з Mac 403 на всіх трьох; `/careers` у браузері — «Page not found», вакансії лише в Telegram-каналі | Link only на одній адресі (яка з `/vacancies` і `/jobs` жива — не перевіряв), решту видалити |

Read as list читає лише те, що є в HTML: JavaScript застосунок не виконує ([own page](../src/server/parsers/README.md#own-page)). Тому для Epam, Puma, Playrix, Svitla, Qatestlab і Sigma рецепт не спрацює, хоча в браузері список видно.

## Кроки

- [x] Автор чистить дані через Edit: Boosta (PeopleForce), Innovecs (Greenhouse), Quartsoft (`careers.quartsoft.com`), Brainrocket (дубль з `gh_src`) (15.12.2026)
- [x] Окрема задача з кодом: Greenhouse EU-хост — [greenhouse-eu-host](greenhouse-eu-host.md) (12.12.2026)
- [x] BambooHR 500 (Hacksawgaming, Brainstack): перевірку перенесено в [7.16](7.16-datacenter-ip-sites.md) (22.12.2026)
- [x] SoftServe і Yozmatech: рішення автора — Link only чи видалити сторінки (15.12.2026)
- [x] Unsupported-сторінки: переглянути кожну, згрупувати (власний сайт, невідома ATS, захист), запропонувати парсер, рецепт власної сторінки або Link only (13.12.2026)
- [x] Автор застосовує розбір онлайн: Read as list для Softswiss (і MacPaw), видалення зайвих адрес, Link only — в самому кінці (15.12.2026)
- [x] Evolution і Playtechpeople: SmartRecruiters-сторінки збережені до парсера — рішення автора: окрема задача [redetect-platform-on-save](redetect-platform-on-save.md), після неї автор тисне Save у кожній
- [x] Needs attention порожня (автор підтвердив 15.12.2026)
