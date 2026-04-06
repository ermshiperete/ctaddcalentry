# ctaddcalentry

A CLI tool to add calendar entries to [ChurchTools](https://church.tools).

## Setup

```bash
npm install
```

Copy the example config and fill in your ChurchTools credentials:

```bash
cp config.example.json config.json
```

```json
{
  "url": "https://your-instance.church.tools",
  "username": "your-username",
  "password": "your-password",
  "calendarId": 1
}
```

To find your `calendarId`, check the ChurchTools calendar settings or use the API endpoint `GET /api/calendars`.

## Usage

```bash
npm start
```

To use a config file at a custom path:

```bash
npm start -- /path/to/config.json
```

To list available calendars (useful for finding your `calendarId`):

```bash
npm start -- --list-calendars
```

The tool will prompt you for:

- **Title** — name of the calendar entry
- **Date** — in `YYYY-MM-DD` format
- **Start time** — in `HH:MM` format
- **End time** — in `HH:MM` format
- **Description** — optional

## Build

To compile to JavaScript:

```bash
npm run build
node dist/index.js
```
