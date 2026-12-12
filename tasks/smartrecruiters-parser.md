# Парсер SmartRecruiters

Парсер, поза етапами. Виріс з [companies-attention-cleanup](companies-attention-cleanup.md): два справжні джерела на SmartRecruiters лежали як Unsupported.

## Навіщо

- Playtech: `careers.smartrecruiters.com/Playtech`, 95 вакансій (12.12.2026). Посилання на вакансії стоять на `playtechpeople.com/jobs-our/`.
- Evolution: `careers.smartrecruiters.com/Evolution`, 281 вакансія (Мальта, Каунас — це Evolution Gaming). Сторінка `careers.evolution.com` малює список скриптом, тож Find pages його не бачить, адресу треба додати руками.

## Що зроблено (12.12.2026)

- `src/server/parsers/smartrecruiters.ts`: Posting API, сторінки по 100 через `offset`, зупинка на `totalFound`.
- Платформа `smartrecruiters`: `platform.ts`, міграція `0030_smartrecruiters_platform`, назва в перекладах, `board-url.ts`, `ownership.ts`; рядки прибрано з `known-ats.ts`.
- Пошуку за назвою нема: API відповідає 200 з порожнім списком на будь-яку назву.
- Ручна перевірка на справжній мережі: Playtech 95, Evolution 281 (3 сторінки, ~6 с), неіснуюча компанія — порожній список.

## Кроки

- [x] Документація API і перевірка реальними запитами
- [x] Збережена відповідь (без імен рекрутерів)
- [x] Парсер і тести (TDD)
- [x] Платформа, міграція, пошук сторінок
- [x] Документація
- [x] Ручна перевірка на справжній мережі
- [ ] Після деплою: замінити Unsupported-сторінки Playtech і Evolution на адреси SmartRecruiters (автор)
