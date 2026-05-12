# Bilibili 字幕提取 — 浏览器扩展

在 Bilibili 视频页面一键提取字幕，无需打开其他网站。支持多语言字幕、复制全文、下载 TXT / SRT。

## 功能特性

- 在 Bilibili 视频页面右侧显示悬浮按钮，点击展开字幕侧边面板
- 带时间戳的字幕列表，点击任意字幕行可跳转至对应视频时间点
- 多语言字幕轨道切换（视频有多轨时）
- 一键复制全文纯文本
- 下载 TXT 纯文本 / SRT 字幕文件
- Shadow DOM 隔离样式，不影响 Bilibili 页面

## 安装方式

### 方法一：直接加载源码（推荐开发调试用）

1. 克隆或下载本项目
2. 打开 Chrome：地址栏输入 `chrome://extensions`（Edge 用 `edge://extensions`）
3. 开启右上角的 **开发者模式**
4. 点击 **加载已解压的扩展程序**，选择 `artifacts/bilibili-transcript-ext/` 目录

### 方法二：使用打包 ZIP 文件

先运行打包脚本生成 ZIP：

```bash
cd artifacts/bilibili-transcript-ext
chmod +x build.sh
./build.sh
```

然后：

1. 打开 `chrome://extensions`，开启 **开发者模式**
2. 将生成的 `bilibili-transcript-ext.zip` 拖拽到扩展页面

> **注意**：Chrome 从 v73 起限制直接拖入 ZIP 安装第三方扩展。推荐使用"加载已解压"方式。

## 使用说明

1. 安装完成后，访问任意 Bilibili 视频页面（`https://www.bilibili.com/video/BVxxx`）
2. 页面右侧会出现一个粉色圆形按钮（字幕图标）
3. 点击按钮，侧边面板从右侧滑入，自动加载字幕
4. 点击字幕行可让视频跳转至该时间点
5. 使用顶部按钮复制全文或下载 TXT / SRT 文件
6. 再次点击悬浮按钮或面板内的关闭按钮可收起面板

## 目录结构

```
bilibili-transcript-ext/
├── manifest.json     # Chrome Manifest V3 配置
├── background.js     # Service Worker：代理 Bilibili API 请求
├── content.js        # Content Script：注入悬浮按钮和字幕面板
├── icons/            # 扩展图标（由 build.sh 生成）
│   ├── icon-16.png
│   ├── icon-48.png
│   └── icon-128.png
├── build.sh          # 打包脚本
└── README.md         # 本文件
```

## 技术说明

- **Manifest V3**：符合最新 Chrome 扩展规范
- **Background Service Worker**（`background.js`）：负责向 Bilibili API 发送携带正确 `Referer` 和 `Origin` 头的请求，绕过 Content Script 的跨域限制
- **Shadow DOM**：字幕面板样式完全隔离，不与 Bilibili 页面 CSS 冲突
- **SPA 导航感知**：监听页面标题变化，在 Bilibili 单页跳转后自动刷新字幕数据
