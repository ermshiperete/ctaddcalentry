import {
  activateLogging,
  churchtoolsClient,
  errorHelper,
} from "@churchtools/churchtools-client";
import { wrapper } from "axios-cookiejar-support";
import { CookieJar } from "tough-cookie";
import * as readlineSync from "readline-sync";
import * as fs from "node:fs";
import * as path from "node:path";

interface Config {
  url: string;
  username: string;
  password: string;
  calendarId: number;
  apiToken?: string;
}

function loadConfig(configPath: string): Config {
  const resolved = path.resolve(configPath);
  if (!fs.existsSync(resolved)) {
    console.error(`Config file not found: ${resolved}`);
    process.exit(1);
  }
  const raw = fs.readFileSync(resolved, "utf-8");
  const config = JSON.parse(raw) as Config;

  for (const key of ["url", "username", "password", "calendarId"] as const) {
    if (config[key] === undefined) {
      console.error(`Missing required config field: "${key}"`);
      process.exit(1);
    }
  }
  return config;
}

function promptEntry() {
  const title = readlineSync.question("Title: ");
  if (!title) {
    console.error("Title is required.");
    process.exit(1);
  }

  const dateStr = readlineSync.question("Date (YYYY-MM-DD): ");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    console.error("Invalid date format. Use YYYY-MM-DD.");
    process.exit(1);
  }

  const startTime = readlineSync.question("Start time (HH:MM): ");
  if (!/^\d{2}:\d{2}$/.test(startTime)) {
    console.error("Invalid time format. Use HH:MM.");
    process.exit(1);
  }

  const endTime = readlineSync.question("End time (HH:MM): ");
  if (!/^\d{2}:\d{2}$/.test(endTime)) {
    console.error("Invalid time format. Use HH:MM.");
    process.exit(1);
  }

  const description = readlineSync.question("Description (optional): ");

  return {
    caption: title,
    startDate: `${dateStr}T${startTime}:00`,
    endDate: `${dateStr}T${endTime}:00`,
    allDay: false,
    note: description || "",
    repeatId: 0,
  };
}

async function login(config: Config) {
  churchtoolsClient.setCookieJar(wrapper, new CookieJar());
  churchtoolsClient.setBaseUrl(config.url);

  try {
    if (config.apiToken) {
      churchtoolsClient.setUnauthorizedInterceptor(config.apiToken);
    } else {
      await churchtoolsClient.post("/login", {
        username: config.username,
        password: config.password,
      });
    }
  } catch (error) {
    console.error(
      "Login failed:",
      errorHelper.getTranslatedErrorMessage(error)
    );
    process.exit(1);
  }

  const whoAmI = await churchtoolsClient.get<{ firstName: string; lastName: string }>("/whoami");
  console.log(`Logged in as: ${whoAmI.firstName} ${whoAmI.lastName}`);
}

async function listCalendars() {
  const calendars = await churchtoolsClient.get<{ id: number; name: string }[]>("/calendars");
  console.log("\nAvailable calendars:");
  for (const cal of calendars) {
    console.log(`  ${cal.id}: ${cal.name}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const showCalendars = args.includes("--list-calendars");
  const configPath = args.find((a) => !a.startsWith("--")) || "config.json";

  const config = loadConfig(configPath);
  activateLogging();
  await login(config);

  if (showCalendars) {
    await listCalendars();
    return;
  }

  // Prompt user for calendar entry details
  const entry = promptEntry();

  // Create calendar appointment
  try {
    const result = await churchtoolsClient.post<{ id: number; caption: string }>(
      `/calendars/${config.calendarId}/appointments`,
      entry
    );
    console.log(`\nCalendar entry created successfully! (ID: ${result.id})`);
  } catch (error) {
    console.error(
      "Failed to create calendar entry:",
      errorHelper.getTranslatedErrorMessage(error)
    );
    process.exit(1);
  }
}

main();
