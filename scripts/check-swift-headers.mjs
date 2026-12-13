import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { basename } from "node:path";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const shallow = git("rev-parse", "--is-shallow-repository").trim() === "true";
if (shallow && process.argv.includes("--require-history")) {
  throw new Error(
    "Checking Swift creation dates in CI needs full Git history.",
  );
}

const template = readFileSync(
  "apps/native/templates/IDETemplateMacros.plist",
  "utf8",
).match(/<key>FILEHEADER<\/key>\s*<string>([\s\S]*?)<\/string>/)?.[1];
if (!template) throw new Error("Missing Xcode FILEHEADER template.");

const files = git(
  "ls-files",
  "--cached",
  "--others",
  "--exclude-standard",
  "-z",
  "--",
  ...["targets", "modules", "swift-tests"].map(
    (folder) => `:(glob)apps/native/${folder}/**/*.swift`,
  ),
)
  .split("\0")
  .filter(
    (file) =>
      file &&
      !file.endsWith(".generated.swift") &&
      lstatSync(file, { throwIfNoEntry: false })?.isFile(),
  );
if (!files.length) throw new Error("No authored Swift sources found.");

for (const file of files) {
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  const offset =
    basename(file) === "Package.swift" &&
    lines[0].startsWith("// swift-tools-version:")
      ? 1
      : 0;
  const date = lines[offset + 4]?.match(/(\d{4}-\d{2}-\d{2})\.$/)?.[1];
  if (
    !date ||
    Number.isNaN(Date.parse(date)) ||
    !new Date(date).toISOString().startsWith(date)
  ) {
    console.error(
      `${file}:${offset + 5}: missing or invalid creation date (YYYY-MM-DD)`,
    );
    process.exitCode = 1;
    continue;
  }
  // New files and shallow local clones have no trustworthy Git date yet.
  const created = shallow
    ? ""
    : git(
        "log",
        "--follow",
        "--diff-filter=A",
        "-1",
        "--format=%ad",
        "--date=short",
        "--",
        file,
      ).trim();
  const iso = created || date;
  // Xcode supplies the initial comment prefix itself.
  const header = `//${template}`
    .replace("___FILENAME___", () => basename(file))
    .replace("___PROJECTNAME___", "ConPaws")
    .replace("___DATE___", iso)
    .replace("___YEAR___", iso.slice(0, 4))
    .split("\n");
  const mismatch = header.findIndex(
    (line, index) => lines[index + offset] !== line,
  );
  if (mismatch === -1) continue;
  console.error(
    `${file}:${offset + mismatch + 1}: expected ${header[mismatch]}`,
  );
  process.exitCode = 1;
}
if (shallow) console.log("Shallow clone. Git date comparison skipped.");
console.log(
  `Checked ${files.length} Swift headers against the ConPaws Xcode template.`,
);
