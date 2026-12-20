import type { ClubSemester } from "./clubData";
import { ALL_SEMESTERS, combineSemesters } from "./combineSemesters";

/**
 * Club data files from `npm run import-club`. The dev server and the local phone build
 * (`npm run phone`) build them into the app. The published site (`npm run deploy`, Sunmyoung's choice
 * on 2026-10-21) fetches them as separate files instead, so the daily refresh job can update the data
 * without rebuilding the app. A plain `vite build` has no club data.
 */
const fetchClubData = import.meta.env.MODE === "pages";
const bundledFiles: Record<string, () => Promise<ClubSemester>> =
  import.meta.env.DEV || import.meta.env.MODE === "phone"
    ? import.meta.glob<ClubSemester>("/club-data/*.json", { import: "default" })
    : {};

/** One semester's file from the published site (a relative URL, so it works from the Pages subpath). */
async function fetchSemesterFile(semester: string): Promise<ClubSemester> {
  // "no-cache" checks for a newer file each time, so a refresh shows up without clearing the browser.
  const response = await fetch(`club-data/${semester}.json`, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Couldn't load the ${semester} club data (HTTP ${response.status}).`);
  return (await response.json()) as ClubSemester;
}

const semesterFiles: Record<string, () => Promise<ClubSemester>> = fetchClubData
  ? Object.fromEntries(__CLUB_SEMESTERS__.map((semester) => [`/club-data/${semester}.json`, () => fetchSemesterFile(semester)]))
  : bundledFiles;

const SEASON_ORDER: Record<string, number> = { sp: 1, su: 2, fa: 3 };

function semesterOf(path: string): string {
  return path.split("/").pop()!.replace(".json", "");
}

/** Imported semesters, newest first (e.g. ["fa26", "su26", "sp26"]). */
export function availableSemesters(): string[] {
  const sortKey = (semester: string) => Number(semester.slice(2)) * 10 + (SEASON_ORDER[semester.slice(0, 2)] ?? 0);
  return Object.keys(semesterFiles)
    .map(semesterOf)
    .sort((first, second) => sortKey(second) - sortKey(first));
}

const loaded = new Map<string, Promise<ClubSemester>>();

/**
 * One semester's data, or every semester combined when `semester` is ALL_SEMESTERS. Each is loaded
 * (and combined) only once, so switching back and forth is instant.
 */
export function loadSemester(semester: string): Promise<ClubSemester> {
  let promise = loaded.get(semester);
  if (!promise) {
    promise = readSemester(semester);
    loaded.set(semester, promise);
    // Don't remember failures, so a retry can succeed.
    promise.catch(() => loaded.delete(semester));
  }
  return promise;
}

async function readSemester(semester: string): Promise<ClubSemester> {
  if (semester === ALL_SEMESTERS) {
    return combineSemesters(await Promise.all(Object.keys(semesterFiles).map((path) => loadSemester(semesterOf(path)))));
  }
  const path = Object.keys(semesterFiles).find((candidate) => semesterOf(candidate) === semester);
  if (!path) {
    throw new Error(`No data for ${semester}. Run: npm run import-club -- ${semester}`);
  }
  return semesterFiles[path]();
}
