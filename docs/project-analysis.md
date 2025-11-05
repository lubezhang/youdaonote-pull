# youdaonote-pull 项目分析报告

## 项目概述
- `youdaonote-pull` 是一个将有道云笔记完整导出到本地的脚本工具，解决官方无法批量导出的问题。
- 项目聚焦于保持原有层级结构，并将 `.note`/`.clip`/在线编辑器产生的文档转换为 Markdown，以便于在 Obsidian 等本地知识库中继续使用。
- 运行过程中仅依赖用户的浏览器 Cookies，在本地通过 Web API 拉取数据，避免账号密码明文存储。

## 主要目录与文件
- `pull.py`：入口脚本，负责配置读取、递归遍历云端目录、下载文件、触发内容转换与资源迁移。
- `core/api.py`：对有道云笔记 Web API 的封装，提供登录、目录遍历、文件下载等基础能力。
- `core/covert.py`：文档转换逻辑，支持 `.note` 的 XML/HTML 体裁和 `.json` 富文本格式到 Markdown 的映射。
- `core/image.py`：图片与附件迁移，既支持下载到本地，也可将图片上传到 SM.MS 图床，并在 Markdown 中替换链接。
- `core/log.py`：日志初始化，输出到 `logs/pull-*.log` 与标准输出。
- `patches/urllib3/packages/six.py`：为 Python 3.12+ 提供的兼容补丁，通过 `_ensure_urllib3_six` 在运行时覆盖 `urllib3` 内置的 `six`。
- `config.json` / `cookies.json`：运行所需的用户配置和登录态；`config` 的键顺序被严格校验。
- `test/`：基于 `unittest` 的模块化单元测试，覆盖配置校验、API Mock、内容转换等核心逻辑。

## 核心执行流程
1. `YoudaoNotePull.get_ydnote_dir_id()` 读取 `config.json`，校验键、准备本地输出目录，并通过 `YoudaoNoteApi.login_by_cookies()` 设置会话 Cookies。
2. 依据配置确定待导出的云端目录 ID，默认导出根目录。
3. `pull_dir_by_id_recursively()` 递归调用目录接口，保留云端层级并为缺失的本地目录执行 `os.mkdir`。
4. 对每个文件调用 `_add_or_update_file()`：判断文件类型、决定是否新增/更新，并保持云端的创建/修改时间戳。
5. `_pull_file()` 下载原始内容，根据类型触发 Markdown 转换，再由 `ImagePull.migration_ydnote_url()` 下载或上传图片及附件、更新链接。
6. 全流程通过 `core/log.init_logging()` 建立的日志记录运行详情、网络异常与潜在失败提示。

## 核心模块细节
- **YoudaoNoteApi (`core/api.py`)**
  - 基于 `requests.Session` 复用会话；`login_by_cookies` 从本地 JSON 读取并写入 Cookie Jar，同时抽取 `YNOTE_CSTK` 供后续请求鉴权。
  - 提供 `get_root_dir_info_id`、`get_dir_info_by_id`、`get_file_by_id` 三个核心接口封装。
  - 异常时返回字符串错误信息，便于上层逻辑提示用户。
- **YoudaoNoteConvert (`core/covert.py`)**
  - XML 转换通过 `XmlElementConvert` 针对段落、标题、列表、表格等元素进行逐项适配，保留 Markdown 语义；缺失的元素以原始文本回退。
  - JSON 富文本转换实现了粗体、斜体、引用、代码块、列表、表格等常见块的映射；必要时回退到普通文本拼接。
  - HTML 转换依赖 `markdownify` 库；全部转换结果最终写入 `.md` 并删除原有源文件。
- **ImagePull (`core/image.py`)**
  - 使用正则查找 Markdown 中的有道图片/附件链接，通过 API 直接下载到 `images/`、`attachments/` 子目录。
  - 支持可选的 SM.MS 上传，失败时回退到本地保存；可配置将链接转换为相对路径满足本地知识库需求。
  - 处理特殊字符与实际下载 URL 的编码，兼容带查询参数的资源。
- **YoudaoNotePull (`pull.py`)**
  - 对配置与目录的健壮性校验较严格：键名顺序固定、本地目录自动创建、文件名清洗避免非法字符。
  - `_judge_type` 会在首次访问时判断文件格式，最小化重复请求；并对旧版 `.note`（HTML）提供兼容提示。
  - `_get_file_action` 通过修改时间避免重复下载，提高增量同步性能。

## 配置与运行要求
- 依赖 `config.json` 与 `cookies.json`，两者需位于脚本同级目录。
  - `config.json` 的键顺序必须为 `local_dir`、`ydnote_dir`、`smms_secret_token`、`is_relative_path`，否则启动即失败。
  - `cookies.json` 需包含 `YNOTE_CSTK`、`YNOTE_LOGIN`、`YNOTE_SESS` 三个字段。
- 默认输出目录为执行路径下的 `youdaonote/`，可通过 `local_dir` 指定绝对路径；`is_relative_path` 控制 Markdown 中资源引用方式。
- 运行入口为 `python pull.py`；Windows 下依赖 `win32-setctime` 设置文件创建时间，非 Windows 使用 `os.utime`。
- 网络异常时会捕获 `ProxyError`、`ConnectionError` 并提示代理/重试；Cookies 过期会触发通用异常处理。

## 日志与调试
- 启动时会在 `logs/` 下生成 `pull-YYYYMMDD-HHMMSS.log`，记录 INFO 级别事件和栈信息，便于追踪失败原因。
- 日志同时打印到标准输出，方便命令行实时观察。

## 测试情况
- `test/test.py` 使用 `unittest` 与 `unittest.mock`，覆盖：
  - Cookies 读取与错误格式处理。
  - 目录遍历、文件下载接口的 Mock 行为。
  - XML/JSON 转 Markdown 结果对比示例文件。
  - 配置文件校验、本地目录创建逻辑。
- 测试依赖手动创建的示例文件 (`test/test.note` 等)，未覆盖真实网络交互。

## 第三方依赖
- `requests==2.22.0`：HTTP 客户端，版本较旧但与当前 API 交互兼容。
- `markdownify==0.5.1`：HTML 转 Markdown。
- `Brotli==1.0.9`：Requests 处理压缩响应所需。
- `win32-setctime==1.1.0`：Windows 平台设置文件创建时间。
- 项目内置 `patches/urllib3` 以解决 Python 3.12+ 下 `urllib3` 的 `six` 兼容问题。

## 兼容性与扩展性
- `core/common.get_script_directory()` 对 `sys.frozen` 做了处理，可在 PyInstaller 打包后的可执行文件中正确定位资源。
- `_ensure_urllib3_six()` 在脚本最初运行时执行，若检测到环境自带的 `six` 不支持新接口则替换为补丁版本。
- 目录创建使用 `os.mkdir`，假定父目录存在；如果 `local_dir` 指向多级不存在路径，需要用户预先保证父级存在。

## 潜在风险与改进建议
- `requests==2.22.0` 发布较早，可评估升级至 2.31+ 以获得安全修复，同时确认与补丁兼容。
- `config.json` 的键顺序校验较为严格，易因编辑器调整排序导致报错，可考虑采用 `dict.get()` 或 `jsonschema` 放宽限制。
- `_pull_file` 下载未启用断点续传，大体积附件失败需用户手动重试，未来可考虑流式写入与重试策略。
- `ImagePull` 对图片/附件路径仅使用 `os.mkdir`，并未递归创建多级目录；如需要更复杂的目录结构建议改为 `os.makedirs(..., exist_ok=True)`。
- 暂未提供命令行参数或 GUI，所有配置需手动编辑 JSON；可以增加命令行选项或图形界面提升易用性。