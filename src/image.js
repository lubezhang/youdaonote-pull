const fs = require("fs");
const path = require("path");
const { URL } = require("url");
const axios = require("axios");
const FormData = require("form-data");
const { ensureDir } = require("./common");
const logger = require("./logger");

const REGEX_IMAGE_URL = /!\[.*?\]\((.*?note\.youdao\.com.*?)\)/g;
const REGEX_ATTACH = /\[(.*?)\]\(((http|https):\/\/note\.youdao\.com.*?)\)/g;
const IMAGES_DIR = "attachments";
const ATTACH_DIR = "attachments";

class ImagePull {
  constructor(youdaonoteApi, smmsSecretToken, isRelativePath, rootLocalDir) {
    this.youdaonoteApi = youdaonoteApi;
    this.smmsSecretToken = smmsSecretToken;
    this.isRelativePath = isRelativePath;
    this.rootLocalDir = rootLocalDir;
  }

  static _urlEncode(filePath) {
    return filePath.replace(/ /g, "%20");
  }

  async migrationYdnoteUrl(filePath) {
    let content = await fs.promises.readFile(filePath, "utf-8");

    const imageMatches = [...content.matchAll(REGEX_IMAGE_URL)];
    if (imageMatches.length > 0) {
      await logger.info(
        `正在转换有道云笔记「${filePath}」中的有道云图片链接...`
      );
    }
    for (const match of imageMatches) {
      const imageUrl = match[1];
      try {
        const imagePath = await this._getNewImagePath(filePath, imageUrl);
        if (imagePath && imagePath !== imageUrl) {
          let replacePath = imagePath;
          if (this.isRelativePath && !this.smmsSecretToken) {
            const idx = replacePath.indexOf(IMAGES_DIR);
            if (idx >= 0) {
              replacePath = replacePath.slice(idx);
            }
          }
          replacePath = ImagePull._urlEncode(replacePath);
          content = content.split(imageUrl).join(replacePath);
        }
      } catch (error) {
        await logger.info(
          `下载图片「${imageUrl}」可能失败！请检查图片！错误提示：${error}`
        );
      }
    }

    const attachMatches = [...content.matchAll(REGEX_ATTACH)];
    if (attachMatches.length > 0) {
      await logger.info(
        `正在转换有道云笔记「${filePath}」中的有道云附件链接...`
      );
    }
    for (const match of attachMatches) {
      const attachName = match[1];
      const attachUrl = match[2];
      const attachPath = await this._downloadYdnoteUrl(
        filePath,
        attachUrl,
        attachName
      );
      if (!attachPath) {
        continue;
      }
      let replacePath = attachPath;
      if (this.isRelativePath) {
        const idx = replacePath.indexOf(ATTACH_DIR);
        if (idx >= 0) {
          replacePath = replacePath.slice(idx);
        }
      }
      replacePath = ImagePull._urlEncode(replacePath);
      content = content.split(attachUrl).join(replacePath);
    }

    await fs.promises.writeFile(filePath, content, "utf-8");
  }

  async _getNewImagePath(filePath, imageUrl) {
    if (!this.smmsSecretToken) {
      const imagePath = await this._downloadYdnoteUrl(filePath, imageUrl);
      return imagePath || imageUrl;
    }
    const { url: newFileUrl, error } = await ImageUpload.uploadToSmms(
      this.youdaonoteApi,
      imageUrl,
      this.smmsSecretToken
    );
    if (!error && newFileUrl) {
      return newFileUrl;
    }
    if (error) {
      await logger.info(error);
    }
    const imagePath = await this._downloadYdnoteUrl(filePath, imageUrl);
    return imagePath || imageUrl;
  }

  async _downloadYdnoteUrl(filePath, url, attachName) {
    let response;
    try {
      response = await this.youdaonoteApi.httpGet(url, {
        responseType: "arraybuffer",
        validateStatus: () => true,
      });
    } catch (error) {
      await logger.info(
        `网络错误，「${url}」下载失败。错误提示：${error.message || error}`
      );
      return "";
    }

    const contentType =
      response.headers?.["content-type"] || response.headers?.["Content-Type"];
    const status = response.status;
    const fileType = attachName ? "附件" : "图片";
    if (status !== 200 || !contentType) {
      await logger.info(
        `下载「${url}」失败！${fileType}可能已失效，可浏览器登录有道云笔记后，查看${fileType}是否能正常加载`
      );
      return "";
    }

    const dirName = attachName ? ATTACH_DIR : IMAGES_DIR;
    const fileSuffix = attachName
      ? attachName
      : (() => {
          const parts = contentType.split("/");
          if (parts.length === 2) {
            return `.${parts[1].replace(";", "")}`;
          }
          return ".jpg";
        })();

    let localFileDir;
    if (filePath.indexOf(".") === -1 && this.rootLocalDir) {
      localFileDir = path.join(this.rootLocalDir, dirName);
    } else {
      localFileDir = path.join(path.dirname(filePath), dirName);
    }
    await ensureDir(localFileDir);

    const urlObj = new URL(url);
    const fileBasename = path.basename(urlObj.pathname);
    const finalUrl = resolveFinalUrl(response) || url;
    let fileName;
    try {
      const finalObj = new URL(finalUrl);
      const filenameParam =
        finalObj.searchParams.get("filename") ||
        finalObj.searchParams.get("download");
      if (filenameParam) {
        fileName = `${fileBasename}${filenameParam}`;
      }
    } catch (err) {
      fileName = null;
    }
    if (!fileName) {
      fileName = attachName || `${fileBasename}${fileSuffix}`;
    }
    const localFilePath = path.join(localFileDir, fileName);

    try {
      await fs.promises.writeFile(localFilePath, response.data);
      // await logger.info(`已将${fileType}「${url}」转换为「${localFilePath}」`);
    } catch (error) {
      await logger.info(`${url} ${fileType}有误！`);
      return "";
    }

    return localFilePath.replace(/\\/g, "/");
  }
}

class ImageUpload {
  static async uploadToSmms(youdaonoteApi, imageUrl, smmsSecretToken) {
    let smfile;
    try {
      const response = await youdaonoteApi.httpGet(imageUrl, {
        responseType: "arraybuffer",
        validateStatus: () => true,
      });
      if (response.status !== 200) {
        return {
          url: "",
          error: `下载「${imageUrl}」失败！图片可能已失效，可浏览器登录有道云笔记后，查看图片是否能正常加载`,
        };
      }
      smfile = response.data;
    } catch (error) {
      return {
        url: "",
        error: `下载「${imageUrl}」失败！图片可能已失效，可浏览器登录有道云笔记后，查看图片是否能正常加载`,
      };
    }

    const form = new FormData();
    form.append("smfile", Buffer.from(smfile), {
      filename: "image.png",
    });
    const headers = {
      ...form.getHeaders(),
      Authorization: smmsSecretToken,
    };

    let res;
    try {
      res = await axios.post("https://sm.ms/api/v2/upload", form, {
        headers,
        timeout: 5000,
        responseType: "json",
        validateStatus: () => true,
      });
    } catch (error) {
      return {
        url: "",
        error: `网络错误，上传「${imageUrl}」到 SM.MS 失败！将下载图片到本地。错误提示：${
          error.message || error
        }`,
      };
    }

    const resJson = res.data || {};
    if (resJson.success) {
      // await logger.info(`已将图片「${imageUrl}」转换为「${resJson.data.url}」`);
      return { url: resJson.data.url, error: "" };
    }
    if (resJson.code === "image_repeated") {
      // await logger.info(`已将图片「${imageUrl}」转换为「${resJson.images}」`);
      return { url: resJson.images, error: "" };
    }
    if (resJson.code === "flood") {
      return {
        url: "",
        error: `SM.MS 免费版每分钟限额 20 张图片，每小时限额 100 张图片，大小限制 5 M，上传失败！「${imageUrl}」未转换，将下载图片到本地`,
      };
    }
    return {
      url: "",
      error: `上传「${imageUrl}」到 SM.MS 失败，请检查图片 url 或 smms_secret_token（${smmsSecretToken}）是否正确！将下载图片到本地`,
    };
  }
}

function resolveFinalUrl(response) {
  return (
    response?.request?.res?.responseUrl ||
    response?.request?._currentUrl ||
    response?.request?._redirectable?._currentUrl ||
    response?.config?.url
  );
}

module.exports = {
  ImagePull,
  ImageUpload,
};
