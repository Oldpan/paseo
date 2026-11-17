# Pavra 手机控制方案

状态：P0–P2 已实现并在 Spark :6778 与 Android 16 ARM64 实测通过（2026-11-16 至 2026-11-17，`v0.20.0`–`v0.21.0`，见 [验收记录](pavra-acceptance.md#2026-11-16-至-2026-11-17)）：覆盖原生双特权引擎（`packages/app/modules/pavra-phone`，方式 B Shizuku 一键授权与方式 A 内置无线调试 6 位配对码自连）、后台 `VirtualDisplay`、悬浮胶囊与实时小窗（`PhoneFloatingMiniWindow`）、14 个 `pavra-phone_*` 工具、`SafetyGate` 与本地 PII 脱敏，以及按设备可配的 `lan_only`／`lan_and_relay` 网络范围。底层控制设计参考 [wangzan101/mika](https://github.com/wangzan101/mika)（Apache-2.0，与 Paseo 相同）；特权通道、悬浮胶囊与原生安全闸门的规则参考 [ccch1mneyyy/dsh-Go](https://github.com/ccch1mneyyy/dsh-Go)（AGPL-3.0，只取交互与策略规则，不移植代码）。

## 目标

Chat 助手（Spark 或 Mac 上的 Codex、Claude、Grok）能看到 Android 手机的画面并操作手机 App。电脑和手机上的 Chat 都能发起。被控手机是 Android 14 及以上；iPhone 不能被控（系统不允许读、操作别的 App），只能当 Chat 客户端。

例子：“看看微信群今天聊了什么”“在小红书上看这个博主最近发了什么”“给文件传输助手发一句话”。

## 结构

```
Chat 助手（Spark）
  └─ pavra-phone_* 工具（Pavra 插件，协调器上）
       └─ 指令队列（协调器账本）
            └─ 手机上的 Pavra App：轮询取指令、回传结果
                 └─ 原生模块 pavra-phone：双特权引擎（Shizuku / 无线调试 ADB）+ 后台 VirtualDisplay + 无障碍
```

### 谁做决策

Chat 模型自己一步一步看、一步一步点，不在手机上另跑一个模型。这样助手能看到手机画面，回复里能讲清楚它看到了什么。往返次数靠复合工具压下来（见 P2）。

另一种做法是把 mika 整个装上，助手把“一件事”交给 mika，由 mika 自己的模型去办。它更快能用，但 Chat 模型看不到画面，不符合目标，不选。

## 手机端

在 `packages/app/modules/pavra-phone` 实现 Expo 原生模块（Kotlin），参考 mika 架构实现：

| mika 位置        | 内容                                                                                                       | 规模（行） |
| ---------------- | ---------------------------------------------------------------------------------------------------------- | ---------- |
| `core/adb`       | 自实现的 ADB 协议、无线调试配对、配对钥匙                                                                  | ~1,500     |
| `app/cap/phone`  | 内置助手（经无线调试以 shell 身份起 `app_process`，AIDL 交接）、虚拟屏、无障碍读控件树和做手势、被杀后恢复 | ~8,700     |
| `core/uistate`   | 控件树、元素编号与过期检测、等界面稳定、动作效果判定                                                       | ~4,600     |
| `core/cap/phone` | 手机工具逻辑、手势和打字节奏                                                                               | ~2,700     |
| `app/takeover`   | 接管：App 挪到主屏给用户处理，再挪回                                                                       | ~400       |

合计约 1.8 万行。mika 的主循环、上下文、记忆这些不移植，Chat 模型那边已经有了。

- **特权通道与保活**：内置助手优先走 Shizuku / Sui 或 root 通道（有安装时直接一键授权），其次走无线调试自连 ADB（配对码可由无障碍服务从设置页读出）。换 Wi-Fi 或重启后无线调试会被系统关掉，已获特权的通道自动重连并恢复本应用的无障碍服务项（先校验原字符串格式再按集合增删写回，不截断其他服务）。把“用户开启后台保持”与“通道实际就绪（`effectiveReady`）”分开判断，开机广播只更新状态，不直接建虚拟屏或点按界面。
- **虚拟屏**：Android 14 起虚拟屏有自己的焦点，助手操作时你照常用手机，包括在 Paseo 里看 Chat。
- **前台服务与悬浮胶囊**：手机控制开着时有一条常驻通知，上面能直接关掉，也让进程不被杀、JS 里的 daemon 连接继续工作。执行操作期间主屏显示悬浮胶囊（可贴边收起为小球），展示当前步，支持暂停、停止；长按 1 秒急停并取消当前 Chat 回合。熄屏时立即停止正在执行的手机操作。
- **文字识别**（已定：先不做）：mika 在控件树读不全时用 ML Kit 补读。我们先只靠控件树和截图，控件树读不全的界面（自绘界面、游戏）由模型看截图判断。ML Kit 是 Google 闭源库，以后要加，F-Droid 构建（`PASEO_FDROID_BUILD=1`，见 [android.md](android.md)）要去掉它。mika 判断控件树够不够用的规则（`core/uistate/TreeQuality.kt`）照样移植，读不全时提示模型看截图。

移植的文件保留 mika 的版权头，并在 NOTICE 里加一条。

## 连接

插件不能向客户端推送，所以由手机来取：

- 手机轮询协调器上的插件 RPC：`chat.phone.poll_command` 拉取待执行指令，`chat.phone.report_result` 回传执行结果与观测帧（通过 `chat.phone.register`／`chat.phone.heartbeat` 维护设备在线状态）。
- 网络范围按设备可配（`networkScope`）：支持 `lan_only`（默认，仅局域网或 Tailscale 直连时接受控制）与 `lan_and_relay`（允许经 5G 公网 E2EE Relay 控制，高延迟下自动压缩观测图质量）。设备设为 `lan_only` 且处于 Relay 连接时，手机工具拒绝下发并向助手说明原因。
- 每条指令有编号，手机按编号去重。发出后结果不明的动作（比如点了“发送”但回传丢了）标成“结果不明”，不自动重发，这是 mika 送达账本的规则。
- 每台手机注册成一个设备（设备 id 加名字），助手按名字选手机。

## Spark 端（Pavra 插件）

工具名遵守 `^[a-z][a-z0-9_]{0,40}$`，对外显示为 `pavra-phone_*`：

| 工具                                                                   | 作用                                                             |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `phone_devices`                                                        | 列出可用的手机和状态                                             |
| `phone_observe`                                                        | 读当前屏：精简控件树、元素编号、前台 App，可附截图               |
| `phone_tap`、`phone_type`、`phone_scroll`、`phone_swipe`、`phone_back` | 基本操作，按元素编号或坐标                                       |
| `phone_launch_app`、`phone_list_apps`                                  | 打开 App、列出 App                                               |
| `phone_intent`、`phone_clipboard`                                      | 系统能力：闹钟、日程、分享、深链跳转与读写剪贴板，优先于界面点按 |
| `phone_steps`                                                          | 一次做 1–20 个已知动作，每步可带等待条件（P2）                   |
| `phone_collect`                                                        | 逐屏读长列表或聊天并去重合并（P2）                               |
| `phone_hand_to_user`                                                   | 交给用户处理登录、验证码、付款（P2）                             |

- **30 秒上限**：插件工具调用超过 30 秒会失败（[plugins.md](plugins.md#agent-tools)），所以每个工具都要在一次调用内做完，`phone_steps` 总时长限制在 25 秒以内。
- **授权**：照 Pavra 任务工具的做法，按账本授权：调用者的 Chat 会话、助手单独开启的手机权限（默认关）、允许哪几台手机、当前有正在进行的回复回合。工具输入里的名字不算授权。
- **截图给模型**（已定：扩展插件工具合同）。现在插件工具的返回值是按 `output` schema 校验的 JSON，`packages/server/src/server/plugins/agent-tools.ts` 的 `toToolResult` 把它包成一段 `text` 加 `structuredContent`，没有图片。daemon 自带的 MCP 工具已经能返回 `image` 内容，所以只改插件这一层：
  - `@getpaseo/plugin` 加一个结果包装，handler 可以在 JSON 之外附带图片（`_images` 数组，每项含 base64 `data` 与 `mimeType`），`output` schema 只校验 JSON 部分；
  - 插件进程经 IPC 把图片带回，`toToolResult` 把它们追加成 MCP `image` 内容；
  - 写进 [plugins.md](plugins.md#agent-tools) 和公开的插件参考。这是 Paseo 本体的改动，以后可以作为上游 PR。
  - 截图压到长边 1080、JPEG，控制单张大小和 IPC 负担。平时主要靠控件树，截图按需附带。

## Chat 界面

- 助手操作手机时，回复气泡上方显示后台屏的小画面（`PhoneLiveCard`）与全局可拖拽实时小窗（`PhoneFloatingMiniWindow`，支持暂停、急停与切回主屏）和已做的步骤。
- 需要你处理时（登录、验证码、付款），`phone_hand_to_user` 与浏览器接管共用同一套账本挂起状态与续行回合（见 [浏览器控制与人机接管](pavra-browser.md#人机接管（takeover）)）：Chat 里出卡片，手机上同时发通知；点“我来处理”，App 从虚拟屏挪到主屏，处理完点继续唤醒助手。
- Chat 的停止按钮与手机悬浮胶囊急停互通，同时取消手机上排队中和进行中的指令以及当前 Chat 回合。

## 安全

被控手机上有微信和支付，等于让 Spark 上的模型能动这些 App。安全规则在 `pavra-phone` 原生层与协调器层（`SafetyGate`）按包名、类名和节点文本硬拦截，不单靠提示词：

- **默认关与确认档位**：手机上一个总开关，加每个助手单独授权。确认模式分每次询问（`always_ask`）、本任务免确认（`once_per_task`）、始终免确认（`always_allow`）三档；确认卡 30 秒无操作按拒绝处理，任务连续 3 分钟无动作自动结束。
- **应用名单与硬锁**：银行、支付、证券类 App 默认拒绝且不触碰；微信等社交类 App 默认发消息、转账前逐步确认；系统设置、权限页、锁屏密码/验证码页及 Pavra 自身默认锁死，需在手机设置里长按 1.5 秒解锁。
- **付款与禁止截屏**：付款、下单只能在被控手机本机上确认；从 Chat、Spark 或电脑一律不能放行（mika 的规则）。设了 `FLAG_SECURE` 禁止截屏的页面（支付、密码）读不到，直接走 `phone_hand_to_user` 交给用户。
- **脱敏与不可信内容**：控件树上传前在本地遮罩身份证号、银行卡号，密码框输入只记为 `••••`；屏幕内容一律当作不可信数据交给模型，不从屏幕内容写记忆。
- **发送节奏与密钥**：同一个 App 里连续的发送类动作之间留间隔（mika 的 `OutwardPacing`）；配对钥匙存在 Android Keystore 包装的私有文件里。

## 分阶段

| 阶段          | 内容                                                                                                                     | 验收                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| P0 adb 原型   | 不改 App：Spark 经无线 adb 连手机，插件用 adb 截图、导出控件树、模拟点按，包成上面的基本工具；扩展插件工具合同以返回截图 | 已完成：插件工具合同返回 `_images` MCP 图片块，Grok 与 Codex 正常识别手机截图并完成点按                                    |
| P1 手机端基础 | 原生模块：Shizuku/ADB 特权通道、虚拟屏、无障碍、悬浮胶囊、轮询、基本工具与 `phone_intent`；Chat 里的小画面               | 已完成：后台 `VirtualDisplay` 独立运行，`PhoneFloatingMiniWindow` 实时预览与急停、`lan_only`／`lan_and_relay` 门控实测通过 |
| P2 进阶       | `phone_steps`、`phone_collect`、原生 `SafetyGate`、接管、付款确认、节奏、mika 的 App 使用知识                            | 已完成：14 个 `pavra-phone_*` 工具、原生与协调器双层 `SafetyGate` 硬锁、本地 PII 脱敏与人机接管续行实测通过                |
| P3 可选       | 文字识别、多台手机、定时任务里用手机                                                                                     | 按需定                                                                                                                     |

## 待定

1. **谁能用**（已定，2026-11-16）：每位助手在 `AssistantSheet` 中拥有独立的 `phone` 工具权限开关（对应 `disabledTools`／能力配置），配合手机端总开关与 `SafetyGate` 确认档位（`always_ask`／`once_per_task`／`always_allow`）共同生效。

已定（2026-11-02 至 2026-11-16）：

- 截图经扩展后的插件工具合同（`_images`）直接转成 MCP `image` 内容交给模型，见“Spark 端”。
- 先不做文字识别，见“手机端”。
- 网络范围按设备支持 `lan_only`（默认仅局域网）与 `lan_and_relay`（允许经 5G E2EE Relay 控制），见“连接”。
