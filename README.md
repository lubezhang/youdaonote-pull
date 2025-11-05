# youdaonote-pull (Node.js)

你可以使用本工具批量导出有道云笔记为本地 Markdown，并自动迁移图片与附件链接。该项目为原有 Python 版本的 Node.js 重写版，配置与功能保持一致，适合在前端/Node 环境中直接运行。

功能特性：
- 递归拉取指定顶层目录（或整库）的所有笔记
- 自动识别并转换 `.note` / `.clip` / `.md` / XML / JSON 等笔记为 Markdown
- 图片与附件处理：
  - 支持下载到本地 `attachments` 目录
  - 或上传到 SM.MS 图床（需要配置 `smms_secret_token`）
- 保留笔记原始创建/修改时间戳到本地文件
- 全量日志记录到 `logs/pull-YYYYMMDD-HHMMSS.log`

使用要求：
- Node.js ≥ 16（建议使用最新 LTS）
- 包管理工具使用 pnpm

快速开始：
1) 安装依赖
   - 通过 pnpm 安装：
     - pnpm install
2) 配置凭据与参数
   - 填写项目根目录下的 `cookies.json` 与 `config.json`
3) 执行导出
   - 使用脚本：
     - pnpm start

配置说明：
- config.json 字段释义：
    - local_dir：本地保存的绝对路径；留空时默认在脚本目录下创建 `youdaonote`
    - ydnote_dir：需要拉取的有道云顶层目录名；留空表示拉取整库
    - smms_secret_token：SM.MS 图床的 Authorization 令牌；留空则图片下载到本地
    - is_relative_path：是否将 Markdown 中的图片/附件链接写为相对路径（true/false）

示例（使用 4 空格缩进）：

    {
        "local_dir": "/absolute/path/to/youdaonote",
        "ydnote_dir": "",
        "smms_secret_token": "",
        "is_relative_path": true
    }

- cookies.json 说明：
    - 需要提供以下三项 Cookie，其中 `YNOTE_CSTK` 不能为空；建议三项均填写以提高成功率：

    {
        "cookies": [
            [
                "YNOTE_CSTK",
                "<你的CSTK>",
                ".note.youdao.com",
                "/"
            ],
            [
                "YNOTE_LOGIN",
                "<你的LOGIN>",
                ".note.youdao.com",
                "/"
            ],
            [
                "YNOTE_SESS",
                "<你的SESS>",
                ".note.youdao.com",
                "/"
            ]
        ]
    }

    - 获取方法：登录 https://note.youdao.com/，打开浏览器开发者工具（Application/存储），从 Cookies 中复制相应键值填入。

输出与目录结构：
- Markdown 文件：与原笔记同名（扩展名变为 `.md`）
- 附件与图片：统一下载至同目录下的 `attachments/`（或上传至 SM.MS 并替换为外链）
- 链接路径：当 `is_relative_path` 为 true 时，Markdown 中的资源链接将使用相对路径
- 时间戳：文件的创建/修改时间将尽力设置为云笔记原始时间（Windows 下将尝试设置 ctime）
- 日志：每次运行生成一份日志，位于 `logs/pull-YYYYMMDD-HHMMSS.log`（已在 .gitignore 中忽略）

运行过程概览：
- 登录：通过 `cookies.json` 中的 Cookie 进行登录，若 `YNOTE_CSTK` 为空会直接报错
- 拉取：按 `ydnote_dir` 定位顶层目录（留空则根目录），递归遍历所有子项
- 类型判断与转换：
  - XML：转换为 Markdown
  - JSON：转换为 Markdown
  - 旧版 HTML：尝试转换为 Markdown（失败则跳过并记录日志）
  - 已是 Markdown：直接处理资源链接
- 资源迁移：
  - 若配置了 `smms_secret_token`：优先上传至 SM.MS；如触发限额（flood）或失败则回退为下载到本地
  - 未配置令牌：直接下载到本地 `attachments` 目录，并在 Markdown 中替换链接

常见问题：
- YNOTE_CSTK 为空：脚本会报错并终止；请重新登录有道云并更新 cookies.json
- SM.MS 限额：免费版每分钟限额 20 张、每小时限额 100 张，大小限制 5MB；触发限额会自动回退为本地下载
- 旧版笔记（约 2017 年以前）：可能为 HTML 格式；转换失败会跳过并记录到日志
- Windows 创建时间：会尝试设置文件 ctime（若安装了相关依赖），失败则忽略但不影响导出

开发说明：
- 依赖：axios、@xmldom/xmldom、turndown、form-data
- 脚本：
  - pnpm start（实际运行 node src/pull.js）
- 模块结构：
  - src/api.js：封装有道云接口访问（基于 Cookies）
  - src/convert.js：XML/JSON/HTML → Markdown 转换
  - src/image.js：图片与附件迁移（下载/上传）
  - src/pull.js：主流程控制、递归拉取与文件落盘
  - src/logger.js：日志输出与文件落地
  - src/common.js：通用工具函数

注意事项与合规：
- 本工具仅用于你个人数据的合规备份与迁移；请遵守有道云服务条款与相关法律法规。
- 若你计划将本工具集成到后端服务，建议使用 OpenAPI 规范定义接口并生成接口文档，便于协作与维护。

与 Python 版本的差异：
- 运行环境改为 Node.js（CommonJS 模块），配置文件与 Cookies 用法保持一致
- 使用 axios 构建请求，Turndown 处理 HTML → Markdown 转换
- 转换与迁移逻辑按 Python 版本等效实现，输出格式尽可能一致

提示：多次运行不会重复导出未更新的笔记；如需重新拉取，直接执行 `pnpm start` 即可。
