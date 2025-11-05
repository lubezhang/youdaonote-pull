const fs = require("fs");
const path = require("path");
const { DOMParser } = require("@xmldom/xmldom");
const TurndownService = require("turndown");

const MARKDOWN_SUFFIX = ".md";

const turndownService = new TurndownService({
  headingStyle: "atx",
});

class XmlElementConvert {
  static convert_para_func({ text }) {
    return text;
  }

  static convert_heading_func({ element, text }) {
    const levelAttr = element.getAttribute("level") || "0";
    const level =
      levelAttr === "a" || levelAttr === "b" ? 1 : parseInt(levelAttr, 10);
    return text ? `${"#".repeat(Math.max(level, 1))} ${text}` : text;
  }

  static convert_image_func({ element, text }) {
    const imageUrl = XmlElementConvert.getTextByKey(
      XmlElementConvert._elementChildren(element),
      "source"
    );
    return `![${text}](${imageUrl})`;
  }

  static convert_attach_func({ element }) {
    const children = XmlElementConvert._elementChildren(element);
    const filename = XmlElementConvert.getTextByKey(children, "filename");
    const resourceUrl = XmlElementConvert.getTextByKey(children, "resource");
    return `[${filename}](${resourceUrl})`;
  }

  static convert_code_func({ element, text }) {
    const language = XmlElementConvert.getTextByKey(
      XmlElementConvert._elementChildren(element),
      "language"
    );
    return `\`\`\`${language}\r\n${text}\`\`\``;
  }

  static convert_todo_func({ text }) {
    return `- [ ] ${text}`;
  }

  static convert_quote_func({ text }) {
    return `> ${text}`;
  }

  static convert_horizontal_line_func() {
    return "---";
  }

  static convert_list_item_func({ element, text, listItem }) {
    const listId = element.getAttribute("list-id");
    const type = listItem[listId];
    if (type === "unordered") {
      return `- ${text}`;
    }
    if (type === "ordered") {
      return `1. ${text}`;
    }
    return text;
  }

  static convert_table_func({ element }) {
    const nl = "\r\n";
    const content = XmlElementConvert.getTextByKey(
      XmlElementConvert._elementChildren(element),
      "content"
    );
    if (!content) {
      return "";
    }
    let tableData;
    try {
      tableData = JSON.parse(content);
    } catch (err) {
      return "";
    }

    const widthsLen = Array.isArray(tableData.widths)
      ? tableData.widths.length
      : 0;
    const tableRows = [];
    let workingRow = [];
    for (const cell of tableData.cells || []) {
      const value = cell && cell.value ? cell.value : "";
      const mdValue = XmlElementConvert._encodeStringToMd(value);
      workingRow.push(mdValue);
      if (workingRow.length === widthsLen) {
        tableRows.push(workingRow);
        workingRow = [];
      }
    }
    if (tableRows.length === 1) {
      tableRows.unshift(new Array(widthsLen).fill(" "));
      tableRows.splice(1, 0, new Array(widthsLen).fill("-"));
    } else if (tableRows.length > 1) {
      tableRows.splice(1, 0, new Array(widthsLen).fill("-"));
    }

    let tableString = "";
    for (const row of tableRows) {
      tableString += "|";
      for (const cell of row) {
        tableString += ` ${cell} |`;
      }
      tableString += nl;
    }
    return tableString;
  }

  static getTextByKey(children, key = "text") {
    for (const child of children) {
      if (
        child.nodeType === 1 &&
        child.tagName &&
        child.tagName.includes(key)
      ) {
        return child.textContent ? child.textContent : "";
      }
    }
    return "";
  }

  static _elementChildren(element) {
    return Array.from(element.childNodes || []).filter(
      (node) => node.nodeType === 1
    );
  }

  static _encodeStringToMd(originalText) {
    if (!originalText || originalText.length <= 0 || originalText === " ") {
      return originalText;
    }
    let encoded = originalText;
    encoded = encoded.replace(/\\/g, "\\\\");
    encoded = encoded.replace(/\*/g, "\\*");
    encoded = encoded.replace(/_/g, "\\_");
    encoded = encoded.replace(/#/g, "\\#");
    encoded = encoded.replace(/&/g, "&amp;");
    encoded = encoded.replace(/</g, "&lt;");
    encoded = encoded.replace(/>/g, "&gt;");
    encoded = encoded.replace(/“/g, "&quot;");
    encoded = encoded.replace(/‘/g, "&apos;");
    encoded = encoded.replace(/\t/g, "&emsp;");
    encoded = encoded.replace(/\r\n/g, "<br>");
    encoded = encoded.replace(/\n\r/g, "<br>");
    encoded = encoded.replace(/\r/g, "<br>");
    encoded = encoded.replace(/\n/g, "<br>");
    return encoded;
  }
}

class JsonConvert {
  _getCommonText(content) {
    let allText = "";
    const fiveContents = content?.["5"];
    if (!Array.isArray(fiveContents)) {
      return allText;
    }
    for (const item of fiveContents) {
      const sevenContents = item?.["7"];
      if (!Array.isArray(sevenContents)) {
        continue;
      }
      for (const sevenContent of sevenContents) {
        let text = sevenContent?.["8"] || "";
        const textAttrs = sevenContent?.["9"];
        if (text && Array.isArray(textAttrs)) {
          text = this._convertTextAttribute(text, textAttrs);
        }
        allText += text || "";
      }
    }
    return allText;
  }

  _convertTextAttribute(text, attrs) {
    if (!Array.isArray(attrs) || !text) {
      return text;
    }
    let converted = text;
    for (const attr of attrs) {
      if (attr?.["2"] === "b") {
        converted = `**${converted}**`;
      } else if (attr?.["2"] === "i") {
        converted = `*${converted}*`;
      }
    }
    return converted;
  }

  convert_text_func(content) {
    let allText = "";
    const rootContents = content?.["5"];
    if (!Array.isArray(rootContents)) {
      return allText;
    }
    for (const rootContent of rootContents) {
      const nestedContents = rootContent?.["5"];
      const textType = rootContent?.["6"];
      const sevenContents = rootContent?.["7"];
      let text = "";

      if (Array.isArray(sevenContents) && !nestedContents) {
        for (const sevenContent of sevenContents) {
          let raw = sevenContent?.["8"] || "";
          const textAttrs = sevenContent?.["9"];
          if (raw && Array.isArray(textAttrs)) {
            raw = this._convertTextAttribute(raw, textAttrs);
          }
          text += raw;
        }
      } else if (textType === "li" && Array.isArray(nestedContents)) {
        const sourceText = this._getCommonText(rootContent);
        const attachInfo = rootContent?.["4"];
        if (attachInfo?.["hf"]) {
          text = `[${sourceText}](${attachInfo["hf"]})`;
        }
      }

      if (text) {
        allText += text;
      }
    }
    return allText;
  }

  convert_h_func(content) {
    const typeName = content?.["4"]?.["l"];
    const text = this._getCommonText(content);
    if (text && typeName) {
      const level = parseInt(typeName.replace("h", ""), 10);
      if (Number.isFinite(level)) {
        return `${"#".repeat(level)} ${text}`;
      }
    }
    return text;
  }

  convert_im_func(content) {
    const imageUrl = content?.["4"]?.["u"];
    return `![](${imageUrl})`;
  }

  convert_a_func(content) {
    const fn = content?.["4"]?.["fn"];
    const fl = content?.["4"]?.["re"];
    return `[${fn}](${fl})`;
  }

  convert_cd_func(content) {
    const language = content?.["4"]?.["la"] || "";
    const codes = content?.["5"];
    let block = "";
    if (Array.isArray(codes)) {
      for (const code of codes) {
        block += this._getCommonText(code) + "\n";
      }
    }
    return `\`\`\`${language}\r\n${block}\`\`\``;
  }

  convert_la_func(content) {
    const lines = content?.["5"];
    let block = "";
    if (Array.isArray(lines)) {
      for (const line of lines) {
        block += this._getCommonText(line) + "\n";
      }
    }
    return `\`\`\r\n${block}\`\`\``;
  }

  convert_q_func(content) {
    const qList = content?.["5"];
    if (!Array.isArray(qList)) {
      return "";
    }
    let text = "";
    for (const qItem of qList) {
      const qText = this._getCommonText(qItem).replace(/\n/g, "");
      text += `> ${qText}\n`;
    }
    return text;
  }

  convert_l_func(content) {
    const text = this._getCommonText(content);
    const type = content?.["4"]?.["lt"];
    if (type === "unordered") {
      const level = content?.["4"]?.["ll"] || 1;
      return `${"\t".repeat(level - 1)}- ${text}`;
    }
    if (type === "ordered") {
      return `1. ${text}`;
    }
    return text;
  }

  convert_t_func(content) {
    const nl = "\r\n";
    const trList = content?.["5"];
    if (!Array.isArray(trList)) {
      return "";
    }
    let tableLines = "";
    trList.forEach((tc, index) => {
      const tableContentList = tc?.["5"];
      if (!Array.isArray(tableContentList)) {
        return;
      }
      const len = tableContentList.length;
      if (index === 1) {
        tableLines += `${"| -- ".repeat(len)}|\n`;
      }
      let tableLine = "| ";
      tableContentList.forEach((tableContent) => {
        const tableTextList =
          tableContent?.["5"]?.[0]?.["5"]?.[0]?.["7"] || null;
        const tableText = tableTextList ? tableTextList[0]?.["8"] || " " : " ";
        tableLine += `${tableText} | `;
      });
      tableLines += tableLine + nl;
    });
    return tableLines;
  }
}

class YoudaoNoteConvert {
  static async covertHtmlToMarkdown(filePath) {
    const content = await fs.promises.readFile(filePath, "utf-8");
    const newContent = turndownService.turndown(content);
    const base = path.parse(filePath).name;
    const dir = path.dirname(filePath);
    const newFilePath = path.join(dir, `${base}${MARKDOWN_SUFFIX}`);
    await fs.promises.rename(filePath, newFilePath);
    await fs.promises.writeFile(newFilePath, newContent, "utf-8");
  }

  static async _covertXmlToMarkdownContent(filePath) {
    const xmlString = await fs.promises.readFile(filePath, "utf-8");
    const doc = new DOMParser().parseFromString(xmlString, "text/xml");
    const noteElement = doc.documentElement;
    if (!noteElement) {
      return "";
    }

    const [headElement, bodyElement] = Array.from(noteElement.childNodes).filter(
      (node) => node.nodeType === 1
    );

    const listItem = {};
    if (headElement) {
      const headChildren = Array.from(headElement.childNodes).filter(
        (node) => node.nodeType === 1
      );
      for (const child of headChildren) {
        if (child.tagName && child.tagName.includes("list")) {
          const id = child.getAttribute("id");
          const type = child.getAttribute("type");
          if (id && type) {
            listItem[id] = type;
          }
        }
      }
    }

    const bodyChildren = bodyElement
      ? Array.from(bodyElement.childNodes).filter((node) => node.nodeType === 1)
      : [];

    const newContent = [];
    for (const element of bodyChildren) {
      const children = XmlElementConvert._elementChildren(element);
      const text = XmlElementConvert.getTextByKey(children);
      const rawName = element.tagName || "";
      const normalisedName = rawName
        .replace(/\{.*\}/g, "")
        .replace(/[-:]/g, "_");
      const convertFunc =
        XmlElementConvert[`convert_${normalisedName}_func`];
      if (typeof convertFunc !== "function") {
        newContent.push(text);
        continue;
      }
      const line = convertFunc({
        element,
        text,
        listItem,
      });
      newContent.push(line);
    }

    return newContent.join("\r\n\r\n");
  }

  static async covertXmlToMarkdown(filePath) {
    const stats = await fs.promises.stat(filePath);
    const base = path.parse(filePath).name;
    const dir = path.dirname(filePath);
    const newFilePath = path.join(dir, `${base}${MARKDOWN_SUFFIX}`);
    if (stats.size === 0) {
      await fs.promises.rename(filePath, newFilePath);
      return false;
    }
    const newContent = await YoudaoNoteConvert._covertXmlToMarkdownContent(
      filePath
    );
    await fs.promises.rename(filePath, newFilePath);
    await fs.promises.writeFile(newFilePath, newContent, "utf-8");
    return true;
  }

  static async _covertJsonToMarkdownContent(filePath) {
    const jsonStr = await fs.promises.readFile(filePath, "utf-8");
    let jsonData;
    try {
      jsonData = JSON.parse(jsonStr);
    } catch (err) {
      return "";
    }
    const jsonContents = jsonData?.["5"];
    if (!Array.isArray(jsonContents)) {
      return "";
    }
    const converter = new JsonConvert();
    const newContent = [];
    for (const content of jsonContents) {
      const type = content?.["6"];
      let line = "";
      if (type && typeof converter[`convert_${type}_func`] === "function") {
        line = converter[`convert_${type}_func`](content);
      } else {
        line = converter.convert_text_func(content);
      }
      if (line) {
        newContent.push(line);
      }
    }
    return newContent.join("\r\n\r\n");
  }

  static async covertJsonToMarkdown(filePath) {
    const stats = await fs.promises.stat(filePath);
    const base = path.parse(filePath).name;
    const dir = path.dirname(filePath);
    const newFilePath = path.join(dir, `${base}${MARKDOWN_SUFFIX}`);
    if (stats.size === 0) {
      await fs.promises.rename(filePath, newFilePath);
      return false;
    }
    const newContent = await YoudaoNoteConvert._covertJsonToMarkdownContent(
      filePath
    );
    await fs.promises.writeFile(newFilePath, newContent, "utf-8");
    await fs.promises.unlink(filePath);
    return newFilePath;
  }
}

module.exports = {
  MARKDOWN_SUFFIX,
  YoudaoNoteConvert,
};
