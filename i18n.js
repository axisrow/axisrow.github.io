(function () {
  "use strict";

  // Flat dictionaries keyed by "section.item" — meaningful, grouped keys
  // rather than key1/key2 so the mapping to markup stays legible. index.html
  // ships English text inline (also what tests/site-smoke.test.mjs pins), so
  // the "en" dictionary below must mirror that literal markup exactly — it is
  // the no-op fallback language, not a translation target. "ru", "zh", and
  // "hi" carry real translations. Every data-i18n / data-i18n-attr /
  // data-i18n-meta key used in index.html (and mirrored in
  // profile/sync/templates/*.j2) must exist in every language.
  var DICTIONARIES = {
    en: {
      "meta.title": "axisrow — Python engineer",
      "meta.description": "Python engineer building AI agent tooling, automation, and data systems. {prs} merged upstream PRs · {stars} stars · {starred} starred projects.",
      "meta.ogTitle": "axisrow — Python engineer",
      "meta.ogDescription": "AI agent tooling, automation, and data systems. {prs} merged upstream PRs · {stars} stars · {starred} starred projects.",
      "meta.twitterTitle": "axisrow — Python engineer",
      "meta.twitterDescription": "AI agent tooling, automation, and production Python systems.",

      "topbar.brand": "axisrow — back to top",
      "topbar.menuOpen": "Open section navigation",
      "topbar.menuClose": "Close section navigation",
      "topbar.nav": "Section navigation",
      "topbar.skin": "Site skin",
      "topbar.skinOriginal": "Original",
      "topbar.theme": "Colour theme",
      "topbar.themeSystem": "System",
      "topbar.themeLight": "Light",
      "topbar.themeDark": "Dark",
      "topbar.language": "Language",
      "topbar.github": "GitHub",

      "nav.stars": "Stars",
      "nav.projects": "Projects",
      "nav.opensource": "Open Source",
      "nav.experience": "Experience",
      "nav.about": "About",
      "nav.contact": "Contact",

      "hero.availability": "Available for selected projects",
      "hero.lead": "I build Python tools that search Telegram archives, automate ad reports and connect AI agents to your APIs.",
      "hero.viewWork": "View case studies",
      "hero.startConversation": "Get in touch",
      "hero.statsLabel": "Open-source statistics",
      "hero.starsLabel": "Stars incl. forks",
      "hero.prsLabel": "Merged PRs",
      "hero.starredLabel": "Original repos with stars",
      "hero.footEffect": "Canvas 2D / Metaballs",
      "hero.footScroll": "Scroll to explore ↓",

      "stars.eyebrow": "Momentum",
      "stars.title": "Star history",
      "stars.sectionNote": "The chart keeps stars on original repositories even after removal. Tracking began on ",
      "stars.currentLabel": "cumulative",
      "stars.chartTitle": "Recorded stars on original repositories since {startDate}",
      "stars.chartDesc": "The chart ends at {count} stars on {endDate}.",
      "stars.explore": "Explore stars by date",
      "history.tabs": "Activity history",
      "history.stars": "Stars",
      "history.prs": "Merged PRs",
      "pr.history.title": "Merged PR history",
      "pr.history.note": "Merged pull requests per calendar day in public repositories, from the first merge on {first} to the snapshot on {last}. Days without merges are included.",
      "pr.history.scope": "Asia/Shanghai (UTC+8). The night window is 6 of 24 hours: a fixed reporting interval, not evidence of sleep. Own repositories include pull requests opened by other accounts.",
      "pr.history.day": "Day 08:00–02:00",
      "pr.history.night": "Night 02:00–08:00",
      "pr.history.average": "7-day average",
      "pr.history.period": "Shown period",
      "pr.history.range": "{n} days",
      "pr.history.zoomIn": "Zoom in",
      "pr.history.zoomOut": "Zoom out",
      "pr.history.scroll": "Daily timeline, scrolls sideways",
      "pr.history.explore": "Explore merged PRs by date",
      "pr.history.perDay": "Average per day",
      "pr.history.change": "Against the period before",
      "pr.history.value": "{date}: {count} merged PRs, {night} at night, {up} upstream",
      "pr.history.detail": "night {night} · upstream {up}",
      "pr.history.status": "{from} – {to}: {merged} merged PRs, day {day}, night {night}",
      "pr.history.chartTitle": "Merged pull requests per day, Asia/Shanghai",
      "pr.history.chartDesc": "{merged} merged pull requests from {first} to {last}, on {active} of {days} days. Busiest day: {peakDate} with {peak}. {night} were merged between 02:00 and 08:00.",
      "pr.history.table": "Merged PRs month by month",
      "pr.history.month": "Month",
      "pr.history.open": "Open the daily timeline",
      "pr.hour.range": "7 days · hourly",
      "pr.hour.coverage": "Snapshot {asOf} (Asia/Shanghai, UTC+8). Seven days of hourly data; scroll or zoom to explore. The last hour is partial; later hours are not covered.",
      "pr.hour.scroll": "Hourly timeline, scrolls sideways",
      "pr.hour.explore": "Explore merged PRs by hour (Shanghai)",
      "pr.hour.average": "Average per hour",
      "pr.hour.day": "Day",
      "pr.hour.night": "Night",
      "pr.hour.detail": "{kind} · upstream {up}",
      "pr.hour.value": "{date} Shanghai: {count} merged PRs, {kind}, {up} upstream",
      "pr.hour.table": "Merged PRs hour by hour",
      "pr.hour.time": "Hour (Shanghai)",
      "pr.hour.period": "Day or night",
      "pr.hour.partial": "partial",
      "pr.hour.chartTitle": "Merged PRs per hour, Asia/Shanghai",
      "pr.hour.chartDesc": "168 hourly buckets (7 days) through {asOf}, Asia/Shanghai. Last hour partial; later hours not covered.",

      "month.Jan": "Jan",
      "month.Feb": "Feb",
      "month.Mar": "Mar",
      "month.Apr": "Apr",
      "month.May": "May",
      "month.Jun": "Jun",
      "month.Jul": "Jul",
      "month.Aug": "Aug",
      "month.Sep": "Sep",
      "month.Oct": "Oct",
      "month.Nov": "Nov",
      "month.Dec": "Dec",

      "projects.eyebrow": "Selected Work",
      "projects.title": "Automation in practice",
      "projects.notePrefix": "More tools on ",
      "projects.viewRepository": "View repository ↗",

      "projects.filterAll": "All",
      "projects.filterLabel": "Filter projects by category",
      "projects.group.integrations": "Integrations",
      "projects.group.agent-tooling": "Agent Tooling",
      "projects.group.evaluation-data": "Evaluation & Data",
      "projects.desc.tg_content_factory": "Collect Telegram messages and search across channels from the command line.",
      "projects.desc.yandex-direct-mcp-plugin": "Ask Claude Code for a Yandex Direct campaign report in plain language.",
      "projects.desc.direct-cli": "CLI for Yandex.Direct.",
      "projects.desc.hhru": "Job-search automation for hh.ru — vacancies, responses, and resume boosting via Playwright.",
      "projects.desc.gemini-webapi-mcp": "Fork of AndyShaman’s Gemini MCP server for chat and image generation.",
      "projects.desc.clihost": "Self-hosting / proxy CLI, security-hardened.",
      "projects.desc.claude-code-cycle-review-skill": "Automated PR review cycle for Claude Code.",
      "projects.desc.claude_code_gmail_plugin": "Gmail plugin for Claude Code.",
      "projects.desc.zai-codex-helper": "Switch Codex between Z.ai and OpenAI from the terminal.",
      "projects.desc.ccusage-dashboard": "Hourly cost dashboard for Claude Code and Codex usage.",
      "projects.desc.llm_benchmark": "LLM benchmark harness.",
      "projects.case.tag": "Case study",
      "projects.case.taskLabel": "The task",
      "projects.case.builtLabel": "What was built",
      "projects.case.resultLabel": "Result",
      "projects.case.roleLabel": "My role",
      "projects.case.fullSizeDiagram": "Expand workflow",
      "projects.case.tg_content_factory.task": "Find mentions of a product across multiple Telegram channels without scrolling through each chat.",
      "projects.case.tg_content_factory.built": "I built a Python CLI that collects messages into SQLite, indexes text with FTS5 and supports multiple accounts.",
      "projects.case.tg_content_factory.result": "One query searches the collected history. The same command works in a terminal or as part of an agent workflow.",
      "projects.case.tg_content_factory.imageAlt": "Example tg-agent commands to collect a channel and search for Python in its history.",
      "projects.case.tg_content_factory.role": "Designed the storage model, Telegram integration and CLI.",
      "projects.case.tg_content_factory.step1": "Select channels",
      "projects.case.tg_content_factory.step2": "Collect and index messages",
      "projects.case.tg_content_factory.step3": "Search the local archive",
      "projects.case.yandex-direct-mcp-plugin.task": "Check weekly ad spend across campaigns without opening each one in Yandex Direct.",
      "projects.case.yandex-direct-mcp-plugin.built": "I built an MCP server that connects Claude Code to Yandex Direct via OAuth and exposes campaigns, budgets and reports.",
      "projects.case.yandex-direct-mcp-plugin.result": "An analyst can request a date range in chat and compare campaign costs using data returned by the API.",
      "projects.case.yandex-direct-mcp-plugin.imageAlt": "MCP calls for campaign data and report documentation.",
      "projects.case.yandex-direct-mcp-plugin.role": "Designed the tool interface, OAuth flow and plugin packaging.",
      "projects.case.yandex-direct-mcp-plugin.step1": "Ask about weekly spend",
      "projects.case.yandex-direct-mcp-plugin.step2": "Request a campaign report",
      "projects.case.yandex-direct-mcp-plugin.step3": "Compare costs in chat",
      "projects.case.package": "Install from PyPI ↗",
      "projects.case.catalog": "Tool reference ↗",
      "projects.case.close": "Close diagram",
      "projects.readCase": "Read case study",

      "opensource.eyebrow": "Contributions",
      "opensource.title": "Changes merged upstream",
      "opensource.note": "Browse the code, tests and documentation accepted by maintainers.",
      "opensource.ariaLabel": "Merged upstream contributions",
      "opensource.prsLabel": "merged upstream PRs",
      "opensource.row1Desc": "Fixed unnecessary sign-in prompts during background Ollama refreshes.",
      "opensource.row1Status": "Merged · PR #2814 ↗",
      "opensource.row2Desc": "Retry transient network errors.",
      "opensource.row2Status": "Merged · PR #2627 ↗",
      "opensource.row3Desc": "Cut the cold build from 75 to 43 seconds on an Apple M5 by removing unused dependencies.",
      "opensource.row3Status": "Merged · PR #175 ↗",
      "opensource.row4Desc": "Multiline submit and safer permission handling.",
      "opensource.row4Status": "Merged · PR #2357 ↗",
      "opensource.row5Desc": "ZCode SQLite usage adapter and report/test integration.",
      "opensource.row5Status": "Co-author · PR #1675 ↗",
      "opensource.row6Desc": "Forks rendered as an editable glyph in the status line.",
      "opensource.row6Status": "Merged · PR #617 ↗",
      "opensource.featuredNote": "Selected fixes and features. Search all contributions by repository below.",
      "opensource.allSummary": "All {count} merged pull requests",
      "opensource.roleFeatured": "Featured",
      "opensource.roleCoauthor": "Co-author",
      "opensource.more": "Show more PRs",
      "opensource.unavailable": "Link unavailable",
      "opensource.search": "Search by repository, PR number or title",
      "opensource.matches": "Matching PRs",
      "opensource.empty": "No matches. Try another search.",

      "pr.eyebrow": "Verified pull-request counts",
      "pr.snapshot": "Snapshot taken at {time}, from the GitHub API; public repositories only",
      "pr.unknown": "Pull-request counts are not available yet: the public dataset has not been collected. No number is shown until it can be verified.",
      "pr.countsTitle": "Merged and closed pull requests",
      "pr.tableCaption": "Merged and closed pull requests by scope and period",
      "pr.theadScope": "Scope",
      "pr.mergedTotal": "merged pull requests, all time",
      "pr.split": "own repositories {own} · upstream {up}",
      "pr.scope.own": "Own repositories",
      "pr.scope.upstream": "Upstream",
      "pr.byAccount": "opened by the {handle} account: {mine} · by other accounts: {others}",
      "pr.unverified": "{n} registered upstream PRs are not shown or counted on this page: their repository is not public or GitHub no longer confirms the merge.",
      "pr.period.day": "24 h",
      "pr.period.week": "7 days",
      "pr.period.month": "30 days",
      "pr.period.all": "All time",
      "pr.row.ownMerged": "Own repositories — merged",
      "pr.row.ownClosed": "Own repositories — closed without merge",
      "pr.row.upMerged": "Upstream — merged",
      "pr.row.upClosed": "Upstream — closed without merge",
      "pr.row.totalClosed": "Closed in total (merged + closed without merge)",
      "pr.row.totalMerged": "Total, equal to merged",
      "pr.definitions": "Merged: GitHub records a merge time. Closed without merge: closed and never merged, not counted as accepted. Open pull requests are not counted. Every window runs back from the snapshot time.",
      "pr.hoursTitle": "Merged PRs by day and night",
      "pr.lead": "I do not just talk about agentic development. I work this way myself: agents can keep working on tasks while I sleep.",
      "pr.hoursPeriod": "Asia/Shanghai (UTC+8) · {first} – {last} · {merged} merged PRs",
      "pr.nightOf": "of {merged} merged PRs fall between 02:00 and 08:00",
      "pr.nightNote": "a fixed reporting interval, not a record of sleep",
      "pr.disclaimer": "The timeline shows when GitHub recorded each public merge. A merge timestamp is not a measure of working hours or agent runtime, and not proof of sleep or round-the-clock activity.",
      "pr.hoursTable": "Merged PRs hour by hour",
      "pr.theadHour": "Hour, Asia/Shanghai",
      "pr.theadMerged": "Merged PRs",
      "pr.nightTag": "night interval",
      "pr.triageTitle": "Merged PRs by official label",
      "pr.triageCaption": "Merged pull requests by label category, scope and total",
      "pr.theadCategory": "Category",
      "pr.theadAll": "Total",
      "pr.theadLabels": "Official labels behind the category",
      "pr.cat.feature": "feature",
      "pr.cat.bugfix": "bugfix",
      "pr.cat.regression": "regression",
      "pr.cat.other": "other",
      "pr.cat.undefined": "undefined",
      "pr.reasons": "Undefined: no label applied {label_not_applied} · repository has no matching label {no_matching_label} · conflicting labels {conflict} · not enough evidence {insufficient_evidence}",
      "pr.triageNote": "Only official GitHub labels decide a category; nothing is inferred from titles. A regression needs a regression label.",
      "pr.scopeNote": "Scope: {own} own repositories and {up} upstream repositories of the public portfolio; nothing else is counted.",
      "pr.scopeAllNote": "Scope: all {own} public own repositories and {up} upstream repositories in the verified registry; private repositories are excluded.",
      "pr.verify": "Check the same scope on GitHub. Its search index lags behind live data and files some merged PRs as unmerged, so its count can differ from this snapshot:",

      "experience.eyebrow": "Experience",
      "experience.title": "Engineering experience",
      "experience.item1Title": "Open-Source Contributor",
      "experience.item1Period": "2024 — Present",
      "experience.item1Bullet1Suffix": "merged PRs across upstream projects.",
      "experience.item1Bullet2": "Added optional retries to yfinance so temporary network errors need not interrupt data collection.",
      "experience.item1Bullet3": "Removed unused dependencies in BeamCraft, reducing a cold build from 75 to 43 seconds on an Apple M5.",
      "experience.item2Title": "Independent Python Engineer",
      "experience.item2Org": "Telegram automation · AI agent tooling · data & finance",
      "experience.item2Period": "2021 — Present",
      "experience.item2Bullet1": "Built and published tg-agent, a Python CLI for collecting and searching Telegram messages across accounts.",
      "experience.resume": "Print résumé / Save PDF",
      "experience.item2Bullet2": "Designed an MCP server for Yandex Direct, from OAuth sign-in to campaign reporting in Claude Code.",
      "experience.item2Bullet3": "Automated vacancy searches and application workflows on hh.ru with Playwright.",

      "about.eyebrow": "About",
      "about.title": "Calm systems for complicated work",
      "about.copy1": "I build AI agent tooling, Telegram automation, and data systems with a bias toward explicit behaviour, observable failures, and uneventful operations.",
      "about.copy2": "When a dependency needs a fix, I prefer contributing the improvement upstream instead of carrying a permanent local patch.",
      "about.stackLabel": "Working stack",

      "contact.availability": "Open to contributions, tooling, and select contract work",
      "contact.title": "Let’s discuss your project",
      "contact.copy": "Tell me what you do manually today and what you want to automate.",
      "contact.telegram": "Telegram ↗",
      "contact.github": "GitHub ↗",

      "footer.copyright": "© axisrow · 2026",
      "footer.effectsPrefix": "Canvas effects powered by ",
      "footer.effectsLink": "Demoscene Classics ↗",

      "common.copied": "Copied to clipboard!",

      "fx.title": "FX Playground",
      "fx.close": "Close panel",
      "fx.toggle": "Tune effects",
      "fx.speed": "Speed",
      "fx.animation": "Background animation",
      "fx.state.running": "Running",
      "fx.state.paused": "Paused",
      "fx.state.reduced": "System limit",
      "fx.state.unavailable": "Unavailable",
      "fx.reset": "Reset",
      "contact.copyEmail": "Copy email address",
    },
    ru: {
      "meta.title": "axisrow — Python-инженер",
      "meta.description": "Python-инженер: инструменты для AI-агентов, автоматизация и системы данных. {prs} PR, влитых в upstream · {stars} звёзд · {starred} проектов со звёздами.",
      "meta.ogTitle": "axisrow — Python-инженер",
      "meta.ogDescription": "Инструменты для AI-агентов, автоматизация и системы данных. {prs} PR, влитых в upstream · {stars} звёзд · {starred} проектов со звёздами.",
      "meta.twitterTitle": "axisrow — Python-инженер",
      "meta.twitterDescription": "Инструменты для AI-агентов, автоматизация и production-системы на Python.",

      "topbar.brand": "axisrow — наверх страницы",
      "topbar.menuOpen": "Открыть навигацию по разделам",
      "topbar.menuClose": "Закрыть навигацию по разделам",
      "topbar.nav": "Навигация по разделам",
      "topbar.skin": "Скин сайта",
      "topbar.skinOriginal": "Оригинал",
      "topbar.theme": "Цветовая тема",
      "topbar.themeSystem": "Системная",
      "topbar.themeLight": "Светлая",
      "topbar.themeDark": "Тёмная",
      "topbar.language": "Язык",
      "topbar.github": "GitHub",

      "nav.stars": "Звёзды",
      "nav.projects": "Проекты",
      "nav.opensource": "Open Source",
      "nav.experience": "Опыт",
      "nav.about": "Обо мне",
      "nav.contact": "Контакты",

      "hero.availability": "Беру проекты в разработку",
      "hero.lead": "Я Python-инженер. Автоматизирую поиск в Telegram и отчёты по рекламе, подключаю AI-агентов к вашим API.",
      "hero.viewWork": "Смотреть кейсы",
      "hero.startConversation": "Написать мне",
      "hero.statsLabel": "Статистика open source",
      "hero.starsLabel": "Звёзд с форками",
      "hero.prsLabel": "Влитых PR",
      "hero.starredLabel": "Своих проектов со звёздами",
      "hero.footEffect": "Canvas 2D / Метаболы",
      "hero.footScroll": "Листайте вниз ↓",

      "stars.eyebrow": "Динамика",
      "stars.title": "История звёзд",
      "stars.sectionNote": "Звёзды собственных репозиториев без форков. Учитываю и те, что позже сняли. Начало учёта — ",
      "stars.currentLabel": "накоплено",
      "stars.chartTitle": "История звёзд без форков с {startDate}",
      "stars.chartDesc": "На графике показано {count} звёзд по состоянию на {endDate}.",
      "stars.explore": "Звёзды по датам",
      "history.tabs": "История активности",
      "history.stars": "Звёзды",
      "history.prs": "Влитые PR",
      "pr.history.title": "История влитых PR",
      "pr.history.note": "Влитые pull request в публичных репозиториях по календарным дням: от первого мерджа {first} до снимка {last}. Дни без мерджей тоже показаны.",
      "pr.history.scope": "Asia/Shanghai (UTC+8). Ночное окно — 6 из 24 часов: фиксированный отчётный интервал, а не свидетельство сна. В своих репозиториях учтены и PR, открытые другими аккаунтами.",
      "pr.history.day": "День 08:00–02:00",
      "pr.history.night": "Ночь 02:00–08:00",
      "pr.history.average": "Среднее за 7 дней",
      "pr.history.period": "Показанный период",
      "pr.history.range": "{n} дней",
      "pr.history.zoomIn": "Приблизить",
      "pr.history.zoomOut": "Отдалить",
      "pr.history.scroll": "Шкала по дням, прокручивается вбок",
      "pr.history.explore": "Влитые PR по датам",
      "pr.history.perDay": "В среднем за день",
      "pr.history.change": "К предыдущему периоду",
      "pr.history.value": "{date}: влитых PR — {count}, ночью — {night}, upstream — {up}",
      "pr.history.detail": "ночь {night} · upstream {up}",
      "pr.history.status": "{from} – {to}: влитых PR — {merged}, днём — {day}, ночью — {night}",
      "pr.history.chartTitle": "Влитые pull request по дням, Asia/Shanghai",
      "pr.history.chartDesc": "Влитых pull request: {merged}, с {first} по {last}; дней с мерджами: {active} из {days}. Самый активный день: {peakDate}, {peak}. Между 02:00 и 08:00 влито {night}.",
      "pr.history.table": "Влитые PR по месяцам",
      "pr.history.month": "Месяц",
      "pr.history.open": "Открыть шкалу по дням",
      "pr.hour.range": "7 дней · по часам",
      "pr.hour.coverage": "Снимок {asOf} (Asia/Shanghai, UTC+8). Почасовые данные за 7 дней; прокручивайте или меняйте масштаб. Последний час неполный; более поздние часы не охвачены.",
      "pr.hour.scroll": "Почасовая шкала, прокручивается вбок",
      "pr.hour.explore": "Влитые PR по часам (Шанхай)",
      "pr.hour.average": "В среднем за час",
      "pr.hour.day": "День",
      "pr.hour.night": "Ночь",
      "pr.hour.detail": "{kind} · upstream {up}",
      "pr.hour.value": "{date} Шанхай: влитых PR — {count}, {kind}, upstream — {up}",
      "pr.hour.table": "Влитые PR по часам",
      "pr.hour.time": "Час (Шанхай)",
      "pr.hour.period": "День или ночь",
      "pr.hour.partial": "неполный",
      "pr.hour.chartTitle": "Влитые PR по часам, Asia/Shanghai",
      "pr.hour.chartDesc": "168 часовых интервалов (7 дней) до {asOf}, Asia/Shanghai. Последний час неполный; более поздние часы не охвачены.",

      "month.Jan": "Янв",
      "month.Feb": "Фев",
      "month.Mar": "Мар",
      "month.Apr": "Апр",
      "month.May": "Май",
      "month.Jun": "Июн",
      "month.Jul": "Июл",
      "month.Aug": "Авг",
      "month.Sep": "Сен",
      "month.Oct": "Окт",
      "month.Nov": "Ноя",
      "month.Dec": "Дек",

      "projects.eyebrow": "Проекты",
      "projects.title": "Автоматизация на практике",
      "projects.notePrefix": "Другие проекты на ",
      "projects.viewRepository": "Открыть репозиторий ↗",
      "projects.filterAll": "Все",
      "projects.filterLabel": "Фильтровать проекты по категории",


      "projects.group.integrations": "Интеграции",
      "projects.group.agent-tooling": "Инструменты агентов",
      "projects.group.evaluation-data": "Оценка и данные",
      "projects.desc.tg_content_factory": "Сбор сообщений и поиск сразу по нескольким Telegram-каналам из командной строки.",
      "projects.desc.yandex-direct-mcp-plugin": "Отчёты по кампаниям Яндекс Директа по запросу на обычном языке в Claude Code.",
      "projects.desc.direct-cli": "CLI для Яндекс.Директа.",
      "projects.desc.hhru": "Автоматизация поиска работы на hh.ru — вакансии, отклики и поднятие резюме через Playwright.",
      "projects.desc.gemini-webapi-mcp": "Форк MCP-сервера AndyShaman для чата и генерации изображений через Gemini.",
      "projects.desc.clihost": "CLI для self-hosting / прокси, с усиленной безопасностью.",
      "projects.desc.claude-code-cycle-review-skill": "Автоматический цикл PR-ревью для Claude Code.",
      "projects.desc.claude_code_gmail_plugin": "Gmail-плагин для Claude Code.",
      "projects.desc.zai-codex-helper": "Переключение Codex между Z.ai и OpenAI из терминала.",
      "projects.desc.ccusage-dashboard": "Почасовой дашборд расхода Claude Code и Codex.",
      "projects.desc.llm_benchmark": "Стенд для бенчмарков LLM.",
      "projects.case.tag": "Кейс",
      "projects.case.taskLabel": "Задача",
      "projects.case.builtLabel": "Что реализовано",
      "projects.case.resultLabel": "Результат",
      "projects.case.roleLabel": "Моя роль",
      "projects.case.fullSizeDiagram": "Развернуть схему",
      "projects.case.tg_content_factory.task": "Найти упоминания продукта в десятках каналов без ручного просмотра каждого чата.",
      "projects.case.tg_content_factory.built": "Написал CLI на Python для нескольких аккаунтов. Он сохраняет сообщения в SQLite и индексирует текст через FTS5.",
      "projects.case.tg_content_factory.result": "Один запрос ищет по всему собранному архиву. Команду можно вызвать из терминала или передать агенту.",
      "projects.case.tg_content_factory.imageAlt": "Пример команд tg-agent для сбора сообщений канала и поиска по слову Python.",
      "projects.case.tg_content_factory.role": "Спроектировал хранилище, интеграцию с Telegram и интерфейс CLI.",
      "projects.case.tg_content_factory.step1": "Выбрать каналы",
      "projects.case.tg_content_factory.step2": "Собрать и проиндексировать сообщения",
      "projects.case.tg_content_factory.step3": "Найти упоминания в архиве",
      "projects.case.yandex-direct-mcp-plugin.task": "Сравнить расходы за неделю без ручного обхода рекламных кампаний в Директе.",
      "projects.case.yandex-direct-mcp-plugin.built": "Разработал MCP-сервер для Claude Code. Он подключается к Директу через OAuth и даёт доступ к кампаниям, бюджетам и отчётам.",
      "projects.case.yandex-direct-mcp-plugin.result": "Аналитик задаёт период в чате и получает сравнение расходов по кампаниям на данных из API.",
      "projects.case.yandex-direct-mcp-plugin.imageAlt": "Вызовы MCP для получения кампаний и справки по отчётам.",
      "projects.case.yandex-direct-mcp-plugin.role": "Отвечал за интерфейс инструментов, авторизацию и сборку плагина.",
      "projects.case.yandex-direct-mcp-plugin.step1": "Запросить расходы за неделю",
      "projects.case.yandex-direct-mcp-plugin.step2": "Получить отчёт по кампаниям",
      "projects.case.yandex-direct-mcp-plugin.step3": "Сравнить расходы в чате",
      "projects.case.package": "Установка с PyPI ↗",
      "projects.case.catalog": "Справочник инструментов ↗",
      "projects.case.close": "Закрыть схему",
      "projects.readCase": "Разбор проекта",

      "opensource.eyebrow": "Влитые PR",
      "opensource.title": "Вклад в open source",
      "opensource.note": "Здесь можно посмотреть код, тесты и документацию, которые приняли сопровождающие проектов.",
      "opensource.ariaLabel": "PR, влитые в upstream",
      "opensource.prsLabel": "PR, влитых в upstream",
      "opensource.row1Desc": "Устранил лишние запросы на вход при фоновом обновлении Ollama.",
      "opensource.row1Status": "Объединено · PR #2814 ↗",
      "opensource.row2Desc": "Повторные запросы при временных сетевых ошибках.",
      "opensource.row2Status": "Объединено · PR #2627 ↗",
      "opensource.row3Desc": "Убрал ненужные зависимости и сократил время чистой сборки на Apple M5 с 75 до 43 секунд.",
      "opensource.row3Status": "Объединено · PR #175 ↗",
      "opensource.row4Desc": "Многострочный ввод и безопасная обработка разрешений.",
      "opensource.row4Status": "Объединено · PR #2357 ↗",
      "opensource.row5Desc": "Адаптер ZCode для SQLite и интеграции отчётов и тестов.",
      "opensource.row5Status": "Соавтор · PR #1675 ↗",
      "opensource.row6Desc": "Форки отображаются настраиваемым символом в строке статуса.",
      "opensource.row6Status": "Объединено · PR #617 ↗",
      "opensource.featuredNote": "Избранные исправления и функции. Ниже — поиск по всем PR и репозиториям.",
      "opensource.allSummary": "Все влитые PR ({count})",
      "opensource.roleFeatured": "Избранное",
      "opensource.roleCoauthor": "Соавтор",
      "opensource.more": "Показать ещё PR",
      "opensource.unavailable": "Ссылка недоступна",
      "opensource.search": "Поиск по репозиторию, номеру или названию PR",
      "opensource.matches": "Найдено PR",
      "opensource.empty": "Совпадений нет. Измените запрос.",

      "pr.eyebrow": "Подтверждённые счётчики PR",
      "pr.snapshot": "Снимок на {time}, из API GitHub; только публичные репозитории",
      "pr.unknown": "Счётчики pull request пока недоступны: публичный dataset не собран. Число не показывается, пока его нельзя проверить.",
      "pr.countsTitle": "Влитые и закрытые pull request",
      "pr.tableCaption": "Влитые и закрытые pull request по срезу и периоду",
      "pr.theadScope": "Срез",
      "pr.mergedTotal": "влитых pull request за всё время",
      "pr.split": "свои репозитории {own} · upstream {up}",
      "pr.scope.own": "Свои репозитории",
      "pr.scope.upstream": "Upstream",
      "pr.byAccount": "открыты аккаунтом {handle}: {mine} · другими аккаунтами: {others}",
      "pr.unverified": "{n} записей реестра об upstream-PR не показываются и не считаются на этой странице: репозиторий не публичный либо GitHub больше не подтверждает мердж.",
      "pr.period.day": "24 ч",
      "pr.period.week": "7 дней",
      "pr.period.month": "30 дней",
      "pr.period.all": "Всё время",
      "pr.row.ownMerged": "Свои репозитории — влиты",
      "pr.row.ownClosed": "Свои репозитории — закрыто без мерджа",
      "pr.row.upMerged": "Upstream — влиты",
      "pr.row.upClosed": "Upstream — закрыто без мерджа",
      "pr.row.totalClosed": "Закрыто всего (влиты + без мерджа)",
      "pr.row.totalMerged": "Итого, равно числу влитых",
      "pr.definitions": "Влиты: GitHub фиксирует время мерджа. Закрыто без мерджа: закрыт и никогда не вливался, не считается влитым. Открытые PR не считаются. Окна отсчитываются назад от момента снимка.",
      "pr.hoursTitle": "Влитые PR днём и ночью",
      "pr.lead": "Я не просто рассказываю об агентной разработке. Я сам так работаю: агенты могут продолжать выполнять задачи, пока я сплю.",
      "pr.hoursPeriod": "Asia/Shanghai (UTC+8) · {first} – {last} · {merged} влитых PR",
      "pr.nightOf": "из {merged} влитых PR пришлись на интервал 02:00–08:00",
      "pr.nightNote": "фиксированный отчётный интервал, а не запись о сне",
      "pr.disclaimer": "На шкале — когда GitHub зафиксировал каждый публичный мердж. Время мерджа не измеряет рабочие часы и время работы агентов и не доказывает сон или круглосуточную активность.",
      "pr.hoursTable": "Влитые PR по часам",
      "pr.theadHour": "Час, Asia/Shanghai",
      "pr.theadMerged": "Влитых PR",
      "pr.nightTag": "ночной интервал",
      "pr.triageTitle": "Влитые PR по официальной метке",
      "pr.triageCaption": "Влитые pull request по категории метки, срезу и итогу",
      "pr.theadCategory": "Категория",
      "pr.theadAll": "Итого",
      "pr.theadLabels": "Официальные метки, на которых основана категория",
      "pr.cat.feature": "фича",
      "pr.cat.bugfix": "багфикс",
      "pr.cat.regression": "регрессия",
      "pr.cat.other": "другое",
      "pr.cat.undefined": "не определено",
      "pr.reasons": "Не определено: метки не назначены {label_not_applied} · в репозитории нет подходящей метки {no_matching_label} · конфликт меток {conflict} · недостаточно данных {insufficient_evidence}",
      "pr.triageNote": "Категорию определяют только официальные метки GitHub; по названиям ничего не выводится. Регрессией PR делает только метка regression.",
      "pr.scopeNote": "Охват: {own} своих репозиториев и {up} upstream-репозиториев публичного портфолио; больше ничего не считается.",
      "pr.scopeAllNote": "Охват: все {own} своих публичных репозиториев и {up} upstream-репозиториев подтвержденного реестра; приватные репозитории исключены.",
      "pr.verify": "Проверить тот же охват на GitHub. Его поисковый индекс отстаёт от живых данных и помечает часть влитых PR как невлитые, поэтому число может отличаться от снимка:",

      "experience.eyebrow": "Опыт",
      "experience.title": "Инженерный опыт",
      "experience.item1Title": "Контрибьютор open source",
      "experience.item1Period": "2024 — настоящее время",
      "experience.item1Bullet1Suffix": "PR, влитых в upstream-проекты.",
      "experience.item1Bullet2": "В yfinance добавил повторные запросы при временных сетевых сбоях, чтобы сбор данных мог продолжаться.",
      "experience.item1Bullet3": "Убрал лишние зависимости в BeamCraft. На Apple M5 время чистой сборки сократилось с 75 до 43 секунд.",
      "experience.item2Title": "Независимый Python-инженер",
      "experience.item2Org": "Автоматизация Telegram · инструменты для AI-агентов · данные и финансы",
      "experience.item2Period": "2021 — настоящее время",
      "experience.item2Bullet1": "Разработал и выпустил tg-agent для сбора и поиска сообщений в Telegram с нескольких аккаунтов.",
      "experience.resume": "Резюме для печати и PDF",
      "experience.item2Bullet2": "Спроектировал MCP-сервер для Яндекс Директа от авторизации через OAuth до получения отчётов в Claude Code.",
      "experience.item2Bullet3": "Автоматизировал поиск вакансий и отклики на hh.ru с помощью Playwright.",

      "about.eyebrow": "Обо мне",
      "about.title": "Спокойные системы для сложных задач",
      "about.copy1": "Я создаю инструменты для AI-агентов, автоматизацию Telegram и системы данных с упором на явное поведение, наблюдаемые сбои и предсказуемую эксплуатацию.",
      "about.copy2": "Когда зависимость требует исправления, я предпочитаю вносить улучшение в upstream, а не поддерживать локальный патч навсегда.",
      "about.stackLabel": "Рабочий стек",

      "contact.availability": "Открыт к сотрудничеству, open source и проектной работе",
      "contact.title": "Обсудим задачу?",
      "contact.copy": "Расскажите, что сейчас делаете вручную и что хотите автоматизировать.",
      "contact.telegram": "Telegram ↗",
      "contact.github": "GitHub ↗",

      "footer.copyright": "© axisrow · 2026",
      "footer.effectsPrefix": "Canvas-эффекты работают на ",
      "footer.effectsLink": "Demoscene Classics ↗",
      "common.copied": "Скопировано в буфер обмена!",

      "fx.title": "FX-плейграунд",
      "fx.close": "Закрыть панель",
      "fx.toggle": "Настроить эффекты",
      "fx.speed": "Скорость",
      "fx.animation": "Анимация фона",
      "fx.state.running": "Идёт",
      "fx.state.paused": "Пауза",
      "fx.state.reduced": "По настройкам ОС",
      "fx.state.unavailable": "Недоступна",
      "fx.reset": "Сброс",
      "contact.copyEmail": "Скопировать email"
    },
    zh: {
      "meta.title": "axisrow — Python 工程师",
      "meta.description": "Python 工程师，专注于 AI Agent 工具、自动化和数据系统。{prs} 个已合并的上游 PR · {stars} 个星标 · {starred} 个获星项目。",
      "meta.ogTitle": "axisrow — Python 工程师",
      "meta.ogDescription": "AI Agent 工具、自动化和数据系统。{prs} 个已合并的上游 PR · {stars} 个星标 · {starred} 个获星项目。",
      "meta.twitterTitle": "axisrow — Python 工程师",
      "meta.twitterDescription": "AI Agent 工具与生产环境 Python 系统。",

      "topbar.brand": "axisrow — 返回顶部",
      "topbar.menuOpen": "打开分区导航",
      "topbar.menuClose": "关闭分区导航",
      "topbar.nav": "分区导航",
      "topbar.skin": "网站外观",
      "topbar.skinOriginal": "原版",
      "topbar.theme": "配色主题",
      "topbar.themeSystem": "跟随系统",
      "topbar.themeLight": "浅色",
      "topbar.themeDark": "深色",
      "topbar.language": "语言",
      "topbar.github": "GitHub",

      "nav.stars": "星标",
      "nav.projects": "项目",
      "nav.opensource": "开源",
      "nav.experience": "经历",
      "nav.about": "关于",
      "nav.contact": "联系方式",

      "hero.availability": "可承接合适的项目",
      "hero.lead": "我是 Python 工程师，开发 Telegram 历史消息搜索和广告报表自动化工具，并将 AI 智能体接入你的 API。",
      "hero.viewWork": "查看案例",
      "hero.startConversation": "取得联系",
      "hero.statsLabel": "开源统计数据",
      "hero.starsLabel": "星标数（含分支）",
      "hero.prsLabel": "已合并的 PR",
      "hero.starredLabel": "获星原创项目",
      "hero.footEffect": "Canvas 2D / 元球效果",
      "hero.footScroll": "向下滚动查看 ↓",

      "stars.eyebrow": "增长趋势",
      "stars.title": "星标历史",
      "stars.sectionNote": "只记录原创仓库，包含后来取消的星标。开始记录于 ",
      "stars.currentLabel": "累计",
      "stars.chartTitle": "自 {startDate} 起原创仓库的星标记录",
      "stars.chartDesc": "该图表截至 {endDate}，共计 {count} 个星标。",
      "stars.explore": "按日期查看星标",
      "history.tabs": "活动历史",
      "history.stars": "星标",
      "history.prs": "已合并 PR",
      "pr.history.title": "已合并 PR 历史",
      "pr.history.note": "公开仓库中每个自然日的已合并 pull request，从 {first} 的首次合并到 {last} 的快照。没有合并的日子也包含在内。",
      "pr.history.scope": "Asia/Shanghai（UTC+8）。夜间窗口为 24 小时中的 6 小时：固定的报告区间，不能作为睡眠的证据。自己的仓库也包含其他账号发起的 pull request。",
      "pr.history.day": "白天 08:00–02:00",
      "pr.history.night": "夜间 02:00–08:00",
      "pr.history.average": "7 天平均",
      "pr.history.period": "显示区间",
      "pr.history.range": "{n} 天",
      "pr.history.zoomIn": "放大",
      "pr.history.zoomOut": "缩小",
      "pr.history.scroll": "按日时间线，可横向滚动",
      "pr.history.explore": "按日期查看已合并 PR",
      "pr.history.perDay": "日均",
      "pr.history.change": "与上一区间相比",
      "pr.history.value": "{date}：{count} 个已合并 PR，夜间 {night} 个，上游 {up} 个",
      "pr.history.detail": "夜间 {night} · 上游 {up}",
      "pr.history.status": "{from} – {to}：{merged} 个已合并 PR，白天 {day}，夜间 {night}",
      "pr.history.chartTitle": "每日已合并 pull request，Asia/Shanghai",
      "pr.history.chartDesc": "{first} 至 {last} 共 {merged} 个已合并 pull request，{days} 天中有 {active} 天发生合并。最多的一天：{peakDate}，{peak} 个。其中 {night} 个在 02:00 至 08:00 之间合并。",
      "pr.history.table": "按月列出已合并 PR",
      "pr.history.month": "月份",
      "pr.history.open": "打开按日时间线",
      "pr.hour.range": "7 天 · 按小时",
      "pr.hour.coverage": "快照 {asOf}（Asia/Shanghai，UTC+8）。7 天的小时数据；可滚动或缩放查看。最后一小时不完整；后续时段未覆盖。",
      "pr.hour.scroll": "按小时的时间线，可横向滚动",
      "pr.hour.explore": "按小时查看已合并 PR（上海）",
      "pr.hour.average": "每小时平均",
      "pr.hour.day": "白天",
      "pr.hour.night": "夜间",
      "pr.hour.detail": "{kind} · 上游 {up}",
      "pr.hour.value": "{date} 上海：{count} 个已合并 PR，{kind}，上游 {up} 个",
      "pr.hour.table": "按小时的已合并 PR",
      "pr.hour.time": "小时（上海）",
      "pr.hour.period": "白天或夜间",
      "pr.hour.partial": "不完整",
      "pr.hour.chartTitle": "按小时合并的 PR，Asia/Shanghai",
      "pr.hour.chartDesc": "截至 {asOf} 的 168 个小时区间（7 天），Asia/Shanghai。最后一小时不完整；后续时段未覆盖。",

      "month.Jan": "1月",
      "month.Feb": "2月",
      "month.Mar": "3月",
      "month.Apr": "4月",
      "month.May": "5月",
      "month.Jun": "6月",
      "month.Jul": "7月",
      "month.Aug": "8月",
      "month.Sep": "9月",
      "month.Oct": "10月",
      "month.Nov": "11月",
      "month.Dec": "12月",

      "projects.eyebrow": "代表作品",
      "projects.title": "自动化实践",
      "projects.notePrefix": "更多项目见 ",
      "projects.viewRepository": "查看仓库 ↗",

      "projects.filterAll": "全部",
      "projects.filterLabel": "按类别筛选项目",

      "projects.group.integrations": "集成",
      "projects.group.agent-tooling": "Agent 工具",
      "projects.group.evaluation-data": "评估与数据",
      "projects.desc.tg_content_factory": "通过命令行收集消息，跨 Telegram 频道搜索。",
      "projects.desc.yandex-direct-mcp-plugin": "在 Claude Code 中用自然语言获取 Yandex Direct 广告活动报告。",
      "projects.desc.direct-cli": "Yandex.Direct 命令行工具。",
      "projects.desc.hhru": "hh.ru 求职自动化 — 通过 Playwright 搜索职位、投递简历并提升曝光。",
      "projects.desc.gemini-webapi-mcp": "基于 AndyShaman 的 Gemini MCP 服务器分支，用于聊天和生成图像。",
      "projects.desc.clihost": "经过安全加固的自托管 / 代理命令行工具。",
      "projects.desc.claude-code-cycle-review-skill": "Claude Code 的自动化 PR 审查流程。",
      "projects.desc.claude_code_gmail_plugin": "Claude Code 的 Gmail 插件。",
      "projects.desc.zai-codex-helper": "在终端中切换 Codex 使用的 Z.ai 和 OpenAI。",
      "projects.desc.ccusage-dashboard": "Claude Code 与 Codex 用量的按小时成本仪表盘。",
      "projects.desc.llm_benchmark": "LLM 基准测试框架。",
      "projects.case.tag": "案例",
      "projects.case.taskLabel": "任务",
      "projects.case.builtLabel": "实现内容",
      "projects.case.resultLabel": "成果",
      "projects.case.roleLabel": "我的职责",
      "projects.case.fullSizeDiagram": "放大流程图",
      "projects.case.tg_content_factory.task": "跨多个 Telegram 频道查找产品提及，无需逐条翻阅聊天记录。",
      "projects.case.tg_content_factory.built": "我用 Python 开发了支持多账号的命令行工具，将消息存入 SQLite 并用 FTS5 建立全文索引。",
      "projects.case.tg_content_factory.result": "一次查询即可搜索已收集的全部历史记录。既可在终端运行，也可由智能体调用。",
      "projects.case.tg_content_factory.imageAlt": "使用 tg-agent 收集频道消息并搜索 Python 的命令示例。",
      "projects.case.tg_content_factory.role": "设计存储模型、Telegram 集成和命令行界面。",
      "projects.case.tg_content_factory.step1": "选择频道",
      "projects.case.tg_content_factory.step2": "收集消息并建立索引",
      "projects.case.tg_content_factory.step3": "搜索本地历史记录",
      "projects.case.yandex-direct-mcp-plugin.task": "比较多个广告活动一周的支出，无需在 Yandex Direct 中逐个打开。",
      "projects.case.yandex-direct-mcp-plugin.built": "我开发的 MCP 服务器通过 OAuth 将 Claude Code 接入 Yandex Direct，提供广告活动、预算和报告工具。",
      "projects.case.yandex-direct-mcp-plugin.result": "分析师在对话中指定日期范围，即可根据 API 返回的数据比较各广告活动的支出。",
      "projects.case.yandex-direct-mcp-plugin.imageAlt": "查询广告活动及报告文档的 MCP 调用示例。",
      "projects.case.yandex-direct-mcp-plugin.role": "负责工具接口、OAuth 授权和插件打包。",
      "projects.case.yandex-direct-mcp-plugin.step1": "询问本周支出",
      "projects.case.yandex-direct-mcp-plugin.step2": "获取广告活动报告",
      "projects.case.yandex-direct-mcp-plugin.step3": "在对话中比较支出",
      "projects.case.package": "从 PyPI 安装 ↗",
      "projects.case.catalog": "工具文档 ↗",
      "projects.case.close": "关闭流程图",
      "projects.readCase": "阅读案例",

      "opensource.eyebrow": "开源贡献",
      "opensource.title": "被上游合并的贡献",
      "opensource.note": "查看项目维护者已合并的代码、测试和文档。",
      "opensource.ariaLabel": "已合并的上游贡献",
      "opensource.prsLabel": "个已合并的上游 PR",
      "opensource.row1Desc": "修复了 Ollama 后台刷新时反复要求登录的问题。",
      "opensource.row1Status": "已合并 · PR #2814 ↗",
      "opensource.row2Desc": "对临时性网络错误进行重试。",
      "opensource.row2Status": "已合并 · PR #2627 ↗",
      "opensource.row3Desc": "移除不必要的依赖，将 Apple M5 上的全新构建时间从 75 秒缩短到 43 秒。",
      "opensource.row3Status": "已合并 · PR #175 ↗",
      "opensource.row4Desc": "多行提交与更安全的权限处理。",
      "opensource.row4Status": "已合并 · PR #2357 ↗",
      "opensource.row5Desc": "ZCode SQLite 使用适配器以及报告和测试集成。",
      "opensource.row5Status": "共同作者 · PR #1675 ↗",
      "opensource.row6Desc": "在状态栏中以可编辑字形显示 fork 仓库。",
      "opensource.row6Status": "已合并 · PR #617 ↗",
      "opensource.featuredNote": "以下为部分修复和功能。可在下方按仓库搜索所有贡献。",
      "opensource.allSummary": "全部 {count} 个已合并 PR",
      "opensource.roleFeatured": "精选",
      "opensource.roleCoauthor": "共同作者",
      "opensource.more": "显示更多 PR",
      "opensource.unavailable": "链接不可用",
      "opensource.search": "按仓库、PR 编号或标题搜索",
      "opensource.matches": "匹配的 PR",
      "opensource.empty": "没有匹配结果，请尝试其他搜索词。",

      "pr.eyebrow": "已核实的 PR 统计",
      "pr.snapshot": "快照时间 {time}，来自 GitHub API；仅限公开仓库",
      "pr.unknown": "PR 统计暂不可用：公开数据集尚未收集。在无法核实之前不显示任何数字。",
      "pr.countsTitle": "已合并与已关闭的 pull request",
      "pr.tableCaption": "按范围和周期统计的已合并与已关闭 pull request",
      "pr.theadScope": "范围",
      "pr.mergedTotal": "个已合并的 pull request（累计）",
      "pr.split": "自己的仓库 {own} · 上游 {up}",
      "pr.scope.own": "自己的仓库",
      "pr.scope.upstream": "上游",
      "pr.byAccount": "由 {handle} 账号发起：{mine} · 由其他账号发起：{others}",
      "pr.unverified": "登记表中有 {n} 个上游 PR 不在本页展示和计数：其仓库非公开，或 GitHub 已不再确认该合并。",
      "pr.period.day": "24 小时",
      "pr.period.week": "7 天",
      "pr.period.month": "30 天",
      "pr.period.all": "全部时间",
      "pr.row.ownMerged": "自己的仓库 — 已合并",
      "pr.row.ownClosed": "自己的仓库 — 已关闭但未合并",
      "pr.row.upMerged": "上游 — 已合并",
      "pr.row.upClosed": "上游 — 已关闭但未合并",
      "pr.row.totalClosed": "已关闭合计（已合并 + 未合并）",
      "pr.row.totalMerged": "合计，等于已合并数",
      "pr.definitions": "已合并：GitHub 记录了合并时间。已关闭但未合并：已关闭且从未合并，不计为被接受。开放的 pull request 不计入。每个时间窗从快照时刻向前推算。",
      "pr.hoursTitle": "白天与夜间的已合并 PR",
      "pr.lead": "我不只是谈论智能体开发。我自己就是这样工作的：智能体可以在我睡觉时继续执行任务。",
      "pr.hoursPeriod": "Asia/Shanghai（UTC+8）· {first} – {last} · {merged} 个已合并 PR",
      "pr.nightOf": "/ {merged} 个已合并 PR 落在 02:00 至 08:00 之间",
      "pr.nightNote": "固定的报告区间，不是睡眠记录",
      "pr.disclaimer": "时间线显示 GitHub 记录每次公开合并的时间。合并时间戳不是工作时长或智能体运行时长的度量，也不能证明睡眠或全天候活动。",
      "pr.hoursTable": "按小时列出已合并 PR",
      "pr.theadHour": "小时，Asia/Shanghai",
      "pr.theadMerged": "已合并 PR",
      "pr.nightTag": "夜间区间",
      "pr.triageTitle": "按官方标签分类的已合并 PR",
      "pr.triageCaption": "按标签类别、范围和合计统计的已合并 pull request",
      "pr.theadCategory": "类别",
      "pr.theadAll": "合计",
      "pr.theadLabels": "作为类别依据的官方标签",
      "pr.cat.feature": "功能",
      "pr.cat.bugfix": "缺陷修复",
      "pr.cat.regression": "回归",
      "pr.cat.other": "其他",
      "pr.cat.undefined": "未确定",
      "pr.reasons": "未确定：未加标签 {label_not_applied} · 仓库没有匹配的标签 {no_matching_label} · 标签冲突 {conflict} · 证据不足 {insufficient_evidence}",
      "pr.triageNote": "类别只由 GitHub 官方标签决定，不从标题推断。只有 regression 标签才算回归。",
      "pr.scopeNote": "范围：公开作品集中的 {own} 个自己的仓库和 {up} 个上游仓库；其余均不计入。",
      "pr.scopeAllNote": "范围：全部 {own} 个自己的公开仓库与已核实登记册中的 {up} 个上游仓库；不计入私有仓库。",
      "pr.verify": "在 GitHub 上核对同一范围。其搜索索引落后于实时数据，并会把部分已合并的 PR 标为未合并，因此计数可能与本快照不同：",

      "experience.eyebrow": "经历",
      "experience.title": "工程经验",
      "experience.item1Title": "开源贡献者",
      "experience.item1Period": "2024 — 至今",
      "experience.item1Bullet1Suffix": "个已合并到上游项目的 PR。",
      "experience.item1Bullet2": "为 yfinance 添加可选重试，避免临时网络故障中断数据采集。",
      "experience.item1Bullet3": "移除 BeamCraft 不必要的依赖，将 Apple M5 上的全新构建时间从 75 秒缩短到 43 秒。",
      "experience.item2Title": "独立 Python 工程师",
      "experience.item2Org": "Telegram 自动化 · AI Agent 工具 · 数据与金融",
      "experience.item2Period": "2021 — 至今",
      "experience.item2Bullet1": "开发并发布了 tg-agent，一个跨账号收集和搜索 Telegram 消息的 Python 命令行工具。",
      "experience.resume": "打印简历或保存为 PDF",
      "experience.item2Bullet2": "设计了 Yandex Direct MCP 服务器，实现从 OAuth 登录到在 Claude Code 中获取广告报告的全流程。",
      "experience.item2Bullet3": "使用 Playwright 自动完成 hh.ru 上的职位搜索和申请。",

      "about.eyebrow": "关于我",
      "about.title": "为复杂工作打造稳定的系统",
      "about.copy1": "我构建 AI Agent 工具、Telegram 自动化和数据系统，注重行为的明确性、故障的可观测性以及运行的平稳可靠。",
      "about.copy2": "当依赖项需要修复时，我更倾向于将改进直接贡献回上游，而不是长期维护本地补丁。",
      "about.stackLabel": "常用技术栈",

      "contact.availability": "欢迎开源贡献、工具合作与精选项目合作",
      "contact.title": "聊聊你的项目",
      "contact.copy": "告诉我你现在手动完成哪些工作，希望自动化哪些环节。",
      "contact.telegram": "Telegram ↗",
      "contact.github": "GitHub ↗",

      "footer.copyright": "© axisrow · 2026",
      "footer.effectsPrefix": "Canvas 效果由 ",
      "footer.effectsLink": "Demoscene Classics ↗",
      "common.copied": "已复制到剪贴板！",

      "fx.title": "特效控制台",
      "fx.close": "关闭面板",
      "fx.toggle": "调整特效",
      "fx.speed": "速度",
      "fx.animation": "背景动画",
      "fx.state.running": "运行中",
      "fx.state.paused": "已暂停",
      "fx.state.reduced": "系统已停用",
      "fx.state.unavailable": "不可用",
      "fx.reset": "重置",
      "contact.copyEmail": "复制邮箱地址"
    },
    hi: {
      "meta.title": "axisrow — Python इंजीनियर",
      "meta.description": "AI एजेंट टूलिंग, ऑटोमेशन और डेटा सिस्टम बनाने वाला Python इंजीनियर। {prs} मर्ज किए गए अपस्ट्रीम PR · {stars} स्टार · {starred} स्टार-प्राप्त प्रोजेक्ट।",
      "meta.ogTitle": "axisrow — Python इंजीनियर",
      "meta.ogDescription": "AI एजेंट टूलिंग, ऑटोमेशन और डेटा सिस्टम। {prs} मर्ज किए गए अपस्ट्रीम PR · {stars} स्टार · {starred} स्टार-प्राप्त प्रोजेक्ट।",
      "meta.twitterTitle": "axisrow — Python इंजीनियर",
      "meta.twitterDescription": "AI एजेंट टूलिंग, ऑटोमेशन और प्रोडक्शन Python सिस्टम।",

      "topbar.brand": "axisrow — शीर्ष पर वापस जाएं",
      "topbar.menuOpen": "सेक्शन नेविगेशन खोलें",
      "topbar.menuClose": "सेक्शन नेविगेशन बंद करें",
      "topbar.nav": "सेक्शन नेविगेशन",
      "topbar.skin": "साइट की शैली",
      "topbar.skinOriginal": "मूल",
      "topbar.theme": "रंग थीम",
      "topbar.themeSystem": "सिस्टम",
      "topbar.themeLight": "हल्का",
      "topbar.themeDark": "गहरा",
      "topbar.language": "भाषा",
      "topbar.github": "GitHub",

      "nav.stars": "स्टार",
      "nav.projects": "प्रोजेक्ट",
      "nav.opensource": "ओपन सोर्स",
      "nav.experience": "अनुभव",
      "nav.about": "परिचय",
      "nav.contact": "संपर्क",

      "hero.availability": "चुनिंदा प्रोजेक्ट के लिए उपलब्ध",
      "hero.lead": "मैं Python में Telegram के पुराने संदेश खोजने, विज्ञापन रिपोर्ट बनाने और AI एजेंटों को आपके API से जोड़ने के लिए टूल बनाता हूँ।",
      "hero.viewWork": "केस स्टडी देखें",
      "hero.startConversation": "संपर्क करें",
      "hero.statsLabel": "ओपन-सोर्स आँकड़े",
      "hero.starsLabel": "स्टार, फ़ोर्क सहित",
      "hero.prsLabel": "मर्ज किए गए PR",
      "hero.starredLabel": "स्टार वाले मूल प्रोजेक्ट",
      "hero.footEffect": "Canvas 2D / मेटाबॉल्स",
      "hero.footScroll": "एक्सप्लोर करने के लिए स्क्रॉल करें ↓",

      "stars.eyebrow": "प्रगति",
      "stars.title": "स्टार का इतिहास",
      "stars.sectionNote": "मूल रिपॉज़िटरी के स्टार, बाद में हटाए गए स्टार सहित। रिकॉर्ड की शुरुआत ",
      "stars.currentLabel": "कुल दर्ज",
      "stars.chartTitle": "{startDate} से मूल रिपॉज़िटरी के दर्ज स्टार",
      "stars.chartDesc": "यह चार्ट {endDate} को {count} स्टार पर समाप्त होता है।",
      "stars.explore": "तारीख के अनुसार स्टार देखें",
      "history.tabs": "गतिविधि का इतिहास",
      "history.stars": "स्टार",
      "history.prs": "मर्ज किए गए PR",
      "pr.history.title": "मर्ज किए गए PR का इतिहास",
      "pr.history.note": "सार्वजनिक रिपॉज़िटरी में हर कैलेंडर दिन मर्ज किए गए pull request, {first} के पहले मर्ज से {last} के स्नैपशॉट तक। बिना मर्ज वाले दिन भी शामिल हैं।",
      "pr.history.scope": "Asia/Shanghai (UTC+8)। रात की विंडो 24 में से 6 घंटे है: निश्चित रिपोर्टिंग अंतराल, नींद का प्रमाण नहीं। अपनी रिपॉज़िटरी में अन्य खातों से खोले गए pull request भी शामिल हैं।",
      "pr.history.day": "दिन 08:00–02:00",
      "pr.history.night": "रात 02:00–08:00",
      "pr.history.average": "7 दिन का औसत",
      "pr.history.period": "दिखाई गई अवधि",
      "pr.history.range": "{n} दिन",
      "pr.history.zoomIn": "ज़ूम इन",
      "pr.history.zoomOut": "ज़ूम आउट",
      "pr.history.scroll": "दैनिक टाइमलाइन, बगल में स्क्रॉल होती है",
      "pr.history.explore": "तारीख के अनुसार मर्ज किए गए PR देखें",
      "pr.history.perDay": "प्रतिदिन औसत",
      "pr.history.change": "पिछली अवधि की तुलना में",
      "pr.history.value": "{date}: {count} मर्ज किए गए PR, रात में {night}, अपस्ट्रीम {up}",
      "pr.history.detail": "रात {night} · अपस्ट्रीम {up}",
      "pr.history.status": "{from} – {to}: {merged} मर्ज किए गए PR, दिन {day}, रात {night}",
      "pr.history.chartTitle": "प्रतिदिन मर्ज किए गए pull request, Asia/Shanghai",
      "pr.history.chartDesc": "{first} से {last} तक {merged} मर्ज किए गए pull request, {days} में से {active} दिनों में। सबसे व्यस्त दिन: {peakDate}, {peak}। इनमें से {night} 02:00 और 08:00 के बीच मर्ज हुए।",
      "pr.history.table": "महीने के अनुसार मर्ज किए गए PR",
      "pr.history.month": "महीना",
      "pr.history.open": "दैनिक टाइमलाइन खोलें",
      "pr.hour.range": "7 दिन · घंटे के अनुसार",
      "pr.hour.coverage": "स्नैपशॉट {asOf} (Asia/Shanghai, UTC+8)। 7 दिनों का प्रति घंटा डेटा; स्क्रॉल या ज़ूम करें। अंतिम घंटा अधूरा है; बाद के घंटे शामिल नहीं हैं।",
      "pr.hour.scroll": "प्रति घंटे की टाइमलाइन, क्षैतिज स्क्रॉल",
      "pr.hour.explore": "प्रति घंटे मर्ज PR देखें (शंघाई)",
      "pr.hour.average": "प्रति घंटे औसत",
      "pr.hour.day": "दिन",
      "pr.hour.night": "रात",
      "pr.hour.detail": "{kind} · अपस्ट्रीम {up}",
      "pr.hour.value": "{date} शंघाई: {count} मर्ज किए गए PR, {kind}, {up} अपस्ट्रीम",
      "pr.hour.table": "प्रति घंटे मर्ज किए गए PR",
      "pr.hour.time": "घंटा (शंघाई)",
      "pr.hour.period": "दिन या रात",
      "pr.hour.partial": "अधूरा",
      "pr.hour.chartTitle": "प्रति घंटे मर्ज PR, Asia/Shanghai",
      "pr.hour.chartDesc": "{asOf} तक 168 घंटे के अंतराल (7 दिन), Asia/Shanghai। अंतिम घंटा अधूरा है; बाद के घंटे शामिल नहीं हैं।",

      "month.Jan": "जन",
      "month.Feb": "फ़र",
      "month.Mar": "मार्च",
      "month.Apr": "अप्रै",
      "month.May": "मई",
      "month.Jun": "जून",
      "month.Jul": "जुल",
      "month.Aug": "अग",
      "month.Sep": "सित",
      "month.Oct": "अक्टू",
      "month.Nov": "नव",
      "month.Dec": "दिस",

      "projects.eyebrow": "चुनिंदा काम",
      "projects.title": "ऑटोमेशन के उदाहरण",
      "projects.notePrefix": "अन्य टूल देखें ",
      "projects.viewRepository": "रिपॉज़िटरी देखें ↗",

      "projects.filterAll": "सभी",
      "projects.filterLabel": "श्रेणी के अनुसार प्रोजेक्ट फ़िल्टर करें",

      "projects.group.integrations": "इंटीग्रेशन",
      "projects.group.agent-tooling": "एजेंट टूलिंग",
      "projects.group.evaluation-data": "मूल्यांकन और डेटा",
      "projects.desc.tg_content_factory": "कमांड लाइन से Telegram संदेश इकट्ठा करें और कई चैनलों में एक साथ खोजें।",
      "projects.desc.yandex-direct-mcp-plugin": "Claude Code में अपनी भाषा में Yandex Direct अभियान की रिपोर्ट माँगें।",
      "projects.desc.direct-cli": "Yandex.Direct के लिए CLI।",
      "projects.desc.hhru": "hh.ru नौकरी-खोज स्वचालन — Playwright के ज़रिए वैकेंसी, रिस्पॉन्स और रिज़्यूमे बूस्ट।",
      "projects.desc.gemini-webapi-mcp": "चैट और चित्र बनाने के लिए AndyShaman के Gemini MCP सर्वर का फ़ोर्क।",
      "projects.desc.clihost": "सुरक्षा की दृष्टि से मज़बूत सेल्फ़-होस्टिंग / प्रॉक्सी CLI।",
      "projects.desc.claude-code-cycle-review-skill": "Claude Code के लिए ऑटोमेटेड PR रिव्यू साइकल।",
      "projects.desc.claude_code_gmail_plugin": "Claude Code के लिए Gmail प्लगइन।",
      "projects.desc.zai-codex-helper": "टर्मिनल से Codex में Z.ai और OpenAI के बीच स्विच करें।",
      "projects.desc.ccusage-dashboard": "Claude Code और Codex उपयोग के लिए प्रति-घंटा लागत डैशबोर्ड।",
      "projects.desc.llm_benchmark": "LLM बेंचमार्क हार्नेस।",
      "projects.case.tag": "केस स्टडी",
      "projects.case.taskLabel": "कार्य",
      "projects.case.builtLabel": "क्या बनाया गया",
      "projects.case.resultLabel": "नतीजा",
      "projects.case.roleLabel": "मेरी भूमिका",
      "projects.case.fullSizeDiagram": "प्रक्रिया का बड़ा चित्र देखें",
      "projects.case.tg_content_factory.task": "हर चैट को अलग से पढ़े बिना कई Telegram चैनलों में किसी उत्पाद के ज़िक्र खोजना।",
      "projects.case.tg_content_factory.built": "मैंने कई खातों के लिए Python CLI बनाया जो संदेश SQLite में रखता है और FTS5 से टेक्स्ट इंडेक्स करता है।",
      "projects.case.tg_content_factory.result": "एक ही क्वेरी से पूरा संकलित इतिहास खोज सकते हैं। यही कमांड टर्मिनल या एजेंट से चला सकते हैं।",
      "projects.case.tg_content_factory.imageAlt": "चैनल से संदेश इकट्ठा करने और Python खोजने के लिए tg-agent कमांड के उदाहरण।",
      "projects.case.tg_content_factory.role": "स्टोरेज मॉडल, Telegram इंटीग्रेशन और CLI का डिज़ाइन।",
      "projects.case.tg_content_factory.step1": "चैनल चुनें",
      "projects.case.tg_content_factory.step2": "संदेश इकट्ठा और इंडेक्स करें",
      "projects.case.tg_content_factory.step3": "स्थानीय संग्रह में खोजें",
      "projects.case.yandex-direct-mcp-plugin.task": "Yandex Direct में हर अभियान खोले बिना हफ़्ते भर का विज्ञापन खर्च देखना।",
      "projects.case.yandex-direct-mcp-plugin.built": "मैंने MCP सर्वर बनाया जो OAuth से Claude Code को Yandex Direct के अभियान, बजट और रिपोर्ट से जोड़ता है।",
      "projects.case.yandex-direct-mcp-plugin.result": "विश्लेषक चैट में तारीखें देकर API से मिले डेटा के आधार पर अभियानों के खर्च की तुलना कर सकते हैं।",
      "projects.case.yandex-direct-mcp-plugin.imageAlt": "अभियान और रिपोर्ट के दस्तावेज़ देखने के लिए MCP कॉल।",
      "projects.case.yandex-direct-mcp-plugin.role": "टूल इंटरफ़ेस, OAuth और प्लगइन पैकेजिंग का काम।",
      "projects.case.yandex-direct-mcp-plugin.step1": "हफ़्ते का खर्च पूछें",
      "projects.case.yandex-direct-mcp-plugin.step2": "अभियान रिपोर्ट लें",
      "projects.case.yandex-direct-mcp-plugin.step3": "चैट में खर्च की तुलना करें",
      "projects.case.package": "PyPI से इंस्टॉल करें ↗",
      "projects.case.catalog": "टूल संदर्भ ↗",
      "projects.case.close": "चित्र बंद करें",
      "projects.readCase": "केस स्टडी पढ़ें",

      "opensource.eyebrow": "योगदान",
      "opensource.title": "स्वीकृत योगदान",
      "opensource.note": "मेंटेनर ने जो कोड, टेस्ट और दस्तावेज़ स्वीकार किए, उन्हें देखें।",
      "opensource.ariaLabel": "मर्ज किए गए अपस्ट्रीम योगदान",
      "opensource.prsLabel": "मर्ज किए गए अपस्ट्रीम PR",
      "opensource.row1Desc": "Ollama के बैकग्राउंड अपडेट पर बार-बार साइन इन करने की समस्या ठीक की।",
      "opensource.row1Status": "मर्ज किया गया · PR #2814 ↗",
      "opensource.row2Desc": "अस्थायी नेटवर्क त्रुटियों के लिए पुनः प्रयास।",
      "opensource.row2Status": "मर्ज किया गया · PR #2627 ↗",
      "opensource.row3Desc": "अनावश्यक डिपेंडेंसी हटाकर Apple M5 पर क्लीन बिल्ड का समय 75 सेकंड से 43 सेकंड किया।",
      "opensource.row3Status": "मर्ज किया गया · PR #175 ↗",
      "opensource.row4Desc": "मल्टीलाइन सबमिट और सुरक्षित परमिशन हैंडलिंग।",
      "opensource.row4Status": "मर्ज किया गया · PR #2357 ↗",
      "opensource.row5Desc": "ZCode SQLite उपयोग एडाप्टर और रिपोर्ट/टेस्ट इंटीग्रेशन।",
      "opensource.row5Status": "सहलेखक · PR #1675 ↗",
      "opensource.row6Desc": "स्टेटस लाइन में fork रिपॉज़िटरी संपादन योग्य ग्लिफ़ के रूप में दिखती है।",
      "opensource.row6Status": "मर्ज किया गया · PR #617 ↗",
      "opensource.featuredNote": "चुनिंदा सुधार और सुविधाएँ। नीचे रिपॉज़िटरी के अनुसार सभी योगदान खोजें।",
      "opensource.allSummary": "सभी {count} मर्ज किए गए पुल रिक्वेस्ट",
      "opensource.roleFeatured": "चुनिंदा",
      "opensource.roleCoauthor": "सहलेखक",
      "opensource.more": "और PR देखें",
      "opensource.unavailable": "लिंक उपलब्ध नहीं है",
      "opensource.search": "रिपॉज़िटरी, PR संख्या या शीर्षक खोजें",
      "opensource.matches": "मिलते हुए PR",
      "opensource.empty": "कोई नतीजा नहीं मिला। दूसरा शब्द खोजें।",

      "pr.eyebrow": "सत्यापित PR गिनती",
      "pr.snapshot": "{time} का स्नैपशॉट, GitHub API से; केवल सार्वजनिक रिपॉज़िटरी",
      "pr.unknown": "PR गिनती अभी उपलब्ध नहीं है: सार्वजनिक डेटासेट अभी एकत्र नहीं हुआ है। जाँच होने तक कोई संख्या नहीं दिखाई जाती।",
      "pr.countsTitle": "मर्ज किए गए और बंद किए गए pull request",
      "pr.tableCaption": "दायरे और अवधि के अनुसार मर्ज किए गए और बंद किए गए pull request",
      "pr.theadScope": "दायरा",
      "pr.mergedTotal": "मर्ज किए गए pull request, कुल",
      "pr.split": "अपनी रिपॉज़िटरी {own} · अपस्ट्रीम {up}",
      "pr.scope.own": "अपनी रिपॉज़िटरी",
      "pr.scope.upstream": "अपस्ट्रीम",
      "pr.byAccount": "{handle} खाते से खोले गए: {mine} · अन्य खातों से: {others}",
      "pr.unverified": "रजिस्ट्री के {n} अपस्ट्रीम PR इस पृष्ठ पर नहीं दिखाए और नहीं गिने जाते: उनकी रिपॉज़िटरी सार्वजनिक नहीं है या GitHub मर्ज की पुष्टि नहीं करता।",
      "pr.period.day": "24 घंटे",
      "pr.period.week": "7 दिन",
      "pr.period.month": "30 दिन",
      "pr.period.all": "पूरा समय",
      "pr.row.ownMerged": "अपनी रिपॉज़िटरी — मर्ज किए गए",
      "pr.row.ownClosed": "अपनी रिपॉज़िटरी — बिना मर्ज के बंद",
      "pr.row.upMerged": "अपस्ट्रीम — मर्ज किए गए",
      "pr.row.upClosed": "अपस्ट्रीम — बिना मर्ज के बंद",
      "pr.row.totalClosed": "कुल बंद (मर्ज किए गए + बिना मर्ज के बंद)",
      "pr.row.totalMerged": "कुल, मर्ज किए गए के बराबर",
      "pr.definitions": "मर्ज किए गए: GitHub के पास मर्ज का समय है। बिना मर्ज के बंद: बंद कर दिया गया और कभी मर्ज नहीं हुआ, स्वीकृत नहीं गिना जाता। खुले pull request नहीं गिने जाते। हर विंडो स्नैपशॉट के समय से पीछे गिनी जाती है।",
      "pr.hoursTitle": "दिन और रात में मर्ज किए गए PR",
      "pr.lead": "एजेंट-आधारित डेवलपमेंट की सिर्फ़ बात नहीं: यही मेरे काम का तरीका है — मेरे सोते समय एजेंट काम जारी रख सकते हैं।",
      "pr.hoursPeriod": "Asia/Shanghai (UTC+8) · {first} – {last} · {merged} मर्ज किए गए PR",
      "pr.nightOf": "/ {merged} मर्ज किए गए PR 02:00 और 08:00 के बीच आते हैं",
      "pr.nightNote": "निश्चित रिपोर्टिंग अंतराल, नींद का रिकॉर्ड नहीं",
      "pr.disclaimer": "यह टाइमलाइन दिखाती है कि GitHub ने हर सार्वजनिक मर्ज कब दर्ज किया। मर्ज का टाइमस्टैम्प काम के घंटों या एजेंट के रनटाइम का माप नहीं है, और नींद या 24×7 गतिविधि का प्रमाण नहीं है।",
      "pr.hoursTable": "घंटे के अनुसार मर्ज किए गए PR",
      "pr.theadHour": "घंटा, Asia/Shanghai",
      "pr.theadMerged": "मर्ज किए गए PR",
      "pr.nightTag": "रात का अंतराल",
      "pr.triageTitle": "आधिकारिक लेबल के अनुसार मर्ज किए गए PR",
      "pr.triageCaption": "लेबल श्रेणी, दायरे और कुल के अनुसार मर्ज किए गए pull request",
      "pr.theadCategory": "श्रेणी",
      "pr.theadAll": "कुल",
      "pr.theadLabels": "जिन आधिकारिक लेबल पर श्रेणी आधारित है",
      "pr.cat.feature": "फ़ीचर",
      "pr.cat.bugfix": "बग फ़िक्स",
      "pr.cat.regression": "रिग्रेशन",
      "pr.cat.other": "अन्य",
      "pr.cat.undefined": "अनिर्धारित",
      "pr.reasons": "अनिर्धारित: कोई लेबल लागू नहीं {label_not_applied} · रिपॉज़िटरी में मिलता लेबल नहीं {no_matching_label} · परस्पर विरोधी लेबल {conflict} · पर्याप्त प्रमाण नहीं {insufficient_evidence}",
      "pr.triageNote": "श्रेणी केवल GitHub के आधिकारिक लेबल तय करते हैं; शीर्षक से कुछ भी अनुमान नहीं लगाया जाता। रिग्रेशन के लिए regression लेबल चाहिए।",
      "pr.scopeNote": "दायरा: सार्वजनिक पोर्टफ़ोलियो की {own} अपनी रिपॉज़िटरी और {up} अपस्ट्रीम रिपॉज़िटरी; इसके अलावा कुछ नहीं गिना जाता।",
      "pr.scopeAllNote": "दायरा: अपनी सभी {own} सार्वजनिक रिपॉज़िटरी और सत्यापित रजिस्टर की {up} अपस्ट्रीम रिपॉज़िटरी; निजी रिपॉज़िटरी शामिल नहीं हैं।",
      "pr.verify": "GitHub पर यही दायरा जाँचें। इसका सर्च इंडेक्स लाइव डेटा से पीछे रहता है और कुछ मर्ज किए गए PR को बिना मर्ज के दिखाता है, इसलिए इसकी गिनती इस स्नैपशॉट से अलग हो सकती है:",

      "experience.eyebrow": "अनुभव",
      "experience.title": "इंजीनियरिंग अनुभव",
      "experience.item1Title": "ओपन-सोर्स योगदानकर्ता",
      "experience.item1Period": "2024 — अब तक",
      "experience.item1Bullet1Suffix": "अपस्ट्रीम प्रोजेक्ट्स में मर्ज किए गए PR।",
      "experience.item1Bullet2": "yfinance में वैकल्पिक रीट्राई जोड़े ताकि अस्थायी नेटवर्क समस्या से डेटा संग्रह न रुके।",
      "experience.item1Bullet3": "BeamCraft की अनावश्यक डिपेंडेंसी हटाकर Apple M5 पर क्लीन बिल्ड का समय 75 से 43 सेकंड किया।",
      "experience.item2Title": "स्वतंत्र Python इंजीनियर",
      "experience.item2Org": "Telegram ऑटोमेशन · AI एजेंट टूलिंग · डेटा और फ़ाइनेंस",
      "experience.item2Period": "2021 — अब तक",
      "experience.item2Bullet1": "Telegram के कई खातों से संदेश इकट्ठा करने और खोजने के लिए Python CLI tg-agent बनाया और जारी किया।",
      "experience.resume": "रिज़्यूमे प्रिंट करें या PDF सहेजें",
      "experience.item2Bullet2": "Yandex Direct के लिए OAuth लॉगिन से Claude Code में अभियान रिपोर्ट तक का MCP सर्वर बनाया।",
      "experience.item2Bullet3": "Playwright से hh.ru पर नौकरी खोजना और आवेदन करना स्वचालित किया।",

      "about.eyebrow": "परिचय",
      "about.title": "जटिल काम के लिए स्थिर सिस्टम",
      "about.copy1": "मैं AI एजेंट टूलिंग, Telegram ऑटोमेशन और डेटा सिस्टम बनाता हूँ — स्पष्ट व्यवहार, देखने योग्य विफलताओं और बिना उतार-चढ़ाव वाले संचालन को प्राथमिकता देते हुए।",
      "about.copy2": "जब किसी डिपेंडेंसी में फ़िक्स की ज़रूरत होती है, तो मैं स्थायी लोकल पैच बनाए रखने के बजाय सुधार सीधे अपस्ट्रीम में योगदान करना पसंद करता हूँ।",
      "about.stackLabel": "कार्य स्टैक",

      "contact.availability": "योगदान, टूलिंग और चुनिंदा कॉन्ट्रैक्ट कार्य के लिए उपलब्ध",
      "contact.title": "अपने प्रोजेक्ट पर बात करें",
      "contact.copy": "बताएँ कि आज आप कौन सा काम हाथ से करते हैं और क्या स्वचालित करना चाहते हैं।",
      "contact.telegram": "Telegram ↗",
      "contact.github": "GitHub ↗",

      "footer.copyright": "© axisrow · 2026",
      "footer.effectsPrefix": "Canvas इफ़ेक्ट्स का आधार: ",
      "footer.effectsLink": "Demoscene Classics ↗",
      "common.copied": "क्लिपबोर्ड पर कॉपी हो गया!",

      "fx.title": "FX प्लेग्राउंड",
      "fx.close": "पैनल बंद करें",
      "fx.toggle": "इफ़ेक्ट्स समायोजित करें",
      "fx.speed": "गति",
      "fx.animation": "बैकग्राउंड एनिमेशन",
      "fx.state.running": "चल रहा है",
      "fx.state.paused": "रुका हुआ",
      "fx.state.reduced": "सिस्टम ने रोका",
      "fx.state.unavailable": "अनुपलब्ध",
      "fx.reset": "रीसेट",
      "contact.copyEmail": "ईमेल पता कॉपी करें"
    }
  };

  // Supported-languages list + default read from the <meta name="i18n-languages">
  // tag in index.html's <head> — the single source of truth also read by the
  // inline pre-paint bootstrap script there, so the two never hardcode the
  // language list independently and silently diverge if a language is added.
  // Falls back to the current supported-languages list when the meta tag is
  // absent (e.g. this file's `vm` sandbox in tests/site-smoke.test.mjs has no
  // real DOM).
  var langMeta = typeof document !== "undefined" && document.querySelector
    ? document.querySelector('meta[name="i18n-languages"]')
    : null;
  var SUPPORTED = (langMeta && langMeta.content ? langMeta.content : "en,ru,zh,hi").split(",");
  var DEFAULT_LANG = (langMeta && langMeta.getAttribute("data-default")) || "ru";
  var STORAGE_KEY = "lang-choice";

  function detectLanguage() {
    try {
      var stored = localStorage.getItem(STORAGE_KEY);
      if (SUPPORTED.indexOf(stored) !== -1) return stored;
    } catch (error) {}
    try {
      var browserLangs = navigator.languages && navigator.languages.length
        ? navigator.languages
        : [navigator.language];
      for (var i = 0; i < browserLangs.length; i++) {
        var lang = String(browserLangs[i] || "").slice(0, 2).toLowerCase();
        if (SUPPORTED.indexOf(lang) !== -1) return lang;
      }
    } catch (error) {}
    return DEFAULT_LANG;
  }

  function translate(lang, key) {
    var dictionary = DICTIONARIES[lang] || DICTIONARIES[DEFAULT_LANG];
    if (Object.prototype.hasOwnProperty.call(dictionary, key)) return dictionary[key];
    var fallback = DICTIONARIES[DEFAULT_LANG];
    return Object.prototype.hasOwnProperty.call(fallback, key) ? fallback[key] : key;
  }

  // Substitutes {placeholder} tokens in a translated string with caller-supplied
  // values. Used for copy that embeds bot-synced data (star counts, PR counts,
  // dates) so those numbers live in one place (the DOM, updated daily by
  // profile/sync/apply_site_fragments.py) instead of being duplicated as
  // literals inside both language dictionaries above, where they'd silently
  // go stale every time the bot updates the page but not this file.
  function interpolate(text, vars) {
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, function (match, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) ? vars[name] : match;
    });
  }

  // Reads a node's `data-i18n-vars` attribute — a small JSON object of
  // placeholder values, e.g. {"count":"108","date":"2026-08-14"} — and returns
  // it, or null if absent/malformed (malformed is treated as "no vars", not an
  // error, so a bad attribute degrades to the untranslated {placeholder} tokens
  // rather than throwing and leaving the rest of the page untranslated).
  function readVars(node) {
    var raw = node.getAttribute("data-i18n-vars");
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (error) {
      return null;
    }
  }

  // Reads the hero's live profile counters straight from the DOM
  // (<span data-profile-value="…">), the same nodes
  // profile/sync/apply_site_fragments.py keeps current on every bot sync, so
  // meta.description/meta.ogDescription always interpolate today's numbers
  // instead of a snapshot baked into this dictionary at PR time.
  function readProfileVars(scope) {
    var doc = (scope && scope.ownerDocument) || (typeof document !== "undefined" ? document : null);
    if (!doc || !doc.querySelector) return null;
    var read = function (key) {
      var node = doc.querySelector('[data-profile-value="' + key + '"]');
      return node ? node.textContent.trim() : null;
    };
    var prs = read("merged_upstream_prs");
    var stars = read("stars_earned");
    var starred = read("starred_projects");
    if (prs === null || stars === null || starred === null) return null;
    return { prs: prs, stars: stars, starred: starred };
  }

  function applyTranslations(root, lang) {
    var scope = root || document;

    var textNodes = scope.querySelectorAll("[data-i18n]");
    for (var i = 0; i < textNodes.length; i++) {
      var node = textNodes[i];
      var key = node.getAttribute("data-i18n");
      if (key) node.textContent = interpolate(translate(lang, key), readVars(node));
    }

    var attrNodes = scope.querySelectorAll("[data-i18n-attr]");
    for (var j = 0; j < attrNodes.length; j++) {
      var attrNode = attrNodes[j];
      var spec = attrNode.getAttribute("data-i18n-attr");
      if (!spec) continue;
      var pairs = spec.split(",");
      for (var k = 0; k < pairs.length; k++) {
        var pair = pairs[k].split(":");
        var attrName = pair[0] && pair[0].trim();
        var attrKey = pair[1] && pair[1].trim();
        if (attrName && attrKey) attrNode.setAttribute(attrName, translate(lang, attrKey));
      }
    }

    var metaNodes = scope.querySelectorAll("[data-i18n-meta]");
    var profileVars = null;
    for (var m = 0; m < metaNodes.length; m++) {
      var metaNode = metaNodes[m];
      var metaKey = metaNode.getAttribute("data-i18n-meta");
      if (!metaKey) continue;
      var vars = readVars(metaNode);
      if (!vars && (metaKey === "meta.description" || metaKey === "meta.ogDescription")) {
        if (profileVars === null) profileVars = readProfileVars(scope) || false;
        vars = profileVars || null;
      }
      var value = interpolate(translate(lang, metaKey), vars);
      // SVG <title>/<desc> keep their source-case tagName ("title"/"desc"),
      // unlike HTML elements (always uppercased) — compare case-insensitively
      // so both the document <title> and an in-chart <title>/<desc> take the
      // textContent branch instead of falling through to setAttribute.
      var tag = metaNode.tagName.toLowerCase();
      if (tag === "title" || tag === "desc") metaNode.textContent = value;
      else metaNode.setAttribute("content", value);
    }
  }

  function setLanguage(lang, persist) {
    var next = SUPPORTED.indexOf(lang) !== -1 ? lang : DEFAULT_LANG;
    document.documentElement.lang = next;
    document.documentElement.dataset.lang = next;
    applyTranslations(document, next);
    if (persist) {
      try { localStorage.setItem(STORAGE_KEY, next); } catch (error) {}
    }
    return next;
  }

  window.PortfolioI18n = {
    SUPPORTED: SUPPORTED.slice(),
    DEFAULT_LANG: DEFAULT_LANG,
    detectLanguage: detectLanguage,
    translate: translate,
    applyTranslations: applyTranslations,
    setLanguage: setLanguage
  };

  // Apply immediately, synchronously, as this script parses — before the
  // browser paints the rest of the (English-authored) body. The <head>
  // bootstrap script already resolved dataset.lang and, for any non-English
  // result, added .lang-loading to hide <body> until this runs. Reuse that
  // resolution instead of re-detecting, then always remove the guard class
  // (even if translation throws) so a bad dictionary never leaves the page
  // blank.
  var root = document.documentElement;
  var resolvedLang = root.dataset.lang;
  if (SUPPORTED.indexOf(resolvedLang) === -1) resolvedLang = detectLanguage();
  try {
    setLanguage(resolvedLang, false);
  } finally {
    root.classList.remove("lang-loading");
  }

  var langSelect = document.getElementById("lang-select");
  var langIcon = document.querySelector("[data-lang-icon]");
  var menuToggle = document.getElementById("menu-toggle");

  function syncLangUi(lang) {
    if (langSelect) langSelect.value = lang;
    if (langIcon) langIcon.textContent = lang.toUpperCase();
    if (menuToggle) {
      var open = menuToggle.getAttribute("aria-expanded") === "true";
      menuToggle.setAttribute("aria-label", translate(lang, open ? "topbar.menuClose" : "topbar.menuOpen"));
    }
  }

  syncLangUi(resolvedLang);
  root.classList.add("translated");

  if (langSelect) {
    langSelect.addEventListener("change", function () {
      var next = setLanguage(langSelect.value, true);
      syncLangUi(next);
    });
  }
}());
