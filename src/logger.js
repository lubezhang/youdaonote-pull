const fs = require("fs");
const path = require("path");
const util = require("util");
const { getScriptDirectory, ensureDir } = require("./common");

const DATE_FORMAT = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

class Logger {
  constructor() {
    this.baseDir = path.join(getScriptDirectory(), "logs");
    this.stream = null;
    this.level = "info";
  }

  async init() {
    if (this.stream) {
      return;
    }
    await ensureDir(this.baseDir);
    const stamp = this._timestampForFile();
    const logPath = path.join(this.baseDir, `pull-${stamp}.log`);
    this.stream = fs.createWriteStream(logPath, {
      flags: "a",
      encoding: "utf-8",
    });
  }

  _timestampForFile() {
    const now = new Date();
    const yyyy = now.getFullYear().toString();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const mi = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    return `${yyyy}${mm}${dd}-${hh}${mi}${ss}`;
  }

  _format(level, args) {
    const msg = util.format(...args);
    const now = new Date();
    const formattedDate = DATE_FORMAT.format(now).replace(/\//g, "/");
    return `${formattedDate} ${level.toUpperCase()} : ${msg}\n`;
  }

  async log(level, ...args) {
    await this.init();
    const line = this._format(level, args);
    process.stdout.write(line);
    if (this.stream) {
      this.stream.write(line);
    }
  }

  info(...args) {
    return this.log("info", ...args);
  }

  debug(...args) {
    return this.log("debug", ...args);
  }

  warn(...args) {
    return this.log("warn", ...args);
  }

  error(...args) {
    return this.log("error", ...args);
  }
}

module.exports = new Logger();
