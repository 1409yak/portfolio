# Портфолио 3D-моделлера Minecraft — Halik_Guy_

Статический сайт-портфолио на чистом **HTML, CSS и Vanilla JS (ES Modules)** без сборщиков (Webpack/Vite) и без бэкенда. Готов к прямому деплою на **GitHub Pages** или **Cloudflare Pages**.

Включает:
- Группировку моделей по **категориям** с горизонтальной каруселью (стрелки, drag мышью, свайп).
- Интерактивный **3D-просмотрщик на Three.js** с пиксельной фильтрацией (`NearestFilter`) для Minecraft-текстур, авто-масштабом, поддержкой анимаций из `.glb`, переключением освещения и режимом Wireframe.
- **Автоматическую генерацию превью** для `.glb`-моделей через один общий скрытый (offscreen) `WebGLRenderer`, если отдельная картинка `preview` не указана.
- Безопасную работу с пробелами в путях (`encodeURI()`).

---

## Локальный запуск

Откройте папку через локальный сервер (например, **Live Server** в VS Code или `python -m http.server 8000`) — из-за `fetch('projects.json')` и ES Modules браузеры не загружают конфиг при открытии через `file://`.

---

## 1. Как добавить новую модель в существующую категорию

1. Экспортируйте модель из **Blockbench** в формат **`.glb`** (`File → Export → Export glTF Model`, **Encoding:** `Binary (.glb)`).
2. Положите `.glb`-файл в нужную папку внутри `projects/`, например:
   ```text
   projects/New Year/candy_cane.glb
   ```
3. Откройте [`projects.json`](projects.json) и добавьте запись в массив `models` нужной категории:
   ```json
   {
     "id": "candy_cane",
     "title": "Леденцовая трость",
     "category": "Новогодний",
     "badge": "Decor",
     "description": "Праздничный уличный декор.",
     "file": "projects/New Year/candy_cane.glb"
   }
   ```
   - Если у `.glb` **нет встроенной текстуры**, укажите опциональное поле `"texture"` (на уровне категории или конкретной модели), например `"texture": "projects/New Year/new_year_city.png"`. Сайт сам подхватит её с `NearestFilter`, `generateMipmaps = false` и `SRGBColorSpace`.
   - Поле `"preview"` **необязательно**: если его не указывать, сайт автоматически отрендерит статичный снимок самой `.glb`-модели. Если позже захотите поставить свой рендер, просто добавьте `"preview": "projects/New Year/candy_cane_preview.png"`.

---

## 2. Как добавить новую категорию

1. Создайте новую папку в `projects/`, например `projects/Furniture/` (или `projects/Weapons/`), и положите туда `.glb`-файлы.
2. В [`projects.json`](projects.json) добавьте новый объект в массив `"categories"`:
   ```json
   {
     "id": "furniture",
     "title": "Мебель",
     "description": "Интерьерные объекты и реквизит для помещений",
     "tags": ["Blockbench", "Interior", "Props"],
     "models": [
       {
         "id": "wooden_chair",
         "title": "Деревянный стул",
         "category": "Мебель",
         "badge": "Props",
         "description": "Простой деревянный стул для таверны или дома.",
         "file": "projects/Furniture/wooden_chair.glb"
       }
     ]
   }
   ```
   Новая горизонтальная секция появится на сайте автоматически.

---

## 3. Как задеплоить сайт

### GitHub Pages
1. Загрузите все файлы в репозиторий на GitHub (`index.html`, `styles.css`, `app.js`, `projects.json`, папку `projects/`).
2. Откройте **Settings → Pages**.
3. В **Source** выберите **Deploy from a branch**, ветку `main`, папку `/ (root)`, нажмите **Save**.

### Cloudflare Pages
1. Откройте **Cloudflare Dashboard → Workers & Pages → Create → Pages**.
2. Подключите репозиторий (или используйте **Direct Upload**).
3. Оставьте **Framework preset:** `None`, **Build command:** пустым, **Build output directory:** `/`.
4. Нажмите **Save and Deploy**.

> **Важно:** соблюдайте точный регистр букв в именах папок и файлов в `projects.json` — на GitHub Pages и Cloudflare Pages пути чувствительны к регистру.

---

## Структура проекта

```text
.
├── index.html          # Разметка, Hero (Halik_Guy_), модалка 3D-вьюера
├── styles.css          # Тёмная тема, glassmorphism, карусель, адаптивность
├── app.js              # Категории, offscreen-превью, карусель и 3D-вьюер
├── projects.json       # Конфиг категорий и моделей
├── README.md           # Эта инструкция
└── projects/
    └── New Year/
        ├── ded_moroz_mailbox.glb
        ├── gift_stack.glb
        ├── glowing_bauble.glb
        ├── mandarin_crate.glb
        ├── snowman_bucket.glb
        ├── year_2027_sign.glb
        └── new_year_city.png   # Общая текстура (не карточка)
```
