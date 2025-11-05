const fs = require("fs");
const path = require("path");
const logger = require("./logger");
const { YoudaoNoteApi } = require("./api");
const { MARKDOWN_SUFFIX, YoudaoNoteConvert } = require("./convert");
const { ImagePull } = require("./image");
const {
  ensureDir,
  getScriptDirectory,
  optimiseFileName,
} = require("./common");

const FileType = {
  OTHER: "OTHER",
  MARKDOWN: "MARKDOWN",
  XML: "XML",
  JSON: "JSON",
};

const FileActionEnum = {
  CONTINUE: "跳过",
  ADD: "新增",
  UPDATE: "更新",
};

class YoudaoNotePull {
  constructor() {
    this.rootLocalDir = null;
    this.youdaonoteApi = null;
    this.smmsSecretToken = null;
    this.isRelativePath = null;
    this.windowsCtimeSetter = undefined;
  }

  async _convertConfig(configPath) {
    const pathToConfig =
      configPath || path.join(getScriptDirectory(), "config.json");
    const configRaw = await fs.promises.readFile(pathToConfig, "utf-8");
    let config;
    try {
      config = JSON.parse(configRaw);
    } catch (err) {
      return {
        config: null,
        error:
          "请检查「config.json」格式是否为 utf-8 格式的 json！建议使用 Sublime 编辑「config.json」",
      };
    }
    const keyList = [
      "local_dir",
      "ydnote_dir",
      "smms_secret_token",
      "is_relative_path",
    ];
    if (JSON.stringify(Object.keys(config)) !== JSON.stringify(keyList)) {
      return {
        config: null,
        error:
          "请检查「config.json」的 key 是否分别为 local_dir, ydnote_dir, smms_secret_token, is_relative_path",
      };
    }
    return { config, error: "" };
  }

  async _checkLocalDir(localDir, testDefaultDir) {
    if (!localDir) {
      const addDir = testDefaultDir || "youdaonote";
      const joined = path.join(getScriptDirectory(), addDir);
      localDir = joined.replace(/\\/g, "/");
    }
    try {
      await ensureDir(localDir);
    } catch (err) {
      return {
        localDir: "",
        error: `请检查「${localDir}」上层文件夹是否存在，并使用绝对路径！`,
      };
    }
    return { localDir, error: "" };
  }

  async _getYdnoteDirId(ydnoteDir) {
    const rootDirInfo = await this.youdaonoteApi.getRootDirInfoId();
    const rootDirId = rootDirInfo?.fileEntry?.id;
    if (!rootDirId) {
      return { dirId: "", error: "无法获取有道云笔记根目录 ID" };
    }
    if (!ydnoteDir) {
      return { dirId: rootDirId, error: "" };
    }
    const dirInfo = await this.youdaonoteApi.getDirInfoById(rootDirId);
    for (const entry of dirInfo?.entries || []) {
      const fileEntry = entry.fileEntry;
      if (fileEntry?.name === ydnoteDir) {
        return { dirId: fileEntry.id, error: "" };
      }
    }
    return { dirId: "", error: "有道云笔记指定顶层目录不存在" };
  }

  async getYdnoteDirId() {
    const { config, error } = await this._convertConfig();
    if (error) {
      return { dirId: "", error };
    }
    const { localDir, error: localError } = await this._checkLocalDir(
      config.local_dir
    );
    if (localError) {
      return { dirId: "", error: localError };
    }
    this.rootLocalDir = localDir;
    this.youdaonoteApi = new YoudaoNoteApi();
    try {
      await this.youdaonoteApi.loginByCookies();
      await logger.info("本次使用 Cookies 登录");
    } catch (err) {
      return { dirId: "", error: err.message || String(err) };
    }
    this.smmsSecretToken = config.smms_secret_token;
    this.isRelativePath = config.is_relative_path;
    return this._getYdnoteDirId(config.ydnote_dir);
  }

  async _judgeType(fileId, suffix) {
    if (suffix && suffix.toLowerCase() === MARKDOWN_SUFFIX) {
      return { fileType: FileType.MARKDOWN, buffer: null };
    }
    if (
      suffix === ".note" ||
      suffix === ".clip" ||
      suffix === "" ||
      suffix === null
    ) {
      const response = await this.youdaonoteApi.getFileById(fileId);
      const buffer = Buffer.from(response.data);
      const prefix = buffer.slice(0, 5).toString();
      if (prefix.startsWith("<?xml")) {
        return { fileType: FileType.XML, buffer };
      }
      if (buffer.slice(0, 2).toString() === '{"') {
        return { fileType: FileType.JSON, buffer };
      }
      return { fileType: FileType.OTHER, buffer };
    }
    return { fileType: FileType.OTHER, buffer: null };
  }

  async _getFileAction(localFilePath, modifyTime) {
    const exists = fs.existsSync(localFilePath);
    if (!exists) {
      return FileActionEnum.ADD;
    }
    const stats = await fs.promises.stat(localFilePath);
    const localMtime = stats.mtimeMs / 1000;
    if (modifyTime <= localMtime) {
      await logger.info(`此文件「${localFilePath}」不更新，跳过`);
      return FileActionEnum.CONTINUE;
    }
    return FileActionEnum.UPDATE;
  }

  async pullDirByIdRecursively(dirId, localDir) {
    const dirInfo = await this.youdaonoteApi.getDirInfoById(dirId);
    const entries = dirInfo?.entries;
    if (!Array.isArray(entries)) {
      throw new Error("有道云笔记修改了接口地址，此脚本暂时不能使用！请提 issue");
    }
    for (const entry of entries) {
      const fileEntry = entry.fileEntry;
      if (!fileEntry) {
        continue;
      }
      const id = fileEntry.id;
      const name = fileEntry.name;
      if (fileEntry.dir) {
        const subDir = path.join(localDir, name).replace(/\\/g, "/");
        await ensureDir(subDir);
        await this.pullDirByIdRecursively(id, subDir);
      } else {
        const modifyTime = Number(fileEntry.modifyTimeForSort);
        const createTime = Number(fileEntry.createTimeForSort);
        await this._addOrUpdateFile(
          id,
          name,
          localDir,
          modifyTime,
          createTime
        );
      }
    }
  }

  async _addOrUpdateFile(
    fileId,
    fileName,
    localDir,
    modifyTime,
    createTime
  ) {
    const optimisedName = optimiseFileName(fileName);
    const extName = path.extname(optimisedName);
    const extLower = extName.toLowerCase();
    const originalFilePath = path.join(localDir, optimisedName).replace(
      /\\/g,
      "/"
    );

    const { fileType, buffer } = await this._judgeType(fileId, extLower);
    const localFilePath =
      // fileType !== FileType.OTHER
      fileType !== '1'
        ? path
            .join(
              localDir,
              `${path.parse(optimisedName).name}${MARKDOWN_SUFFIX}`
            )
            .replace(/\\/g, "/")
        : originalFilePath;

    const fileAction = await this._getFileAction(localFilePath, modifyTime);
    if (fileAction === FileActionEnum.CONTINUE) {
      return;
    }

    if (fileAction === FileActionEnum.UPDATE && fs.existsSync(localFilePath)) {
      await fs.promises.unlink(localFilePath);
    }

    try {
      await this._pullFile(
        fileId,
        originalFilePath,
        localFilePath,
        fileType,
        extLower,
        buffer
      );
      if (fileType === FileType.OTHER){
        await logger.info(
          `${fileAction.valueOf()}「${localFilePath}」${
            fileType !== FileType.OTHER ? `，云笔记原格式为 ${fileType}` : ""
          }`
        );

      }
      await this._setFileTimes(localFilePath, createTime, modifyTime);
    } catch (error) {
      await logger.info(
        `${fileAction.valueOf()}「${originalFilePath}」可能失败！请检查文件！错误提示：${
          error.message || error
        }`
      );
    }
  }

  async _pullFile(
    fileId,
    filePath,
    localFilePath,
    fileType,
    youdaoFileSuffix,
    buffer
  ) {
    let fileBuffer = buffer;
    if (!fileBuffer) {
      const response = await this.youdaonoteApi.getFileById(fileId);
      fileBuffer = Buffer.from(response.data);
    }

    await fs.promises.writeFile(filePath, fileBuffer);

    if (fileType === FileType.XML) {
      try {
        await YoudaoNoteConvert.covertXmlToMarkdown(filePath);
      } catch (err) {
        await logger.info(
          "此 note 笔记应该为 17 年以前新建，格式为 html，将转换为 Markdown ..."
        );

      }
    } else if (fileType === FileType.JSON) {
      await YoudaoNoteConvert.covertJsonToMarkdown(filePath);
    } else if (fileType === FileType.OTHER) {
      try {
          await YoudaoNoteConvert.covertHtmlToMarkdown(filePath);
          await logger.info(
            `note 笔记转换 MarkDown 成功，文件路径为 ${localFilePath}`
          );
        } catch (htmlErr) {
          await logger.info(`note 笔记转换 MarkDown 失败，将跳过 ${htmlErr}`);
        }
    }

    if (fileType !== FileType.OTHER || youdaoFileSuffix === MARKDOWN_SUFFIX) {
      const imagePull = new ImagePull(
        this.youdaonoteApi,
        this.smmsSecretToken,
        this.isRelativePath,
        this.rootLocalDir
      );
      await imagePull.migrationYdnoteUrl(localFilePath);
    }
  }

  async _setWindowsCtime(filePath, createTime) {
    if (this.windowsCtimeSetter === undefined) {
      try {
        const setter = require("set-file-ctime");
        this.windowsCtimeSetter = setter;
      } catch (err) {
        this.windowsCtimeSetter = null;
      }
    }
    if (!this.windowsCtimeSetter) {
      return;
    }
    try {
      if (typeof this.windowsCtimeSetter === "function") {
        await this.windowsCtimeSetter(filePath, createTime);
      } else if (
        typeof this.windowsCtimeSetter.sync === "function" &&
        createTime instanceof Date
      ) {
        this.windowsCtimeSetter.sync(filePath, createTime);
      }
    } catch (err) {
      // ignore inability to set ctime
    }
  }

  async _setFileTimes(filePath, createTime, modifyTime) {
    if (!Number.isFinite(createTime) || !Number.isFinite(modifyTime)) {
      return;
    }
    const createDate = new Date(createTime * 1000);
    const modifyDate = new Date(modifyTime * 1000);
    if (Number.isNaN(createDate.getTime()) || Number.isNaN(modifyDate.getTime())) {
      return;
    }
    if (process.platform === "win32") {
      await this._setWindowsCtime(filePath, createDate);
    }
    await fs.promises.utimes(filePath, createDate, modifyDate);
  }
}

async function main() {
  const startTime = Date.now();
  try {
    const puller = new YoudaoNotePull();
    const { dirId, error } = await puller.getYdnoteDirId();
    if (error) {
      await logger.info(error);
      process.exitCode = 1;
      return;
    }
    await logger.info("正在 pull，请稍后 ...");
    await puller.pullDirByIdRecursively(dirId, puller.rootLocalDir);
    const duration = Math.round((Date.now() - startTime) / 1000);
    await logger.info(`运行完成！耗时 ${duration} 秒`);
  } catch (error) {
    const message = error?.message || String(error);
    await logger.info(`执行过程中出现错误：${message}`);
    process.exitCode = 1;
  }
}

main();
