# Русский музыкальный архив для Spotify

Расширение для [Spicetify](https://spicetify.app). Когда в Spotify играет песня, которая есть в [Русском музыкальном архиве](https://russianmusicarchive.xyz), включается запись из архива. Перемотка, пауза и громкость работают как обычно. Бесплатно и без регистрации.

![Окно настроек и кнопка архива в плеере](preview.png)

Для телефона есть [версия для Android](https://github.com/ReduxHubDev/morphe-russian-music-archive).

## Установка по шагам

Описано для Windows, займёт около 5 минут. Удалять Spotify не нужно, вход сохранится.

> **Важно.** Нужен Spotify [с сайта spotify.com](https://www.spotify.com/download/). Версия из Microsoft Store не подойдёт: удалите её и поставьте с сайта. Откройте Spotify и войдите в аккаунт.

### 1. Откройте PowerShell

Нажмите «Пуск», напишите **PowerShell** и нажмите Enter. Откроется окно с текстом. Запускать от имени администратора не нужно.

### 2. Установите Spicetify

Это бесплатная программа, которая добавляет в Spotify расширения. Скопируйте команду, вставьте в окно правой кнопкой мыши и нажмите Enter:

```powershell
iwr -useb https://raw.githubusercontent.com/spicetify/cli/main/install.ps1 | iex
```

В конце спросят про **Marketplace**. Напишите `Y` и нажмите Enter. Spotify перезапустится.

### 3. Поставьте расширение

1. В Spotify наверху появится значок корзины, это Marketplace. Откройте его.
2. Зайдите в раздел «Расширения» (Extensions) и выберите сортировку «сначала новые».
3. Напишите в поиске **Russian Music** и установите карточку «Russian Music Archive».
4. Spotify попросит перезагрузку, согласитесь.

### 4. Проверьте

Включите «Девочка с каре» МУККА. Через пару секунд рядом с громкостью кнопка архива станет зелёной.

## Как пользоваться

- Левый клик по кнопке включает и выключает подмену.
- Правый клик открывает настройки: какие песни подменять, громкость архива, сервер. Они есть и в меню профиля: «Русский музыкальный архив».
- Подмена работает, когда звук идёт с этого компьютера. На телефоне и колонке играет обычный Spotify.

## Если не получилось

**Нет значка Marketplace или после обновления Spotify всё пропало.** Закройте Spotify, откройте PowerShell и выполните:

```powershell
spicetify restore backup apply
```

**Расширения нет в поиске.** Поиск видит только загруженные карточки. Поставьте сортировку «сначала новые» или пролистайте список ниже.

**Играет обычная версия песни.** Такой песни может не быть в архиве. С VPN откройте настройки архива и выберите сервер «Глобальный».

**Как обновить.** Расширение обновляется само при запуске Spotify.

**Как удалить.** Откройте карточку в Marketplace и удалите её.

## Установка командой, macOS и Linux

Для тех, у кого Spicetify уже стоит и Marketplace не нужен. Windows:

```powershell
irm https://raw.githubusercontent.com/ReduxHubDev/spicetify-russian-music-archive/main/rma-uncensored.js -OutFile "$env:APPDATA\spicetify\Extensions\rma-uncensored.js"
spicetify config extensions rma-uncensored.js
spicetify apply
```

macOS и Linux (сам Spicetify ставится по [его инструкции](https://spicetify.app/docs/getting-started)):

```sh
curl -fsSL https://raw.githubusercontent.com/ReduxHubDev/spicetify-russian-music-archive/main/rma-uncensored.js -o ~/.config/spicetify/Extensions/rma-uncensored.js
spicetify config extensions rma-uncensored.js
spicetify apply
```

Обновляется тоже само. Если ставили до 31 декабря 2026 года, один раз повторите первую команду и `spicetify apply`. Чтобы удалить: `spicetify config extensions rma-uncensored.js-`, затем `spicetify apply`.

## Что отправляется

Артист, название и длина песни, чтобы найти её в архиве. Архив не записывает эти запросы в журнал. Данные аккаунта Spotify расширение не отправляет.

Поиск и звук идут через открытый API: https://api.russianmusicarchive.xyz/v1/

## English

A [Spicetify](https://spicetify.app) extension that plays recordings from the [Russian Music Archive](https://russianmusicarchive.xyz) when the same song plays in Spotify, so you hear the version that was not cut. Left-click the player button to turn it on or off, right-click for settings. It sends only the artist, title and duration of the current song.
