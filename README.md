# ISLAND DROP

> **Drop in. Gear up. Survive.**
> 一款受 PUBG 启发、可直接在浏览器里游玩的单人第一人称战术竞技 Demo。

[![Play now](https://img.shields.io/badge/▶_PLAY_NOW-ISLAND_DROP-f4b83f?style=for-the-badge&labelColor=0a0d0e)](https://3538256224-max.github.io/island-drop/)

**一键游玩：<https://3538256224-max.github.io/island-drop/>**

> 推荐桌面版 Chrome / Edge / Firefox，需要键盘、鼠标与 WebGL。手机或平板会提示使用桌面设备。

![ISLAND DROP gameplay](assets/preview.jpg)

| Main menu | Parachute drop |
| :---: | :---: |
| ![ISLAND DROP main menu](assets/menu.jpg) | ![Parachute drop over the island](assets/drop.jpg) |

## 这是什么？

从运输机上跳下、落到一座程序化生成的孤岛，在 5 个建筑群之间周旋，用 M416 或 Kar98k 对抗 12 名 AI 敌人，并躲开不断缩小的蓝色毒圈——活到最后一个。

整个项目只用 **HTML + CSS + JavaScript** 和 **Three.js** 写成。地形、树木、建筑、武器、角色、天空、水面、地图和音效全部由代码实时生成，不依赖外部模型、贴图或音频文件。

### 已经实现

- 🪂 **空降开局**：自由转向的跳伞、落地镜头震动与提示。
- 🏃 **第一人称移动**：WASD、冲刺、跳跃、蹲伏、游泳、地形与建筑碰撞。
- 🔫 **两把武器**：M416 全自动步枪 + Kar98k 栓动狙击枪；弹匣、备弹、换弹、切枪、后坐力、扩散、开镜。
- 🎯 **命中判定**：爆头 / 身体 / 腿部不同伤害，弹道曳光、弹着粒子、命中反馈。
- 🤖 **12 名 AI 敌人**：巡逻、发现、追击、横移、射击、受击反馈、血条、死亡倒地。
- 🟦 **缩圈系统**：4 个阶段、随机安全区、圈外持续伤害、小地图与大地图实时显示。
- 🧭 **完整 HUD**：存活/击杀、指南针、小地图、血量/护甲、弹药、弹匣、治疗进度、击杀信息。
- 🗺️ **战术地图**：M 打开大地图，显示安全区、下一圈、建筑群、空投点与近距离敌人。
- 🎧 **程序化音效**：WebAudio 合成枪声、脚步、换弹、命中、警报、风声环境音。
- 🏆 **胜负结算**：大吉大利今晚吃鸡 / 淘汰结算、数据统计、重新开局。
- ⚙️ **设置**：鼠标灵敏度滑块 + 本地保存；N 静音。

## 操作方式

| 按键 | 动作 |
| --- | --- |
| `W A S D` | 移动 / 跳伞转向 |
| 鼠标 | 观察 |
| `Shift` | 冲刺 |
| `Space` | 跳跃 |
| `C` | 蹲伏（按住） |
| `鼠标左键` | 射击 |
| `鼠标右键` | 瞄准 / 开镜 |
| `R` | 换弹 |
| `1` / `2` | 切换 M416 / Kar98k |
| `H` | 使用急救包 |
| `M` | 打开 / 关闭战术地图 |
| `N` | 静音 / 恢复声音 |
| `Esc` | 暂停 |

**目标：** 消灭所有 12 名敌人。圈外会持续掉血，注意安全区倒计时。

## 本地运行

项目是纯静态站点，不需要构建。

```bash
# 方式一：Python
python -m http.server 5500

# 方式二：Node.js 18+
npm start

# 方式三：任意静态服务器
npx serve .
```

打开 <http://127.0.0.1:5500>。

> 不能直接双击 `index.html`，因为 ES Module 需要通过 HTTP(S) 加载。

## 技术细节

- **Three.js r160**（已本地打包到 `vendor/`，无 CDN 依赖）
- 程序化地形高度场 + 顶点着色 + 光照/阴影
- 实例化树木 / 岩石 / 草丛
- 自定义第一人称控制器、AABB 碰撞、射线命中、简化 AI 状态机
- Canvas 生成的小地图 / 大地图
- WebAudio 实时合成的音效
- 本地字体：Rajdhani + Barlow Condensed（SIL OFL）

### 目录结构

```
index.html          # 页面、菜单、HUD、结算界面
css/style.css       # 全部 UI 样式
js/game.js          # 主循环、玩家、武器、命中、缩圈、HUD
js/world.js         # 地形、水面、天空、建筑、树木、地图纹理
js/bots.js          # AI 敌人模型与行为
js/audio.js         # WebAudio 音效合成
vendor/             # Three.js 与许可证
assets/             # 字体、预览图、许可证
serve.mjs           # 本地静态服务器
```

## 已知限制 / 说明

- 这是**单人离线 Demo**，没有联机、账号、匹配或真实服务器。
- 没有拾取/背包系统；为了 Demo 的节奏，开局即携带两把武器与急救包。
- 移动端暂未提供触屏摇杆，建议桌面游玩。
- 低端集显建议使用 1280×720 窗口；渲染分辨率会自动限制在 1.8x DPR 以内。

## 免责声明

这是一个**非商业、粉丝自制**的玩法原型，灵感来自 PUBG 的大逃杀玩法，**与 PUBG Corporation / Krafton 没有任何关联**，也未使用其美术、音频或代码资源。项目中的地图、模型、音效与 UI 均由本项目生成。

## License

代码以 [MIT](LICENSE) 授权。第三方依赖与字体许可见 [NOTICE.md](NOTICE.md)。
