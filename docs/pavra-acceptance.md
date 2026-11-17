# Pavra 验收记录

按日期记录 Pavra Chat 与 Studio 的实测证据。阶段、顺序和当前状态见 [路线图](pavra-roadmap.md)；这里只放证据。

记录规则：

- 每条写明平台、版本、Git SHA、步骤、结果和限制。
- Web 通过不能代替 Android 真机或 Mac 安装包通过。
- 代码存在或单项测试通过不算阶段完成。
- 原始截图、测试输出和执行回执保存在忽略提交的 `.dev/pavra/`。

## 前期基础

已核验的前期结果是 Mac／Spark 的隔离运行、双向路由、PTY 和文件读回、双向真实 Agent 消息及完成通知，以及一次经单条命令审批的 Spark Agent 文件执行。它们证明对应基础能力，不等于新的 Chat 与 Studio 已整体验收。

[开发记录](pavra-development.md#presentation-shell) 保存源码迁移与 Web 验收边界；`extensions/pavra`、客户端 Pavra 界面、原生编辑器和独立打包配置已经落地。当前 Web 已验证新增 Grok 助手、真实中文回复、线程、窄屏侧栏、Studio 草稿保留和任务跳转。手动 Codex 任务已从 Spark 协调到 Mac 执行并回传结果。

持续会话有 15 项针对性回归，以及 Codex（gpt-6-luna）和 Grok（grok-4.6）真实两轮验证：重建协调器和重新打开 SQLite 后仍复用同一个执行 Agent，第二轮不重放旧历史；重复发送只执行一次。旧 Grok 重复执行和空工作区已软归档，原聊天记录保留。gpt-6.1-sol 的一次第二轮响应超时没有计为通过。

Chat 与 Paseo 的结合方式见 [Chat 协调](pavra-chat.md)：账本拥有聊天，执行 Agent 只负责执行；回合以 messageId 锚定，最终文本按锚点读取，生命周期钩子驱动、扫描兜底；助手通过插件 Agent 工具发起任务，身份由 daemon 按 Agent 绑定。

## 2026-10-27

2026-10-27 在 Mac 测试 daemon（6778，Pavra 插件作为协调器）与 Web（localhost:8181）上，用 Codex gpt-6-luna 于 `380fec01a` 实测通过：私聊流式回复并只提交一条 final，第二轮复用同一执行 Agent；聊天执行进入 background 工作区，不出现在 Studio 列表；助手经 `pavra__start_task` 在 Mac 本机及 Spark（主机名 aitopatom-e2eb）各完成一次 worktree 任务，任务卡、开始与完成回执和助手回报齐全，文件只写在任务 worktree；Bo 与 Cy 的圆桌按点名轮转三轮后以系统行结束。实测中发现并修复了三处问题：新建助手复用旧私聊 ID 导致聊天被覆盖、Codex 会话不感知后开启的自主权限、任务 worker 改写源目录。

同日 Spark 以 git bundle 升级到本分支（未推送），Spark 测试 daemon 启用 Pavra 插件作为协调器，旧账本直接沿用；Mac Web 经 SSH 主机连接选择它。于 `df232c377` 用 Grok 实测通过：旧版创建的 Grok 私聊沿用原执行 Agent 并保持上下文；新建的 Grok 4.7 助手流式回复、每回合只提交一条 final；助手经 `pavra-start_task` 在 Spark 完成一次 worktree 任务，首次以目录方式调用被授权拒绝后改用 worktree，任务卡、开始与完成回执和回报齐全，文件只写在 worktree。实测中发现并修复了三处问题：Grok 的 MCP 客户端协商后仍发送 `2026-07-28` 协议头，被 SDK 以 400 拒绝；Grok 拒绝注册名称含 `__` 的工具，插件 Agent 工具因此改名为 `<pluginId>-<name>`；任务 worktree 分支不再带 `codex/` 前缀。Grok 只在新建会话时连接 MCP，已有的 Grok 执行要在新会话（例如新线程）里才拿到工具。协调器重启后 Web 约一分钟才恢复连接，期间的错误提示要等账本下一次变化才消失。

同晚在 Mac 测试 daemon 重启到新代码后，用 Codex 群聊（Bo、Cy，默认回复人 Cy）于 `095f61f9d` 实测通过：无近期参与者时只有默认回复人回复；点名 @Bo 时 Bo 回复、近期参与者 Cy 收到 awareness 回合并 pass；普通消息让两位近期参与者都回复；新线程中 Bo 按要求点名 @Cy，Cy 以 mention 回合回复并记下冷却，Cy 未点名的回复进入 Bo 的 Peer Inbox，合并为一个 peer_inbox 回合后 Bo pass；回合进行中重启 daemon 后，该回合自动以 Interrupted 收尾、不提交 final，下一条消息由同一执行完成。实测中修复两处问题：普通消息把近期参与者都当作未被点名而全部 pass，现按原 Bigbang 规则让他们回复；daemon 重启后内存时间线丢失 messageId 锚点，回合永远停在运行中并堵住后续回合。线程执行只带线程根消息，看不到主线里的后续回复。

## 2026-10-28

2026-10-28 按旧 Bigbang 的多机协作补齐（`1e74914b2` 至 `1420a476c`），Mac 为协调器、Spark 为 member，于 `1420a476c` 实测通过：Spark 上的 Grok 助手 Sa 的 home、记忆与私聊执行都在 Spark，回合与工具调用经 member 中继回到 Mac 账本并按机器授权；Mac 上的 Codex 助手 Mo 用 `pavra-send` 私下问 Sa，Sa 的 mailbox 回合在 Spark 运行 `hostname`，回复 `aitopatom-e2eb` 唤醒 Mo 后告知用户；Studio 绑定 Mac 与 Spark 各一个工作区后，两端成员各收到一次通知，Mac 的 codex-mac 发消息给 Spark 的 grok-spark，后者经中继 `pavra-reply` 回到 codex-mac；Studio 关联 Mo 后，Mo 问 grok-spark 得到 `/tmp/bb-studio-spark`，codex-mac 问 Mo 也收到经 Studio 送回的回复。Web 的 Studio 协作面板显示了成员、关联助手与 Records。

## 2026-11-01

2026-11-01 在同一拓扑下，于 `4f8f1199f` 用 Codex gpt-6-luna 实测通过三项。

- **离线回执**：在 Mac 停用 Spark 的主机注册后，Studio 成员 codex-mac 按 key 给 grok-spark 发消息，收到 `not_attempted`（`host_offline`）。按名字发送时，离线机器上的成员不在成员列表里，返回 `studio_member_not_found`。重新启用 Spark 后，grok-spark 没有收到这条消息。
- **Mailbox 准入等待**：Bo 的私聊回复执行 `sleep 120` 期间，Mo 用 `pavra-send` 问 Bo。Bo 的 mailbox 回合记下首次等待时间后一直排队，等聊天回复结束才运行。回复在 8 秒内唤醒 Mo 并发到 Mo 的私聊，Bo 的聊天里没有出现 mailbox 内容。
- **内联审批**：Codex 每次调用 `pavra-send` 都会发起 MCP 确认。Studio 列和私聊都弹出了内联审批卡片，批准后工具照常执行；私聊回合在等待期间显示 `attention`。这类确认不会出现在 `paseo permit ls` 里。

同日实测角色互换（Spark 为协调器，Mac 为 member），测完已换回。Mac 测试 daemon 加了密码后，Spark 保存的 Mac 主机报 `authentication_failed`，测试期间临时去掉了密码，并让 daemon 只监听本机。

- **机器列表**：两边改写 `role` 并重载插件后，Spark 的机器列表要过一个探测周期才把 Mac 认作 member，之前显示为“自己也是协调器”。
- **聊天执行**：在 Spark 的 Chat 里新建绑定 Mac 的 Codex 助手 Rex。它的 home 和执行都在 Mac 上，写入的文件也落在 Mac 的 home 里。
- **中继与 Mailbox**：Rex 用 `pavra-send` 私下问 Spark 上的 Grok 助手 Gia。请求经 member 中继到达 Spark 账本，Gia 在 Spark 上运行 `hostname` 得到 `aitopatom-e2eb`，回复唤醒了 Rex。

实测发现的三个问题已在 `9aa6b8346` 修复：

- **Codex 把 MCP 工具藏在工具搜索后面**：助手提示词和 Studio 通知写明 pavra 工具是 paseo MCP 工具，不在列表里时先搜索 "pavra"。
- **选中 member 主机作为 Chat 协调器时没有说明**：现在说明它是哪台协调器的 member，并给出打开协调器的按钮。
- **切换协调器后加载报错不消失**：轮询错误按主机记录，切换后不再残留。

同日改为 Spark 长期当协调器：Spark 清空账本重新开始（旧账本备份为 `chat.sqlite.bak-20261101`），Mac 为 member，Mac 的旧账本不迁移。两台测试 daemon 都设了密码，互相以带密码的 `tcp://` 主机经 SSH 隧道连接。Spark 测试 daemon 提供 Pavra 网页。于 `9aa6b8346` 实测通过：

- Mac Web 选中 Mac 时显示 member 说明，点按钮直接打开 Spark 的 Chat，没有残留报错。
- 在空账本里新建 Spark 上的 Grok 助手 Sky 和 Mac 上的 Codex 助手 Max。用户只说“私下问一下 Sky”，Max 自己找到 `pavra-send` 发出请求；Sky 在 Spark 上运行 `hostname`，回复 `aitopatom-e2eb` 唤醒 Max 并告知用户。
- 经 Funnel 的公网地址能加载网页、WebSocket 能升级，但 Funnel 中继在这里只有约 15 KB/s：预压缩后的 3.8 MB 主程序首次加载仍要约 4 分钟，因此 Funnel 已关闭，改为 Spark 在局域网监听 6778，局域网加载主程序约 0.3 秒。手机登录使用尚待验证。

## 2026-11-10

2026-11-10 升级上游 `0.15.3` 后，在 Spark 协调器（`srv_tGAs1l4XHjbH`）与 Mac member（`srv_khQ9DQI8Ym0h`）双机拓扑上完成 R2 验收：

- **任务回执与继续聊天竞态修复**：`task_receipt` 回合不再被后续到达的用户消息标为 `SUPERSEDED`；其历史裁剪和 `lastMessageId` 推进固定到 `turn.triggerId`，避免吞掉任务完成后紧随到达的用户消息，并在已见消息无新增 delta 时以 `[turn.prompt]` 触发汇报。
- **双机并发聊天与任务执行**：Max（Mac，`codex/gpt-6-luna`）和 Sky（Spark，`grok/grok-4.7`）在 worktree 任务运行期间分别继续在原私聊发送消息并完成回合，聊天执行 Agent 与任务执行 Agent 互不抢占；两项任务均完成并写回 `notes/work-log` 与 `notes/channels`。
- **ConnectedHosts 代理绕行**：上游 `0.15.3` 的 `webSocketProxyAgent` 会将主机互联 WebSocket 走 `HTTP_PROXY`；`scripts/pavra/dev.mjs` 已将双机 Tailscale 地址加入 `NO_PROXY` 直连。

## 2026-11-14

Spark 上自托管的 Paseo relay，部署方式见 [pavra-development.md](pavra-development.md#self-hosted-relay)。relay 源码 `getpaseo/paseo-relay@5f4b763`，本地构建的 arm64 镜像；cpolar 3.3.12，区域 `cn_vip`。

- **本机**：容器只监听 `127.0.0.1:4000`，`/health` 和 `/ready` 返回 200。
- **公网**：从 Mac 不经代理访问 `https://bigbang-paseo.vip.cpolar.cn/health` 返回 200，用时约 0.24 秒。
- **WebSocket**：从 Mac 对 `wss://bigbang-paseo.vip.cpolar.cn/ws?role=server&serverId=<探测用>&v=2` 握手得到 101，并收到 relay 的 `sync` 帧。cpolar 的 HTTP 隧道能转发 WebSocket。

同日把 Spark 的测试 daemon（0.15.3，`fd63431f9`）接到这台 relay 上：

- **登记**：重启 6778 后 daemon 日志出现 `relay_control_connected`，relay 指标显示 1 个活动会话。官方 6767 的进程号前后一致。
- **配对链接**：`daemon pair` 生成的链接里 relay 地址是 `bigbang-paseo.vip.cpolar.cn:443`，带 TLS。
- **端到端**：在 Spark 上用普通命令行客户端加配对链接和 daemon 密码执行 `ls`，经公网域名、cpolar、relay 回到 daemon，读到 21 个 Agent，与本机直连一致；relay 记录到 1 次 v2 `e2ee_hello` 握手。
- **主机连接**：重启后 Spark 到 Mac 的主机连接恢复为 online。

限制：客户端跑在 Spark 自己身上，流量出去再经 cpolar 回来，没有从别的网络或蜂窝网络测过，也没有测长连接的稳定性。还没有用 App 配对过；配对链接指向 `app.paseo.sh`，Pavra 的 Android 包能否接住这个链接未验证。

同日基于 `3b866d9ae` 在 Spark 协调器（`srv_tGAs1l4XHjbH`、`http://192.168.0.149:6778/`）与 Mac member（`srv_khQ9DQI8Ym0h`）双机实测完成“Chat 收尾”：

- **气泡单行状态与查看过程抽屉**：进行中气泡只展示回复正文与单行状态（`activity`、最新单行 `commentary` 或状态名）；进行中和已完成的助手消息均提供 `View process`，点击在右侧打开 `TurnProcessDrawer`（复用 Paseo `AgentStreamView` 渲染该回合锚点后的 timeline，包裹 `PaneFocusProvider` 修复 Web 端 `ChatFind` 焦点上下文报错），点抽屉内 `Studio` 可直接打开对应执行工作区列（截图存 `.dev/pavra/stage1-process-drawer.png`、`stage1-process-open-studio.png`）。
- **待发排队条、中途插话（`steer`）与取消**：回合运行中发送消息默认进入输入框上方的 `PendingQueueBar`（截图存 `.dev/pavra/stage1-pending-queue-bar.png`）；点 `Remove` 移出队列并在草稿为空时回填文本；等待当前回合结束会自动发出队首消息并完成回合（`35c9f867`）；点 `Steer` 或带 `delivery: "steer"` 发送会立即把原回合标为 `cancelled`（`Superseded by a newer message.`），并在同一执行 Agent（`3b572a13`）内直接插话完成新回合（RPC 实测 `9f829070`、Web 实测 `0d505885`）；调用 `pavra.turn.cancel` 可中止运行中回合（`d59ffa75`），下一条消息继续复用同一执行 Agent（`bf16925a`）。
- **并发、游标恢复、迟到结果 fence 与审批**：Sky（Spark，`grok/grok-4.7`，回合 `f8715bdb`）与 Max（Mac，`codex/gpt-6-luna`，回合 `faba34b4`）并发完成回复，新客户端凭断开前游标（`250` → `262`）重连拉回全部增量消息；Max 调用 `pavra-peers` 与 `pavra-send` 时触发 Codex MCP 内联审批，批准后向 Sky 发出 mailbox 请求（`d1201233`），随即取消发起回合（`50b2a15a`），mailbox 记录立即变为 `cancelled`，Sky 随后结束的迟到结果被 fence 拦截（未生成 wakeup 回合）。Spark 上 Grok（`~/.grok/config.toml`）配置为 `permission_mode = "always-approve"`，命令与 MCP 工具直接执行，不触发审批。

## 2026-11-15

基于 `b1c6acbcb`、`5b8cbaa58`、`38fbc25ab` 与 `2f1328da0` 在 Spark 协调器（`srv_tGAs1l4XHjbH`）与 Mac member（`srv_khQ9DQI8Ym0h`）双机实测通过操作手册（Playbooks）、例行与提醒（T0–T1）、收件箱（Inbox）及本地通知与手机配对入口（Stage 2）：

- **操作手册（Playbooks，`b1c6acbcb`）**：在 Sky（Spark 本机存储）与 Max（经 `member.playbook.*` 中继读写 Mac home）上分别验证 `chat.assistant.playbook.write`、`list`、`read`、`delete` 及 `expectedMtimeMs` 乐观锁冲突拦截；在 Max 私聊发送执行指令时，回合提示词注入 `[Playbooks]` 索引，Max 读取 `playbooks/daily-health.md` 并按手册返回结果。
- **例行与一次性提醒（T0–T1，`5b8cbaa58`）**：在 Sky 上创建引用 `playbooks/daily-workspace-check.md` 的例行（`eb914949`）并执行 `chat.routine.run_once`，回合（`1d05452e`）回复 `(pass)` 后运行记录（`825ce72a`）记为 `outcome: "passed"`，私聊未新增消息气泡（`messagesBefore: 4`、`messagesAfter: 4`）；在 Max 上创建一次性提醒（`b9535f7c`，`maxRuns: 1`）并触发运行，回合（`5ec8d031`）跨机完成后提交带 `routineId`／`routineName` 标记的 `final` 消息，运行记录（`bc3d24cb`）记为 `outcome: "replied"`，提醒自动转为 `status: "completed"`、`nextRunAt: null`（回执存 `.dev/pavra/stage-a2-routines-acceptance.json`）。
- **收件箱（Inbox，`38fbc25ab`）**：`deriveInboxState` 从 `chat.state` 纯函数派生 `needsAction`（任务工具审批、回合 `attention`、任务预算耗尽）、`recentActivity`（例行运行结果与任务回执）、`upcoming`（按 `nextRunAt` 升序的活动例行与提醒）和 `suggestions`（超时或失败未追问任务、最新失败回合、已暂停或最近失败例行），不调用模型；审批处理、预算续行或例行暂停后对应项立即从原分段移除或转入建议（回执存 `.dev/pavra/stage-c-inbox-acceptance.json`）。
- **本地通知、点击跳转与手机配对入口（Stage 2，`2f1328da0`）**：`createPavraNotificationTracker` 对 Spark `chat.state` 实时状态做增量去重比对：首次快照（`cursor: 70`）写入 `12` 个已见 key、发出 `0` 条通知；在 Sky 上触发一次性提醒例行（`cd639e4c`，运行 `53a41b3e`，回合 `24a5090d`）回复 `STAGE2_NOTIFY_OK` 后，游标推进首次发出 1 条 `routine_reply` 通知（`key: "msg:final:24a5090d-8181-44d0-9bfd-0074c4ad4583"`，`target: { serverId: "srv_tGAs1l4XHjbH", pavraSection: "chat", pavraConversationId: "dm:sky", pavraThreadId: null }`），后续增量与全量轮询均发出 `0` 条重复通知；`parseNotificationOpenTarget` 与 `buildPavraNotificationRoute` 解析为 `/pavra?serverId=srv_tGAs1l4XHjbH&section=chat&chatId=dm%3Asky` 并自动切换协调器与对应聊天或收件箱（回执存 `.dev/pavra/stage2-notifications-acceptance.json`）。`CoordinatorPickerModal` 与 `Member → Machines` 已接入配对链接粘贴与 `pavra://` 深链支持。限制：Android 真机蜂窝配对与锁屏通知尚待实机验证。
- **Android ARM64 安装包 Hermes 兼容与窄屏界面验收（`fdda8265e`、`408f71cbb`、`70661b22c`）**：针对 Android 真机打开 `ConversationPane` 报 `TypeError: undefined is not a function (at openExchanges)` 的崩溃，直接比对 APK 内 `lib/arm64-v8a/libhermesvm.so` 符号表确认当前 React Native Hermes 未实现 `Array.prototype.toSorted`（及 `Object.groupBy`／`Map.groupBy`），将 `peer-activity.ts`、`playbooks.ts`、`routines.ts` 与 `group.ts` 中的 `.toSorted()`／`.toReversed()` 替换为新数组 `.sort()` 与倒序循环，并新增 `hermes-compat.test.ts` 源码扫描与原型删除回归测试；同时修复 `PavraPage` 缺少 `useSafeAreaInsets` 导致顶栏 `Open sidebar`（`☰`）落入 Android 状态栏（`y < 136`）无法点击的问题，以及窄屏 `Studio` 未回退首个活动列和横向 `ScrollView` 抢占手势的问题。在 Android 16 ARM64 模拟器（`Bigbang_Studio_API36_arm64`）安装 `artifacts/pavra-arm64.apk`（`com.oldpan.pavra`）并直连 Spark `192.168.0.149:6778` 协调器实测：Sky 与 Max 私聊（含消息流、`Routines`、`Playbooks` 标签页）、左侧抽屉导航、`Inbox · 收件箱` 四分段、`Member → Machines` 双机列表、`Studio` 工作区列表及 `pavra://pavra?section=inbox` 深链均正常渲染与切换，`adb logcat` 全程 `0` 条 `ReactNativeJS`／`AndroidRuntime` 报错（截图存 `.dev/pavra/android-verified-chat.png`、`android-verified-max.png`、`android-verified-inbox.png`、`android-verified-sidebar.png`、`android-verified-machines.png`、`android-verified-routines.png`、`android-verified-playbooks.png`、`android-verified-studio.png`）。限制：本次在 Mac 本地 Android 16 ARM64 模拟器直连局域网协调器验证，蜂窝网络经 cpolar relay 配对与锁屏通知仍待实体手机核验。
- **Android 前台保活服务（`PavraKeepaliveService`，`3bae8c355`）**：新增原生 Expo 模块 `pavra-keepalive`（`packages/app/modules/pavra-keepalive`，含 `PavraKeepaliveService`、`FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_DATA_SYNC` 权限与 `withPavraKeepaliveService` 配置插件）及 `usePavraKeepaliveService` 生命周期钩子，按协调器连接与待处理审批／接管数量实时更新常驻通知栏。在 Android 16 ARM64（`Bigbang_Studio_API36_arm64`，`targetSdkVersion=36`）安装新版 `artifacts/pavra-arm64.apk` 启动后，经 `adb shell dumpsys activity services com.oldpan.pavra` 核验 `ServiceRecord{... com.oldpan.pavra/expo.modules.pavrakeepalive.PavraKeepaliveService}` 处于 `isForeground=true foregroundId=6778 types=0x00000001 channel=pavra-keepalive` 常驻运行状态。
- **Studio 原生端：Android 文件树、CodeMirror 编辑器、原生终端与 Mac `Pavra.app` 安装包（`8398f06b2`）**：定位并修复 Android 打开 Studio `Terminal` 标签页时 `expo/dom` WebView 尚未完成 `REGISTER_DOM_IMPERATIVE_HANDLE_PROPS` 注册即触发 `dom.current?.blur()` 与 `dom.current?.claimSize()` 导致 `TypeError: undefined is not a function` 的崩溃（`packages/app/src/pavra/terminal/emulator.native.tsx` 全部改为可选方法调用 `dom.current?.<method>?.(...)`，并加入 `hermes-compat.test.ts` 回归检查）。在 Android 16 ARM64 模拟器进入 `Studio` → `Sky · Home` 实测：打开右侧 Explorer 文件树，点开 `MEMORY.md`（517 B、12 行）切换 `Preview` 与 `Source` 模式渲染原生 CodeMirror 语法高亮与行号（截图存 `.dev/pavra/android-verified-studio-editor.png`）；切换至原生 `Terminal` 标签页（`f6e3c572-aab7-42cb-87ed-2753a4daaaa2`）在远端 Spark PTY 执行 `clear && echo PAVRA_ANDROID_STUDIO_TERMINAL_OK && uname -smr && ls -la`，回显 `Linux 6.17.0-1021-nvidia aarch64` 与助手 home 目录列表，底部辅助键栏正常显示，`adb logcat` 全程 `0` 条报错（截图存 `.dev/pavra/android-verified-studio-terminal.png`）。同日修复 `packages/desktop/scripts/after-pack.js` 中 `pruneNativeModules` 硬编码 `Paseo.app` 的问题（为 `Pavra.app` 裁剪 221.1 MB 冗余原生模块，`312.6 MB → 91.5 MB`），执行 `npm run pavra:build:desktop` 产出独立 Mac 桌面应用 `packages/desktop/release-pavra/mac-arm64/Pavra.app`（`CFBundleIdentifier="com.oldpan.pavra.desktop"`、`CFBundleDisplayName="Pavra"`、`CFBundleShortVersionString="0.15.3"`、`CFBundleURLSchemes=["paseo", "pavra"]`）及 `Pavra-0.15.3-arm64.dmg`（184 MB）、`Pavra-0.15.3-arm64.zip`（177 MB），全程未触碰 6767 生产 daemon。
- **浏览器控制与人机接管（R8 B0–B2，`d14eb8d40`）**：实现按助手隔离的持久化无头 Chromium 会话管理器 `AssistantBrowserManager`（Profile 位于 `$PASEO_HOME/pavra/assistants/<id>/browser/default`，含回环／私有网段／云元数据 SSRF 拦截、按域名 `allow/ask/deny` 策略、密码／银行卡／身份证脱敏与 10 分钟空闲自动回收）、11 个 `pavra-browser_*` MCP 工具、跨机 `member.browser.*` 中继、SQLite `takeovers` 账本表与 `chat.takeover.resolve`/`cancel` 及 `chat.browser.state`/`action` RPC、`takeover_requested` 本地通知，以及 Chat 与 Inbox 内的 `TakeoverCard` 和远程交互弹窗 `BrowserTakeoverModal`。在 Spark `:6778`（`Sky`，`3a60bb8e`）与 Android 16 ARM64（`emulator-5554`）端到端实测：`chat.browser.action` 访问 `http://127.0.0.1:6778/` 被私有地址策略拒绝；导航至 `https://example.com/` 返回标题 `Example Domain`、可交互元素 `@e1 link: Learn more` 与 64,839 字节 JPEG 截图；在 `dm:sky` 新线程（`4655bf61`）由 Sky 实际调用 `pavra-browser_observe` 与 `pavra-browser_hand_to_user` 创建待处理接管 `44e47c67-bf2b-4f5e-81b5-7a1bc045515a`；Android 端侧边栏 `Inbox (1 unread)` 与 `Inbox · 收件箱` 的 `Needs your action` 渲染接管卡片与实时网页截图（截图存 `.dev/pavra/android-verified-takeover-inbox.png`），点击 `Take over · 我来处理` 弹出 `BrowserTakeoverModal` 展示 URL 栏、画面、元素 `@e1` 与远程操作按钮（截图存 `.dev/pavra/android-verified-takeover-modal.png`），在 Android 弹窗内点击 `Done, continue · 处理完成，继续` 后，Spark 账本将该接管标为 `status: "resolved"` 并自动入队续行回合 `fb718841-4cb0-4e1d-b4e4-5e54438c315f`（`triggerId: "takeover:44e47c67-bf2b-4f5e-81b5-7a1bc045515a"`，回执存 `.dev/pavra/stage-r8-browser-takeover-acceptance.json`）。
- **Grok 风格消息交互、Settings 界面统一与独立版本发布（Stage 7，`a1631d5f9`、`0.16.0`）**：消息气泡接入 Grok 风格内联侧边快捷操作（`MessageSideActions`）、左滑显式时间戳（swipe-to-reveal timestamps）、消息表情反应（`chat.message.react`），输入框接入 Pavra 斜杠命令（`/task`、`/steer`、`/status`、`/pass`、`/clear`）与快速附件选择预览；Settings 纳入 `PavraPage` 外框统一视觉，侧边栏 `About` 在检测到新版本时展示 `Update` 徽标，`About` 页同时展示客户端 Pavra 版本（`0.16.0`）、已连接协调器插件版本（`coordinatorVersion`）及 Android APK 在线检查与一键升级入口（`AndroidApkUpdateRow`）；建立独立于上游 Paseo 的 SemVer 版本源（`packages/app/src/pavra/version.json` 与 `extensions/pavra/package.json` 对齐为 `0.16.0`），接入 `pavra:release:patch/minor/major`、GitHub Actions Android ARM64 APK 自动构建与 Release 发布工作流（`.github/workflows/pavra-apk-release.yml`）及 `pavra:rollback`（`scripts/pavra/rollback-release.mjs`）回滚脚本。

## 2026-11-16 至 2026-11-17

基于 `bcb81caa4`（`v0.17.3`）、`7e8170847`（`v0.18.0`）、`77579a8a9`（`v0.19.0`）、`7d686fa0d`（`v0.20.0`）、`3c1cb7b93`（`v0.20.1`）与 `105374b6b`（`v0.21.0`）在 Spark 协调器（`srv_tGAs1l4XHjbH`、`http://192.168.0.149:6778/`）、Mac member（`srv_khQ9DQI8Ym0h`）及 Android 16 ARM64（`emulator-5554`）实测通过：

- **工作区与聊天体验补齐（Batches 1–3，`v0.17.3`–`v0.19.0`，`bcb81caa4`、`7e8170847`、`77579a8a9`）**：
  - **Batch 1（`bcb81caa4`）**：`TurnProcessDrawer` 协作与证据溯源标签（`ProvenanceChip`）、可点击文件引用芯片与预览弹窗（`FileRefChip` + `FileRefPreviewModal`，含助手 home 外项目绝对路径解析）、消息收藏／转发（`ForwardMessageModal`）／转为严肃任务（`PromoteToTaskModal`）／存为操作手册（`SavePlaybookModal`）、全局搜索引擎与弹窗（`GlobalSearchModal`，`Cmd/Ctrl+K`），以及 Android/iOS 原生文档与相册附件选择器。
  - **Batch 2（`7e8170847`）**：跨机端口预览弹窗（`PortPreviewModal` + `StudioPortPreviewDialog`，自动完成局域网／代理 URL 解析）、`MessageMarkdown` 内联沙箱 `ui-html`/SVG 渲染与交互式表格弹窗（`InteractiveTableModal`，支持筛选、排序、CSV 导出与选中行引用回填聊天）、Studio 命名标签组与列移动重排及 `Collaboration Summary` 汇总标签页、助手环境变量（`envVars`）与按工具权限开关（`disabledTools`）。
  - **Batch 3（`77579a8a9`）**：全局任务看板（`GlobalTasksPane`，四列看板与列表切换、按状态／机器／助手筛选）、全局活动监控（`GlobalActivityPane`，跨会话实时回合、任务与邮箱动态及回合中途内联 `Steer`）、助手多文件层级记忆树（`MemoryNotesSection`、`chat.assistant.memory.list`/`read`/`write`/`delete`）与已收藏消息视图（`SavedMessagesPane`），以及 R0 空态引导、长消息折叠与引用跳转高亮。
- **Android 手机控制（R7 P0–P2，`v0.20.0`–`v0.20.1`，`7d686fa0d`、`3c1cb7b93`）**：
  - **原生双特权引擎与后台虚拟屏（`5c44cbbb1`、`aff0d23b8`）**：新增 `packages/app/modules/pavra-phone` 原生模块，实现方式 B Shizuku 一键授权与方式 A 内置无线调试 6 位配对码自连（`NsdManager` 自动发现端口 + `RemoteInput` 通知栏直接输入配对码，无需 PC `adb`）、后台独立 `VirtualDisplay`（虚拟屏独立焦点，操作期间不抢占主屏）、主屏悬浮胶囊与可拖拽实时小窗（`PhoneFloatingMiniWindow`，支持暂停、1 秒急停与一键切回主屏）。
  - **插件工具图片合同、14 个 `pavra-phone_*` 工具与 `SafetyGate`（`2ac3f371f`、`0ecf4267d`、`0df8865a3`）**：宿主 `packages/server/src/server/plugins/agent-tools.ts` 支持将插件工具返回的 `_images` 数组转为标准 MCP `image` 内容块；协调器注册 14 个 `pavra-phone_*` 工具（`devices`、`observe`、`tap`、`type`、`scroll`、`swipe`、`back`、`launch_app`、`list_apps`、`intent`、`clipboard`、`steps`、`collect`、`hand_to_user`），配合原生与协调器双层 `SafetyGate`（银行／支付／证券与系统设置硬锁、确认档位 `always_ask`/`once_per_task`/`always_allow`、密码框与银行卡／身份证号本地脱敏）及 `lan_only`／`lan_and_relay` 网络范围门控；同时将 `ContextUsageBar` 收敛至 `TurnProcessDrawer` 与 `AssistantSheet`。
- **暖调极简界面重构、28 项全量矩阵与公网 Relay／Android 16 APK 实测（`v0.21.0`，`105374b6b`）**：
  - **浅色／深色暖调极简重构与自动化回归**：完成浅色（`Warm-Paper`）与深色（`Warm-Obsidian`）双主题去框线化（de-boxing）、1px 柔和分割线与漫射阴影重构；55 个测试文件共 604 项单元测试全部通过（`extensions/pavra` 及服务端插件工具 19 文件 309 项，`packages/app` 36 文件 295 项），`packages/app/src/pavra/` 生产代码 `useUnistyles` 调用数为 `0`。
  - **移动端 28 项特性全量矩阵验收（`F01`–`F28`）**：在 Spark `:6778` 上使用临时助手 `QA-Grok`（`grok/grok-4.6-high`）与 `QA-Codex`（`codex/gpt-5.6-luna`，`thinkingOptionId: "max"`）跑通 `full-matrix-e2e.mjs`（`390x844 @ 2x` 移动视口），`F01`–`F28` 共 28/28 项全部通过，18 组浅色／深色对比截图无横向溢出、无旧版亮黄／亮粉残留、无文字裁切；验收后临时助手与测试数据已从 Spark 账本清理，`Sky` 与 `Max` 状态保持不变。
  - **公网 cpolar Relay E2EE、带宽自适应降级与 Android 16 ARM64 原生 APK 联调（`a900d5f32`）**：经 `wss://bigbang-paseo.vip.cpolar.cn/ws` 完成 Noise NK E2EE 握手（`securityMode: "protected"`），使用 `Relay-Grok`（`grok/grok-4.6-high`）与 `Relay-Codex`（`codex/gpt-5.6-luna`，`thinkingOptionId: "max"`）完成跨公网 Relay 私聊（`RELAY_CODEX_MAX_OK`）与群聊回合、断线游标恢复（`1780` → `1792`）与离线例行通知单次去重（首次 `1` 条、重复轮询 `0` 条）、取消配对／`hosts.remove` 后拒绝重连（`Transport not connected`）；验证 R8/R7 在局域网高清模式（`lan_hd`，65% JPEG 质量，64,839 字节）与 Relay 省流模式（`relay_saver`，35% JPEG 质量，46,531 字节，体积缩减 28.2%、3.5 秒轮询）之间的自适应切换；在 Android 16 ARM64（`emulator-5554`）安装 `pavra-v0.21.0` `pavra-arm64.apk`（`com.oldpan.pavra`，`versionCode=11170242`），验证 `PavraKeepaliveService` 前台常驻、R7 虚拟屏（`Overlay #1`，`virtualDisplayId: 2`）由 `Relay-Grok` 依次调用 `pavra-phone_devices`、`pavra-phone_observe`（返回 `uiautomator` 控件树与 34,159 字节 JPEG 画面经 MCP `_images` 送达模型）及 `pavra-phone_tap`（点击 `(540, 2232)` 将 `com.google.android.deskclock` 从秒表切换至计时器并识图回报），`adb logcat` 全程 `0` 条崩溃（回执存 `.dev/pavra/stage-item1-relay-apk-acceptance.json`，截图存 `.dev/pavra/android-v0210-phone-control.png`）。

## 尚未验收

实体手机在物理蜂窝基站网络下的锁屏通知浸泡测试、例行任务 7 天连续运行浸泡验收，以及按需选做的 R7 P3（例行任务内驱动手机、OCR 文字识别）尚待进行。

原始截图、测试输出和执行回执保存在忽略提交的 `.dev/pavra/`；本路线图不把已有代码或单项测试通过视为整阶段完成。
