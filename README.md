# AIGC 素材工厂

[在线体验 · 无需登录](https://a357960406-tech.github.io/aigc-material-studio/)

面向海外营销场景的本地创作工作台。可以从商品资料或模板开始，制作产品图、场景图和短视频，在生成历史里跟踪进度，并在素材库下载成品、记录采纳反馈。

## 公开演示

在「创作台」选择产品图、场景图或短视频，点击「体验案例」，即可查看商品资料、画面参数或短视频分镜。点击「加入演示素材库」可体验导入、查看任务结果和记录反馈。

站点内置 28 个模板、20 份素材和 2 条异常任务示例。访客的导入、方案与反馈只保存在当前浏览器。演示版提供文案和文件格式预检，真实模型生成、画面检查和实拍替换需使用本地版。

## 在 macOS 上运行

准备好 uv 和 Node.js 20.9 或更高版本。在仓库根目录执行以下命令。

```bash
(cd material-studio/backend && uv sync --locked --python 3.12)
(cd material-studio/frontend && npm ci)
./启动素材工厂.command
```

首次启动会构建前端。此后可双击 `启动素材工厂.command`，在浏览器中打开[创作台](http://127.0.0.1:3100/)。后端使用本机 8000 端口。保留启动窗口，按 Control + C 可停止该窗口启动的服务。

## 体验项目

1. 在创作台选择产品图、场景图或短视频，点击「体验案例」，使用内置素材完成一次导入。
2. 从「个人消息」或「生成历史」查看任务结果。通过校验的成品会自动进入素材库。
3. 如需调用生成模型，在「模型设置」中配置对应服务商的密钥。模型调用可能产生费用。

演示账号保存在当前浏览器，生成历史和素材库在本机共享。运行数据和本地密钥配置已排除在版本控制之外。画面检查依赖 macOS 的视觉识别能力。

## 构建静态演示站

完成依赖安装后，可在仓库根目录执行以下命令，将演示站导出到一个新目录。部署到域名根路径时，去掉 `--base /aigc-material-studio`。GitHub Pages 使用 `gh-pages` 分支根目录的构建产物。

```bash
material-studio/backend/.venv/bin/python material-studio/scripts/build_public_demo.py ./demo-site --base /aigc-material-studio
```

项目基于 [ShortFilm Agent](material-studio/README.md) 开发，保留了[底座许可证及署名](material-studio/LICENSE)。
