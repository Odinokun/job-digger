# Greenhouse EU-дошки

Парсер, поза етапами. Виросла з [companies-attention-cleanup](companies-attention-cleanup.md): Brainrocket онлайн має has errors, бо його дошка на `job-boards.eu.greenhouse.io`.

## Проблема

Адресу `job-boards.eu.greenhouse.io/brainrocketltd` застосунок розпізнає як Greenhouse (`platform.ts` порівнює суфікс `greenhouse.io`), але парсер її не приймає: `BOARD_HOSTS` у `src/server/parsers/greenhouse.ts` має лише `job-boards.greenhouse.io` і `boards.greenhouse.io`. Перевірка дає `unreadable`.

У 3.06 EU-хост виключили, бо API для нього не було підтверджене.

## Що з'ясовано (12.12.2026)

- `boards-api.greenhouse.io/v1/boards/brainrocketltd/jobs` віддає 200 і вакансії EU-дошки.
- `boards-api.eu.greenhouse.io` не існує (DNS не знаходить хост).
- `boards.eu.greenhouse.io/{board}` перенаправляє (301) на `job-boards.eu.greenhouse.io/{board}`, той віддає 200.
- Документація Job Board API (docs.greenhouse.io/job-board.html) про EU нічого не каже, єдиний хост у ній — `boards-api.greenhouse.io`.

## Що робимо

- `BOARD_HOSTS` приймає ще `job-boards.eu.greenhouse.io` і `boards.eu.greenhouse.io`; запит іде на той самий `boards-api.greenhouse.io`.
- Пошук за назвою не міняється: він перевіряє дошку через той самий API, тож EU-дошку і так знаходить, а пропонує звичайну адресу.
- Міграції нема: платформа та сама.

## Кроки

- [x] Тест: токен з EU-адреси (TDD)
- [x] Тест: читання EU-адреси через збережену відповідь
- [x] Документація парсера
