# 深炼盆 · 闭关放置

修仙题材放置游戏（当前 **v1.53**）。残丹入盆、深炼不辍：修炼渡劫、炼丹炼体、破关斩妖、斗法牌局，
一路从炼气修到仙天，再转世轮回开新世。纯前端 + pywebview 桌面端，双击 exe 即玩，离线自动结算。

## 怎么玩

1. 从 [Releases](https://github.com/suibuzhifanhua/shenlianpen/releases) 下载 `ShenLianPen.exe`，双击开始。
2. 前 10 分钟：修炼攒修为 → 突破升层 → 炼气 2 开深炼盆 → 炼气 4 开炼丹 → 炼气 6 开战斗/装备/炼体/灵兽。
3. 中期交给托管（炼气 12 全开），挂机约 23 天通关 7-5，30 天至仙天；仙天后可每周挑战道祖试炼、无限爬仙魔塔。
4. 通关「飞升」即可转世：永久加成 + 轮回印难度四档，遗泽跨世保留。
5. 双机局域网可联机斗法 PVP（端口 18925，IP 直连无服务器）。

## 游戏指南

### 核心循环

修炼攒修为 → 满层突破 → 渡劫升界 → 炼丹深炼 → 战斗探索 → 灵石回投。
**修为是唯一硬通货**：一切系统产出最终都换成修为与灵石回投循环。

### 八境与渡劫

| 境界 | 突破丹 | 天劫波数 | 层数 | 说明 |
|---|---|---|---|---|
| 炼气 | 无 | 0 | 12 | 初始境界 |
| 筑基 | 筑基丹 | 3 | 10 | 解锁灵田 / 分身 |
| 金丹 | 金丹丹 | 5 | 1 | 解锁闭关 / 图鉴 |
| 元婴 | 婴变丹 | 7 | 1 | 战力跃升 |
| 化神 | 化神丹 | 9 | 1 | 纯丹驱动突破 |
| 飞升 | 飞升丹 | 11 | 5 | 仙界篇入口 |
| 仙尊 | 仙尊丹 | 12 | 10 | 通关 7-5 锚点 |
| 仙天 | 仙天丹 | 14 | 10 | 终局延线 |

渡劫是手动窗口：从 3 波加到 14 波，逐波限时点破；转世轮回难度还会缩短每波窗口。

### 玩法系统速览

| 系统 | 解锁 | 一句话 |
|---|---|---|
| 深炼盆 | 炼气 1 | 残丹入盆炼化，1 分钟~12 小时按品阶；槽位 1→4、每级 -10% 耗时 |
| 坊市 | 炼气 1 | 买卖价 6 小时正弦波动 ±15%；灵象每 6h 块 50% 事件；买入恒贵 ~9% 封死套利 |
| 炼丹 | 炼气 4 | 成功率 = 丹方基率 + 丹师 3%/级 + 炉 5%/阶 + 转世 2%/次，封顶 95%；失败返料 ~30% |
| 战斗 | 炼气 6 | 35 关 7 章，头目掉装备/灵兽蛋/法宝；通关后开仙界巡猎 |
| 装备 / 炼体 | 炼气 6 | 飞剑/道袍/护盾三槽 + 重铸 3 次；炼体 1-12 级每级总伤 +2.5% |
| 灵兽 | 炼气 10 | 破头目得蛋：灵狐(修为)/灵龟(盆速)/灵鹤(总伤) +5% 起每级 +2%；梦貘 = 仙魔塔 10 层首杀（斗法心火 +3×级） |
| 宗门 | 炼气 8 | 挑水 20 趟/日 + 交丹 + 悬赏 + 每周 5 步任务链；身份四级（亲传炼丹 +5%）；宗门等级丹铺 +2%/级 |
| 灵田 | 筑基 1 | 草药约坊市 5 折，专供炼丹 |
| 五行分身 | 筑基 1 | 木火水金土五系每 2h 产本系草料，自产自喂，最高 6 阶 |
| 心魔夜访 | 离线 6h+ | 回归 15% 概率触发：离线净灵石被叼走，付 5% 追回 / 50% 击退二选一 |
| 每日礼 | 炼气 1 | 每 24h 领灵石 + 残丹，随境界成长 |
| 斗法牌局 | 炼气 1 | 62 张卡 Roguelike：心火 108+道行×8、灵气 3/回合、手牌 5 上限 7、卡组 30；三流派（剑修/符修/丹修）、稀有度六档 |
| 仙魔塔 | 通关 7-5 | 无限层爬塔，每 5 层 Boss 变体掉法宝；道行 XP 按层折算；强制手动 |
| 转世轮回 | 通关飞升 | 修为 +10%/盆速 +5%/炼丹 +2% × 转世次数；难度四档换轮回印（开局灵石/香火永久档） |
| 道场 | 筑基 3 | 供灵石 + 残丹攒道韵，三系升级跨世保留——长线复利 |
| 仙界巡猎 | 通关 7-5 | 重刷终关：灵石 ×0.1 + 炼化料 ×2，终局材料出口 |
| 道祖试炼 | 仙天 | 每周 Boss 血量锚定你的战力，首杀得道纹（修为 +1%/枚，10 枚封顶），败北不惩罚 |

### 托管（先手动学会，再交出去）

炼气 2 自动深炼 → 3 自动坊市 → 4 自动炼丹 → 6 自动战斗 → 8 自动装备 → 10 自动挑水 → 12 超需卖余量
→ 筑基 1 自动突破（含渡天劫）→ 筑基 3 自动灵田。托管不冲脉、不吃灵米——手动乐趣保留在手里。

### 实用技巧

- 灵象低价档囤货，高点再卖；离线结算上限 12 小时（80% 效率），睡前正好一挂。
- 设置页可导出 / 导入存档、一键关动画。
- 冲脉：修为 ×1.4 / 30 分钟，2 小时冷却——留给关键节点。

---

# 开发文档

纯前端（IIFE 模块挂 `window.X*`）+ pywebview 桌面 exe，无构建链路、无 npm 依赖，单文件入口
`index.html`。核心循环：修炼攒修为 → 渡劫升境界 → 炼丹/炼体/战斗/灵田/五行分身 → 宗门与斗法
（单机+双机联机）→ 通关后仙界巡猎 → 转世轮回（遗泽/难度四档）。

## 目录结构

```
index.html        入口（脚本加载顺序固定，契约 §2 依赖铁律：data → core → systems → ui → boot）
core/core.js      核心存档/事件总线/结算循环/种子随机（mulberry32）/离线结算
core/sim.js       模拟重放器：30 天 greedy 策略跑全系统，与实机零漂移比对（门禁）
data/tables.js    全部数值表（改表 = 唯一允许的数值变更通道）
systems/*.js      24 个玩法系统（IIFE 模块：basin/market/cultivate/alchemy/combat/dufa/sect/
                  beast/reborn/wuxing/field/invasion/auto/…，托管 auto 必须最后加载）
ui/*.js           26 个 UI 模块（激活页 1Hz 重绘 + isActive 门控）
mini/mini.html    任务栏状态小窗（独立入口，不跑游戏逻辑）
css/            主样式（main.css）+ 美术层（art.css）
launch.py       exe 入口：pywebview 窗口 + 托盘 + 小窗 + PVP WS server（18925）
build.py        PyInstaller 打包脚本（强制项目 .venv，PATH 兜底直接拒绝）
qa/smoke.js     冒烟测试：360 段 / 3229 断言，逐段 try/catch 汇总（O5-C）
qa/check_res.py 资源完整性检查（58 项资源 / 59 / 50 / 16 口径）
qa/pw_*.js      playwright E2E 脚本（exe 实跑）
assets/         图标（icon.png 经 tools/make_ico.py 生成 icon.ico）
```

## 快速开始

### 开发运行（无 exe）

```bash
python -m http.server 8080
# 浏览器开 http://127.0.0.1:8080/index.html
```

### 建项目 venv（打包/测试唯一合法解释器）

```bash
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt pyinstaller
```

⚠️ **铁律**：打包与测试一律走项目 `.venv`。`build.py` 检测到非 venv 解释器直接退出——
教训（lingban 事件）：PATH 上 pyinstaller 与项目 Python 版本不一致时打包日志全绿，但产物 ABI
不匹配、组件静默不可用。venv Python 3.13.12 无 `os.expanduser`，新脚本用 `os.environ.get`。

### 打包 exe

```bash
# 先清残留进程（踩过 3 次打包前 Stop-Process）
powershell -Command "Stop-Process -Name ShenLianPen -ErrorAction SilentlyContinue"
.venv/Scripts/python build.py
# 产物 dist/ShenLianPen.exe
```

## 测试与验证栈（八层）

每次代码更改后按批次类型裁剪执行（playbook：`../deliverables/test-playbook-v1.md`）：

| 层 | 命令 | 说明 |
|---|---|---|
| L0 | `node --check <每个改动 js>` | 语法 |
| L1 | `node qa/smoke.js` | 360 段 3229 断言；尾部 `SMOKE OK` 且无 FAIL 段 |
| L2 | `node core/sim.js --days 30 --profile greedy` | 输出与基线快照 diff 必须为空（数值批必跑） |
| L3 | `.venv/Scripts/python qa/check_res.py` | 资源完整性 58/59/50/16 |
| L4 | `build.py` | 打包（先 Stop-Process） |
| L5 | exe 三步 | ①双进程拉起 ②curl 18923 全资源 200 + md5 对源码 ③playwright DOM + console 0 错 |
| L6 | `qa/pw_*.js` E2E | 联机批需双端对打；截图存 qa/ |
| L7 | 目检截图 | 遮罩小字验收必须 `qa/px_sample.py` 像素采样佐证 |

**零漂移红线**：新 `autoX()` 首行 `if (G.__sim) return null` + autoIsolate 补键；
auto.js ↔ sim.js 同算法必须同步改；斗法全入口=玩家动作，start 首行 G.__sim 守卫。
**SET_DEF 铁律**：经 `G.setSettings` 持久化的新设置键必须先注册 core.js `SET_DEF`，
未知键静默丢弃 = 功能假死。

## 存档与端口

- 存档：`%LOCALAPPDATA%\ShenLianPen`（WebView2 localStorage，`webview.start(private_mode=False,
  http_port=18923)` 双保险：固定 origin + storage_path 生效）。自动存档默认 30s，
  离线结算上限 12h（`consts.offlineCapMs`）。
- 端口 **18923**：pywebview 本地资源 HTTP 服务（固定端口保 origin 稳定）。
- 端口 **18925**：PVP 斗法 WS server（双机联机，launch.py 内置）。

## 开发约定（高频踩坑速查）

- 时间一律走 `G.now()`；随机走 `G.rngStream(seed+盐+x)`，各系统盐值见契约「变更记录」。
- 表值改动会连锁多断言 → 必 grep 全部派生断言；hpMax 类断言按公式动态算，禁硬编码。
- UI：长文本横幅用 `.df-banner`；`isActive` 门控必配 `ui:tab` 切回补绘成对出现。
- 结构签名不变只 update 高频值（slotSig）；`progress` 用 transition width。
- Win32 ctypes：argtypes/restype 逐一显式；托盘消息循环与建窗同线程。
- 定价 `buy = round(sell × 1.1)` 恒 ~9% 亏损，封死套利。

## 文档指针

| 文档 | 内容 |
|---|---|
| `../deliverables/game-tech-execution-plan-v1.md` | 技术契约（**逐版本明细全在「变更记录」**，权威文档） |
| `../deliverables/dufa-card-game-design-v0.2.md` | 斗法卡牌设计 |
| `../deliverables/optimization-analysis-v2.md` | 最新全局优化分析（v1.52 基线） |
| `../deliverables/test-playbook-v1.md` | 八层测试 playbook |
| `../深炼盆_放置游戏策划案_v0.1.md` | 初始策划案 |
