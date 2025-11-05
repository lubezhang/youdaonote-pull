const fs = require("fs");
const path = require("path");

// File name sanitising regex to strip unsupported characters on most filesystems.
const INVALID_FILENAME_REGEX = /[\\/":|*?#>]/g;
const REPLACEABLE_SYMBOL_REGEX = /[<]/g;

/**
 * Resolve the base directory for runtime assets like config.json or cookies.json.
 * Mirrors the Python implementation that supported both source and packaged execution.
 */
function getScriptDirectory() {
  if (process.pkg) {
    return path.dirname(process.execPath);
  }
  return process.cwd();
}

/**
 * Normalise exported file names to avoid platform specific issues.
 * @param {string} name
 * @returns {string}
 */
function optimiseFileName(name) {
  return name
    .replace(/\n/g, "")
    .trim()
    .replace(REPLACEABLE_SYMBOL_REGEX, "_")
    .replace(INVALID_FILENAME_REGEX, "");
}

/**
 * Create a directory if it does not already exist.
 * @param {string} dirPath
 */
async function ensureDir(dirPath) {
  await fs.promises.mkdir(dirPath, { recursive: true });
}

module.exports = {
  ensureDir,
  getScriptDirectory,
  optimiseFileName,
};
