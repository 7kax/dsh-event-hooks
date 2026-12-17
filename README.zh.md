# dsh-event-hooks（事件钩子）

面向 DeepSeek Harness（DSH）的事件驱动自动化插件。它监听 Agent 生命周期事件，通过可视化、可分享的**预设**执行通知、Webhook、Shell 命令等行为。

安装后打开 **设置 → 事件钩子** 即可使用。

[源代码](https://github.com/7kax/dsh-event-hooks) · [English](README.md) · [架构设计](docs/ARCHITECTURE.md) · [开发者扩展](docs/DEVELOPER.md) · [使用说明](docs/USER_GUIDE.zh.md) · [典型场景](docs/SCENARIOS.md) · [发布说明](docs/PUBLISHING.md)

## 主要能力

- 监听 DSH 生命周期事件，并转换为统一的内部事件。
- 以 **事件 → 条件 → 行为（ECA）** 模型组织 Hook，并以预设为管理单位。
- 内置 6 个开箱即用的预设：浏览器通知、声音提醒、长任务提醒、手机通知（Webhook）、自动代码检查（Shell）、工作状态联动（Webhook）。
- 支持在界面中启用/禁用、配置公开参数、测试、导出、Fork、删除以及组合预设。
- 行为并发、独立执行，带超时与异常隔离；单个行为失败不影响其他行为和 Agent。
- 预设、参数和启用状态统一保存在一个本地 JSON 配置文件中，界面与配置文件使用同一数据模型。

## 安装

本包是一个 DSH bundle，`cordis.patch.yml` 插入一个名为 `dsh-event-hooks` 的 Host 插件行。

- **npm 包**：`dsh plugin --profile <profile> add dsh-event-hooks`（https://www.npmjs.com/package/dsh-event-hooks）。
- **插件市场**：在 **插件（Plugins）→ 发现（Discover）→ 添加索引源（Add index source）** 中填入 `https://7kax.github.io/dsh-event-hooks/index.json`，然后安装列表中的版本。
- **DSH 桌面端 / 网页端**：打开 **插件（Plugins）** → **添加插件（Add plugin）**（或安装本地目录的操作），选择本目录。
- **Plugin Manager 工具**：使用 `install_bundle`，`target` 填本目录的绝对路径。

安装完成后，打开 **设置 → 事件钩子**。插件对当前 Profile 的所有会话生效，重启后保留。

## 快速开始

1. 打开 **设置 → 事件钩子**。
2. 用开关启用 **浏览器通知** 或 **声音提醒**。
3. 在浏览器首次询问通知权限时允许；也可以在“配置”中点击“授权通知”。
4. 运行一个 DSH 任务。Agent 正常结束或等待用户输入时，对应行为会自动执行。
5. 对任意预设点击 **测试**，可构造模拟事件立即验证行为，不会运行真实的 Agent 任务；模拟的时长、项目、工具、等待类型等字段均可调整。

浏览器通知与提示音在**当前打开的 DSH 页面**中执行。同时打开多个 DSH 页面时，每个浏览器行为只会被第一个轮询的页面领取并执行，不会在多个标签页重复提醒。页面未打开时，浏览器行为会被跳过（有界内存队列不会补发给之后打开的页面）；需要在没有页面时也能提醒，请使用桌面通知或 Webhook。事件只包含必要元数据，不包含对话内容。

## 事件

| 事件 | 触发时机 | 说明 |
|---|---|---|
| `task.started` | 一轮工作开始 | `duration_ms` 为 0 |
| `task.completed` | 一轮工作以 `completed` 正常结束 | `duration_ms` 为本轮耗时 |
| `task.failed` | 一轮工作以 `error` 或 `blocked` 结束 | 只带 `errorCode`，不带原始错误文本 |
| `user.input_required` | 开始询问用户问题或请求确认 | `kind` 为 `question` 或 `approval` |
| `tool.before_execute` | 工具调用分发前 | `tool`、`toolCallId` |
| `tool.after_execute` | 工具调用结束后 | `tool`、`toolCallId`、`isError`、`duration_ms` |
| `agent.status` | Agent 在 `idle` 与 `running` 之间变化 | `status`、`color` |

所有事件均携带 `id`、`type`、`time`、`sessionId`、`cwd`、`project`（工作目录名）。事件默认不包含提示词、模型生成文本或完整会话内容。

被取消、被中断、由 Fork 截断或达到 `max-tokens` 结束的轮次，不会误报为完成或失败。

## 内置行为

| 类型 | 执行位置 | 说明 |
|---|---|---|
| 浏览器通知（Browser notification） | 浏览器页面 | 需要页面打开且已授权通知 |
| 提示音（Sound） | 浏览器页面 | 内置音色，需要页面打开；受浏览器音频手势策略限制 |
| Webhook | Host | HTTP(S) `GET`/`POST`，默认发送事件 JSON，可配置请求体模板和 Authorization |
| Shell | Host | 只执行用户明确批准的命令，工作目录可选会话目录或 Host 目录，可配置超时 |
| 日志（Log） | Host | 使用安全模板向控制台写入一行 |
| 桌面通知（Desktop notification） | DSH 桌面端 | 使用 Electron 原生通知，非桌面宿主会明确报错 |

## 内置预设

| 预设 | 触发事件 | 行为 |
|---|---|---|
| 浏览器通知 | 任务完成、等待用户输入 | 浏览器通知 |
| 声音提醒 | 任务完成、等待用户输入 | 提示音 |
| 长任务提醒 | 任务完成且耗时达到设定秒数 | 浏览器通知 |
| 手机通知 | 任务完成、等待用户输入 | Webhook（必须填写地址） |
| 自动代码检查 | 任务完成（可调整） | Shell 命令（必须确认授权） |
| 工作状态联动 | 开始、完成、失败、等待输入 | Webhook，携带蓝/黄/绿/红状态色 |

状态显示为 **未配置** 的预设无法启用，缺少必要参数（例如 Webhook 地址）或 Shell 命令尚未授权时会给出提示。

## 条件过滤

条件只支持对事件字段做简单比较，可用 `&&`（且）和 `||`（或）连接，不支持括号、函数调用或任意代码执行。

```text
duration_ms > 60000 && project == "my-app"
tool == "bash" || tool == "edit"
kind == "question"
tool in [bash, edit]
project contains "dev"
tool exists
```

支持的运算符：`> >= < <= == != = contains starts-with ends-with in exists not-exists`。

## 预设、Fork 与组合

- **内置预设** 由代码定义，只能调整启用状态和公开参数，不能删除或改写 Hook。
- **Fork** 内置或自定义预设时，会把 Hook、条件、行为和**非敏感**参数复制为一份新的自定义预设，默认禁用；以后源预设的修改不会自动同步。Fork 组合预设时会复制整个组合树（嵌套组合、模式、顺序和叶子预设），所有副本默认禁用且相互独立。
- **组合预设** 引用有序成员，成员可以是内置预设、自定义预设或其他组合预设（禁止循环引用）。每个预设自身的 Hook 并发执行。组合有两种模式：**并发**（所有匹配成员同时启动）和**顺序**（等当前成员结束后再启动下一个）。顺序组合可以选择在某一步失败后停止；默认情况下失败或超时后仍继续下一步。
- **完成语义**由引擎定义：Host 行为在执行结束（成功、失败或超时）时完成；浏览器行为等待页面回执并设置超时；事件或条件不匹配的 Hook 立即完成；组合在并发子项全部完成或顺序子项全部走完后完成。
- 每个启用的预设或组合都是独立的根执行计划，根计划之间并发执行。重复 Hook 只在单个根计划内部去重，因此同一 Hook 可以分别在多个独立启用的根计划中各执行一次。
- 启用组合后，其成员预设的 Hook 自动生效；关闭成员自身的开关不会停止仍被已启用组合引用的成员。
- 删除被引用的预设或组合时，界面会提示，并需要选择“从组合中移除并删除”；删除组合不会删除其成员。
- **导出** 生成 JSON 文件，自动省略敏感参数（例如 Webhook 地址、Authorization 值）；组合预设的导出会递归内嵌嵌套成员、执行模式和 `stopOnError`，导入后不依赖原用户配置。
- **导入** 会校验整个文件、分配全新标识、默认禁用所有导入预设，并清除已有的 Shell 授权；Shell 命令必须在导入后重新确认。

## 配置存储

预设、参数与启用状态的唯一持久化文件为：

```text
$DSH_HOME/event-hooks/config.json
```

`$DSH_HOME` 默认是 `~/.dsh`。界面与配置文件共用同一数据模型。写入采用“临时文件 + 重命名”的原子方式，写入失败不会破坏已有有效配置。文件损坏时会被移到 `config.json.corrupt-<时间戳>`，插件以默认配置继续运行。外部对配置文件的修改会被检测（带节流），并在下一次界面刷新或事件分发时加载，无需重启 DSH。

Webhook 地址、Authorization 等敏感值保存在本地文件中，但不会写入导出文件、Fork 副本或普通日志；这些值未加密。Shell 命令会作为行为定义被导出，请不要把凭据直接写进命令（改用文件或环境变量）。

## 架构速览

```text
DSH 生命周期事件 ─► Event Adapter ─► Event Engine（观察者模式）
                                          │  根计划、顺序组合、完成语义
                                          ▼
                   Condition ─► Action Registry ─► Action Executor（并发、超时、隔离）
                                          │                  │
                                          ▼                  ▼
                                   浏览器行为队列       Host 行为
                                          │
                                   管理界面（设置页）
```

管理界面通过 `/api/event-hooks/` 下的 4 个同源鉴权路由与 Host 通信：状态查询、操作、浏览器行为队列、队列执行结果。详细模块与设计取舍见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 测试

```sh
bash scripts/check.sh   # 可在任意工作目录运行同一套测试
npm test
# 或使用 Node.js >= 22：
node --test test/*.test.mjs
```

测试覆盖条件语言、内置预设、参数校验、Fork/组合/导入导出、并发与顺序组合、单根计划内去重、浏览器回执、超时、异常隔离、Shell 授权、DSH 事件适配、HTTP 路由以及客户端模块注册。

## 已知限制

- 浏览器通知与提示音需要 DSH 页面处于打开状态；没有页面打开时，浏览器行为不会被后续打开的页面补发。桌面通知仅在 DSH 桌面端可用。在设置页中，使用浏览器通知的预设或组合在浏览器授予通知权限前会显示为“未配置”；从开关启用时会先请求权限。
- 浏览器通知权限与音频播放遵循浏览器策略，某些场景需要先发生一次用户交互。
- 条件不支持括号、算术或嵌套分组。
- 组合支持并发、顺序模式以及嵌套成员，但仍不提供条件分支、重试、循环或步骤间的数据传递。
- 第一版不提供执行历史面板。真实浏览器行为失败时，打开的设置页会显示页面级提示，同时 Host 记录日志；测试结果在测试对话框中展示。
- Shell 命令通过系统 Shell 以 Host 用户权限执行，不提供脚本沙箱。
- Webhook 与 Shell 会把数据发送/执行到用户配置的目标，插件不审查这些目标。
- 敏感值以明文保存在本地 JSON 文件中，未做静态加密。

## 目录结构

| 路径 | 作用 |
|---|---|
| `index.js` | Host 插件入口与 `eventHooks` 服务 |
| `src/` | 事件适配、引擎、预设、行为、条件、HTTP 路由 |
| `client.js` | 浏览器模块：设置页、表单、筛选与浏览器行为执行器 |
| `locale/` | 插件管理页显示元数据（英文、中文） |
| `docs/` | 用户、开发者、架构、场景与发布文档 |
| `examples/` | 示例配置与开发者扩展示例 |
| `test/` | Node 测试套件 |
| `market/` | 可直接部署的 DSH 插件市场索引 |

## 许可证

MIT，见 [LICENSE](LICENSE)。
