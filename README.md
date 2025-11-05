# youdaonote-pull (Node.js)

> Node.js 重写版：功能与 Python 版本保持一致，可将有道云笔记批量导出为本地 Markdown，并处理图片/附件。

## 快速开始

1. 安装依赖（需要 Node.js ≥ 16）：
   ```bash
   npm install
   ```
2. 将 `cookies.json` 和 `config.json` 配置好（格式与原项目保持一致，已在目录中提供示例）。
3. 执行导出：
   ```bash
   node src/pull.js
   ```

脚本会：
- 递归下载指定目录（或整库）的所有笔记
- 将 `.note` / `.clip` / `Json` 等笔记内容转换为 Markdown
- 同步/下载有道云图片、附件，或上传到 SM.MS 图床
- 按原笔记的创建/更新时间同步本地文件时间戳
- 将日志写入 `logs/pull-*.log`

## 与 Python 版本的差异

- 运行环境改为 Node.js，但配置文件、Cookies 采集方式、功能开关保持不变
- 使用 `axios` 和等效逻辑模拟原 Session 行为，实现无感切换
- Markdown 转换和图片迁移逻辑根据 Python 版逐行重写，确保输出一致

如需重试，只需再次执行 `node src/pull.js`，脚本会跳过未更新的笔记。
