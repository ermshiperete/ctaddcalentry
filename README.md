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

### Interactive mode

Without `--csv`, the tool prompts you for:

- **Title** — name of the calendar entry
- **Date** — in `YYYY-MM-DD` format
- **Start time** — in `HH:MM` format
- **End time** — in `HH:MM` format
- **Description** — optional

### CSV import

Pass a CSV file to create multiple entries at once:

```bash
npm start -- --csv entries.csv
```

The CSV must have a header row with these columns (case-insensitive):

| Column      | Required | Example        |
|-------------|----------|----------------|
| title       | yes      | Team Meeting   |
| date        | yes      | 2025-08-01     |
| starttime   | yes      | 09:00          |
| endtime     | yes      | 10:30          |
| description | no       | Weekly standup  |

Example CSV:

```csv
title,date,starttime,endtime,description
Team Meeting,2025-08-01,09:00,10:30,Weekly standup
Youth Group,2025-08-02,18:00,20:00,
```

## Build

To compile to JavaScript:

```bash
npm run build
node dist/index.js
```
