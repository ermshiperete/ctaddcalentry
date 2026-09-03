import {
  activateLogging,
  churchtoolsClient,
  errorHelper,
  LOG_LEVEL_INFO,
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

interface CTGroup {
  id: number;
  name: string;
  nameTranslated?: string;
}

interface CTPerson {
  id: number;
  firstName: string;
  lastName: string;
  nickname?: string;
  email?: string;
  birthday?: string;
}

interface AppointmentData {
  title: string;
  startDate: string;
  endDate: string;
  allDay: boolean;
  note: string;
  repeatId: number;
  isInternal: boolean;
  resource?: string;
  group?: string;
}

function toUtcIso(dateStr: string, timeStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [h, min] = timeStr.split(":").map(Number);
  const local = new Date(y, m - 1, d, h, min, 0);
  return local.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function promptEntry(): AppointmentData[] {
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

  return [{
    title: title,
    startDate: toUtcIso(dateStr, startTime),
    endDate: toUtcIso(dateStr, endTime),
    allDay: false,
    note: description || "",
    repeatId: 0,
    isInternal: true,
  }];
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

function loadEntriesFromCsv(csvPath: string): AppointmentData[] {
  const resolved = path.resolve(csvPath);
  if (!fs.existsSync(resolved)) {
    console.error(`CSV file not found: ${resolved}`);
    process.exit(1);
  }

  const lines = fs.readFileSync(resolved, "utf-8")
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "");

  if (lines.length < 2) {
    console.error("CSV file must have a header row and at least one data row.");
    process.exit(1);
  }

  const header = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const required = ["title", "date", "starttime", "endtime"];
  for (const field of required) {
    if (!header.includes(field)) {
      console.error(`CSV missing required column: "${field}"`);
      process.exit(1);
    }
  }

  const entries: AppointmentData[] = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const row: Record<string, string> = {};
    for (let j = 0; j < header.length; j++) {
      row[header[j]] = (values[j] ?? "").trim();
    }

    if (!row["title"]) {
      console.error(`Row ${i + 1}: title is required.`);
      process.exit(1);
    }

    entries.push({
      title: row["title"],
      startDate: toUtcIso(row["date"], row["starttime"]),
      endDate: toUtcIso(row["date"], row["endtime"]),
      allDay: false,
      note: row["description"] || "",
      repeatId: 0,
      isInternal: true,
      resource: row["resource"] || undefined,
      group: row["group"] || undefined,
    });
  }

  return entries;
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

interface CTResource {
  id: number;
  name: string;
  nameTranslated: string;
}

let cachedResources: CTResource[] | null = null;

async function fetchResources(): Promise<CTResource[]> {
  if (cachedResources) {
    return cachedResources;
  }
  const masterData = await churchtoolsClient.get<{ resources: CTResource[] }>("/resource/masterdata");
  cachedResources = masterData.resources ?? [];
  return cachedResources;
}

async function resolveResourceId(resourceName: string): Promise<number | null> {
  const resources = await fetchResources();
  const nameLower = resourceName.toLowerCase();
  const match = resources.find(
    (r) => r.name?.toLowerCase() === nameLower || r.nameTranslated?.toLowerCase() === nameLower
  );
  if (!match) {
    console.error(`Resource not found: "${resourceName}". Available resources:`);
    for (const r of resources) {
      console.error(`  ${r.id}: ${r.nameTranslated || r.name}`);
    }
    return null;
  }
  return match.id;
}

let cachedGroups: CTGroup[] | null = null;

async function fetchGroups(): Promise<CTGroup[]> {
   if (cachedGroups) {
     return cachedGroups;
   }
   const result = await churchtoolsClient.get<CTGroup[]>("/groups?limit=50");
   cachedGroups = result ?? [];
   return cachedGroups;
 }

async function resolveGroupId(groupName: string): Promise<number | null> {
  const groups = await fetchGroups();
  const nameLower = groupName.toLowerCase();
  const match = groups.find(
    (g) => g.name?.toLowerCase() === nameLower ||
           g.nameTranslated?.toLowerCase() === nameLower
  );
  if (!match) {
    console.error(`Group not found: "${groupName}". Available groups:`);
    for (const g of groups) {
      console.error(`  ${g.id}: ${g.nameTranslated || g.name}`);
    }
    return null;
  }
  return match.id;
}

async function getGroupMembers(groupId: number): Promise<CTPerson[]> {
  try {
    const result = await churchtoolsClient.get<any>(
      `/groups/${groupId}/members`);

    const persons: CTPerson[] = [];
    if (result) {

      Object.values(result).forEach((personData: any) => {
        if (personData.personId <= 0) {
          return;
        }
        persons.push({
          id: personData.personId,
          firstName: personData.person.domainAttributes.firstName,
          lastName: personData.person.domainAttributes.lastName,
        });
      });
    }
    return persons;
  } catch (error) {
    console.error("Failed to fetch persons from group:",
      errorHelper.getTranslatedErrorMessage(error));
    return [];
  }
}

async function fetchAppointmentMembers(
  appointment: AppointmentData
): Promise<CTPerson[]> {
  if (appointment.group) {
    const groupId = await resolveGroupId(appointment.group);
    if (groupId === null) {
      console.error(`Skipping "${appointment.title}" — group "${appointment.group}" not found.`);
      return [];
    }
    return await getGroupMembers(groupId);
  }
  return [];
}

async function listCalendars() {
  const calendars = await churchtoolsClient.get<{ id: number; name: string }[]>("/calendars");
  console.log("\nAvailable calendars:");
  for (const cal of calendars) {
    console.log(`  ${cal.id}: ${cal.name}`);
  }
}

function getArgValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

async function createAppointments(calendarId: number, entries: AppointmentData[]) {
  for (const entry of entries) {
    try {
      const members = await fetchAppointmentMembers(entry);
      const { resource, group, ...appointmentFields } = entry;

      let bookings: { resourceId: number; statusId: number, leadTimeMinutes: number, afterwardMinutes: number }[] | undefined;
      if (resource) {
        const resourceId = await resolveResourceId(resource);
        if (resourceId === null) {
          console.error(`Skipping "${entry.title}" — resource "${resource}" not found.`);
          continue;
        }
        bookings = [{ resourceId, statusId: 2, leadTimeMinutes: 0, afterwardMinutes: 0 }];
      }

      const body = { ...appointmentFields, ...(bookings ? { bookings } : {}) };

      const result = await churchtoolsClient.post<{ id: number; title: string }>(
        `/calendars/${calendarId}/appointments`,
        body
      );
      const resourceInfo = resource ? ` (resource: ${resource})` : "";
      const appointmentId = result.id;
      console.log(`Created: "${result.title}" (ID: ${result.id})${resourceInfo}`);
      for (const member of members) {
        const meetingRequestResult = await churchtoolsClient.post<any>(
          `/calendars/${calendarId}/appointments/${appointmentId}/meetingrequests`,
          { inviteeId: member.id }
        );
        console.log(`Added meetingrequest for ${member.firstName} ${member.lastName}`);
      }
    } catch (error) {
      console.error(
        `Failed to create "${entry.title}":`,
        errorHelper.getTranslatedErrorMessage(error)
      );
    }
  }
}

async function main() {
   const args = process.argv.slice(2);
   const showCalendars = args.includes("--list-calendars");
   const csvPath = getArgValue(args, "--csv");
   const configPath = args.find((a) => !a.startsWith("--") && a !== csvPath) || "config.json";

   const config = loadConfig(configPath);
   activateLogging(LOG_LEVEL_INFO);
   await login(config);

   if (showCalendars) {
     await listCalendars();
     return;
   }

   const entries = csvPath ? loadEntriesFromCsv(csvPath) : promptEntry();

   console.log(`\nCreating ${entries.length} calendar ${entries.length > 1 ? 'entries' : 'entry'}...\n`);
   await createAppointments(config.calendarId, entries);
 }

main();
