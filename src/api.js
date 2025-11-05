const fs = require("fs");
const path = require("path");
const axios = require("axios");
const { getScriptDirectory } = require("./common");

class YoudaoNoteApi {
  constructor(cookiesPath) {
    this.cookiesPath =
      cookiesPath || path.join(getScriptDirectory(), "cookies.json");
    this.cstk = null;
    this.cookieHeader = null;
    this.baseHeaders = {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.4896.88 Safari/537.36",
      Accept: "*/*",
      "Accept-Encoding": "gzip, deflate",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      "sec-ch-ua":
        '" Not A;Brand";v="99", "Chromium";v="100", "Google Chrome";v="100"',
      "sec-ch-ua-mobile": "?0",
      "sec-ch-ua-platform": '"macOS"',
      Referer: "https://note.youdao.com/",
    };
    this.client = axios.create({
      timeout: 30000,
    });
  }

  static get ROOT_ID_URL() {
    return "https://note.youdao.com/yws/api/personal/file?method=getByPath&keyfrom=web&cstk={cstk}";
  }

  static get DIR_MES_URL() {
    return "https://note.youdao.com/yws/api/personal/file/{dir_id}?all=true&f=true&len=1000&sort=1&isReverse=false&method=listPageByParentId&keyfrom=web&cstk={cstk}";
  }

  static get FILE_URL() {
    return "https://note.youdao.com/yws/api/personal/sync?method=download&_system=macos&_systemVersion=&_screenWidth=1280&_screenHeight=800&_appName=ynote&_appuser=0123456789abcdeffedcba9876543210&_vendor=official-website&_launch=16&_firstTime=&_deviceId=0123456789abcdef&_platform=web&_cityCode=110000&_cityName=&sev=j1&keyfrom=web&cstk={cstk}";
  }

  async loginByCookies() {
    const cookies = await this._convertCookies();
    this.cookieHeader = cookies
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
    this.client.defaults.headers.Cookie = this.cookieHeader;
    const cstkCookie = cookies.find(([name]) => name === "YNOTE_CSTK");
    if (!cstkCookie || !cstkCookie[1]) {
      throw new Error("YNOTE_CSTK 字段为空");
    }
    this.cstk = cstkCookie[1];
  }

  async _convertCookies() {
    const buffer = await fs.promises.readFile(this.cookiesPath);
    const jsonStr = buffer.toString("utf-8");
    let cookiesJson;
    try {
      cookiesJson = JSON.parse(jsonStr);
    } catch (err) {
      throw new Error(`转换「${this.cookiesPath}」为字典时出现错误`);
    }
    const cookies = cookiesJson.cookies;
    if (!Array.isArray(cookies)) {
      throw new Error(`「${this.cookiesPath}」中 cookies 字段格式错误`);
    }
    return cookies;
  }

  _mergeHeaders(headers = {}) {
    return { ...this.baseHeaders, Cookie: this.cookieHeader, ...headers };
  }

  async httpGet(url, options = {}) {
    const response = await this.client.get(url, {
      responseType: options.responseType || "json",
      headers: this._mergeHeaders(options.headers),
      validateStatus:
        options.validateStatus || ((status) => status >= 200 && status < 400),
    });
    return response;
  }

  async httpPost(url, data = {}, options = {}) {
    let payload = data;
    let headers = this._mergeHeaders(options.headers);
    if (
      !(payload instanceof URLSearchParams) &&
      typeof payload === "object" &&
      !Buffer.isBuffer(payload)
    ) {
      const params = new URLSearchParams();
      Object.entries(payload).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          params.append(key, value);
        }
      });
      payload = params.toString();
      headers = {
        ...headers,
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      };
    }

    const response = await this.client.post(url, payload, {
      responseType: options.responseType || "json",
      headers,
      validateStatus:
        options.validateStatus || ((status) => status >= 200 && status < 400),
    });
    return response;
  }

  async getRootDirInfoId() {
    const data = {
      path: "/",
      entire: "true",
      purge: "false",
      cstk: this.cstk,
    };
    const url = YoudaoNoteApi.ROOT_ID_URL.replace("{cstk}", this.cstk);
    const response = await this.httpPost(url, data);
    return response.data;
  }

  async getDirInfoById(dirId) {
    const url = YoudaoNoteApi.DIR_MES_URL.replace("{dir_id}", dirId).replace(
      "{cstk}",
      this.cstk
    );
    const response = await this.httpGet(url);
    return response.data;
  }

  async getFileById(fileId, options = {}) {
    const data = {
      fileId,
      version: -1,
      convert: "true",
      editorType: 1,
      cstk: this.cstk,
    };
    const url = YoudaoNoteApi.FILE_URL.replace("{cstk}", this.cstk);
    const response = await this.httpPost(url, data, {
      responseType: options.responseType || "arraybuffer",
      validateStatus:
        options.validateStatus || ((status) => status >= 200 && status < 400),
    });
    return response;
  }
}

module.exports = { YoudaoNoteApi };
