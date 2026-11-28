# 电梓播放器 Pro (Azusa Player Pro)

一款重新设计的第三方 **Bilibili 高音质后台音频播放器** Chrome MV3 扩展，解决传统扩展必须单开标签页、界面陈旧、切歌/导入慢以及音质受限等痛点。

---

## 核心特性

- **零标签页后台播放（MV3 Offscreen + Service Worker）**
  - 独立后台音频引擎驱动，支持 **Popup 迷你窗**、**浏览器侧边栏（Side Panel）** 与 **全屏工作台** 三端实时状态同步。
  - 关闭弹窗/标签页后音乐持续播放；Chrome 长时间暂停回收 Offscreen 后再次点击播放会自动恢复原曲目与进度。
- **最高音频质量与实时音效 DSP**
  - 基于 B 站 **WBI 签名** (`x/player/wbi/playurl`, `fnval=4048`) 获取最高音质流：在账号与片源支持时自动解锁 **Hi-Res FLAC（30251）**，否则优选 **192K AAC（30280）**，支持手动切换 `自动最高 / Hi-Res FLAC / 192K / 132K / 64K`。
  - 内置 Web Audio **5 段均衡器（60Hz / 230Hz / 910Hz / 3.6kHz / 14kHz + 5 套预设）** 与 **智能响度均衡（DynamicsCompressor）**，并具备 `crossOrigin` 异常自动降级直连兜底。
  - 支持下载真实音频容器（`.flac` / `.m4a`）。
- **现代交互与极速加载**
  - Tailwind CSS 深浅双色主题、专辑封面环境光晕、悬浮时间预览进度条、拖拽排序、行内重命名、定时关闭（15/30/45/60 分钟）。
  - 90 分钟 `playurl` 缓存 + 下一首后台预加载（`PRELOAD_NEXT`）+ CDN 多节点与重签自动容错。
  - 基于 `@tanstack/react-virtual` 虚拟滚动列表，千首曲库流畅不卡顿，支持一键去重与当前曲目定位。
- **智能搜歌与便捷导入**
  - 单一搜索框支持 **歌名 / UP 主关键词搜索**（`wbi/search/type`），以及自动识别完整视频链接、BV 号、`av` 号、`b23.tv` 短链、收藏夹 ID/链接、`season` / `series`（修复多页截断）。
  - 登录 B 站后可一键读取并导入 **我的 B 站收藏夹**；单 P 视频直接复用 `first_cid` 跳过额外请求。
  - 在 B 站页面/视频链接上右键即可“立即播放”或“添加到歌单”（内容脚本严格限定仅注入 `*.bilibili.com`）。
- **双源同步歌词**
  - 集成 **QQ 音乐 + 网易云音乐** 双源搜词，支持译文开关、时间偏移微调（`-0.5s / +0.5s`）、字号调节与点击歌词跳转。

---

## 全局快捷键（任意网页可用）

| 快捷键 | 功能 |
| :--- | :--- |
| `Alt + Shift + P` | 播放 / 暂停 |
| `Alt + Shift + ←` | 上一首 |
| `Alt + Shift + →` | 下一首 |
| `Alt + Shift + S` | 打开侧边栏播放器 |

*(可在 `chrome://extensions/shortcuts` 自定义按键)*

---

## 安装方法

### 方式一：直接安装 Release 免编译包（推荐）

1. 前往本仓库 [Releases](https://github.com/dissein/azusa-player-pro/releases) 页面下载 `azusa-player-pro-v3.0.0.zip` 并解压到一个固定文件夹（确保目录内直接包含 `manifest.json`）。
2. 在 Chrome 地址栏打开 `chrome://extensions/`，开启右上角 **开发者模式（Developer mode）**。
3. 点击 **加载已解压的扩展程序（Load unpacked）**，选择解压出来的文件夹即可使用。

### 方式二：从源码构建

需要 Node.js 18+：

```bash
npm install
npm run typecheck
npm test
npm run build
```

构建完成后，在 `chrome://extensions/` 加载生成的 `dist/` 目录即可。

---

## 从旧版电梓播放器迁移歌单

1. 在旧版 `azusa-player` 界面右上角点击 **导出歌单**，保存 `.json` 备份文件。
2. 打开 **电梓播放器 Pro** → 进入 **歌单管理** → 点击顶部 **导入** 图标，选择导出的 `.json` 文件。
3. 本扩展会自动兼容导入旧版 `MyFavList`、`FavList-*` 及 `LyricMappings` 歌词映射数据。

---

## 致谢

- 灵感源自开源项目 [kenmingwang/azusa-player](https://github.com/kenmingwang/azusa-player)。
- 本项目基于 MIT 协议开源，仅用于学习与个人听歌体验优化，音视频资源版权归原平台及创作者所有。
