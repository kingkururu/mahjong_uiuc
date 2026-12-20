// Usage: node scripts/keepNewerClubData.mjs <published club-data dir> <local club-data dir> <build club-data dir>
// For each semester file published on the site that is newer (by importedAt) than the local copy,
// copies it into the local club-data and into the build, so a deploy never replaces newer data with older.
import { copyFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [publishedDir, localDir, buildDir] = process.argv.slice(2);
const importedAt = (path) => {
  try {
    return Date.parse(JSON.parse(readFileSync(path, "utf8")).importedAt) || 0;
  } catch {
    return 0;
  }
};

if (existsSync(publishedDir)) {
  for (const file of readdirSync(publishedDir).filter((name) => name.endsWith(".json"))) {
    const published = join(publishedDir, file);
    const local = join(localDir, file);
    if (importedAt(published) > importedAt(local)) {
      copyFileSync(published, local);
      copyFileSync(published, join(buildDir, file));
      console.log(`Kept the newer published ${file} (from the daily refresh).`);
    }
  }
}
