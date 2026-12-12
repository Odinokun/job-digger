# Ashby з пробілом у назві і порожня дошка softgarden

Парсери, поза етапами. Виросла з [companies-attention-cleanup](companies-attention-cleanup.md): дві сторінки, додані 12.12.2026, одразу отримали has errors, хоча в браузері відкриваються.

## Що було

- Sineeng, `jobs.ashbyhq.com/Sine%20Engineering`: «Page not found». `ashbyBoard` брав з адреси закодований сегмент `Sine%20Engineering`, а запит кодував його ще раз — `Sine%2520Engineering`, і Ashby відповідав 404.
- Evolved Ideas, `secret-source.softgarden.io/en/vacancies`: «The page could not be read». Дошка зараз порожня, а порожня стара дошка не має `SG.allJobLocations` — лише блок «No job advertisements found». Парсер вважав таку сторінку зміненою версткою.

## Що зроблено (12.12.2026)

- `ashbyBoard` декодує сегмент.
- `parseSoftgardenBoard` дає нуль вакансій, коли на сторінці є `.job-search-panel .no-jobs`; сторінка без карти і без цього блоку лишається `unreadable`.
- Збережена справжня порожня дошка для тесту.
- Перевірка на справжній мережі: Sineeng — 47 вакансій, Evolved Ideas — 0 без помилки.

## Кроки

- [x] Тести (TDD) і виправлення
- [x] Документація
- [ ] Після деплою: Check now на Sineeng і Evolved Ideas (автор)
