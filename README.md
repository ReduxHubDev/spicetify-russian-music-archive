# Русский музыкальный архив для Spotify

Расширение для [Spicetify](https://spicetify.app). Когда в Spotify играет песня, которая есть в [Русском музыкальном архиве](https://russianmusicarchive.xyz), включается запись из архива. Перемотка, пауза и громкость работают как обычно. Бесплатно и без регистрации.

![Окно настроек и кнопка «Из архива» в плеере](preview.png)

## Установка

Нужен Spotify для компьютера с сайта spotify.com, не из Microsoft Store, и [установленный Spicetify](https://spicetify.app/docs/getting-started).

### Через Marketplace

Откройте Marketplace в Spotify, раздел «Расширения». Выберите сортировку «сначала новые» и введите в поиск «Russian Music»: поиск видит только уже загруженные карточки. Нажмите на карточку «Russian Music Archive» и установите.

### Командой

Windows, PowerShell без прав администратора:

```powershell
irm https://raw.githubusercontent.com/ReduxHubDev/spicetify-russian-music-archive/main/rma-uncensored.js -OutFile "$env:APPDATA\spicetify\Extensions\rma-uncensored.js"
spicetify config extensions rma-uncensored.js
spicetify apply
```

macOS и Linux:

```sh
curl -fsSL https://raw.githubusercontent.com/ReduxHubDev/spicetify-russian-music-archive/main/rma-uncensored.js -o ~/.config/spicetify/Extensions/rma-uncensored.js
spicetify config extensions rma-uncensored.js
spicetify apply
```

Для проверки включите «Девочка с каре» МУККА. Через пару секунд рядом с громкостью появится надпись «Из архива».

## Как пользоваться

- Левый клик по кнопке включает и выключает подмену.
- Правый клик открывает настройки: какие песни подменять, громкость архива, сервер, надпись. Они есть и в меню профиля: «Русский музыкальный архив».
- Подмена работает, когда звук идёт с этого компьютера. На телефоне и колонке играет обычный Spotify.

## Обновить или удалить

Расширение из Marketplace обновляется само. Если ставили командой, повторите её.

Если расширение пропало после обновления Spotify, выполните `spicetify restore backup apply`.

Удалить: `spicetify config extensions rma-uncensored.js-`, затем `spicetify apply`.

## Что отправляется

Артист, название и длина песни, чтобы найти её в архиве. Архив не записывает эти запросы в журнал. Данные аккаунта Spotify расширение не отправляет.

Поиск и звук идут через открытый API: https://api.russianmusicarchive.xyz/v1/

## English

A [Spicetify](https://spicetify.app) extension that plays recordings from the [Russian Music Archive](https://russianmusicarchive.xyz) when the same song plays in Spotify, so you hear the version that was not cut. Left-click the player button to turn it on or off, right-click for settings. It sends only the artist, title and duration of the current song.
