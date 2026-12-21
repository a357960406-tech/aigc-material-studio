# AIGC 素材工厂

[在线体验](https://a357960406-tech.github.io/aigc-material-studio/) · [安装与使用](../README.md) · [English](README_EN.md)

创作台把商品资料、模板、生成任务和素材反馈放在同一个工作台。可以直接体验内置案例，也可以在本地配置模型，制作海外营销素材。

| 创作类型 | 可以调整的内容 |
| --- | --- |
| 产品图 | 商品背景、拍摄视角、画幅与材质细节 |
| 场景图 | 商品摆放、使用环境与画面构图 |
| 短视频 | 竖屏分镜、镜头运动、首帧与实拍素材 |

在「生成历史」中查看任务进度和校验结果。通过校验的作品会进入「素材库」，可下载成品、记录采纳情况或复用参数。

## 快速开始

在本目录使用 uv、Python 3.12 和 Node.js 20.9 或更高版本安装依赖。

```bash
(cd backend && uv sync --locked --python 3.12)
(cd frontend && npm ci)
./scripts/dev.sh
```

访问[开发版创作台](http://localhost:3000/)。后端默认监听 8000 端口。使用 macOS 启动脚本时，前端地址为 [127.0.0.1:3100](http://127.0.0.1:3100/)。

「体验案例」无需密钥。真实生成使用「模型设置」里选择的服务商，可能产生费用。密钥只保存在本地配置或环境变量中。请勿把配置文件、运行数据或个人素材提交到仓库。

## 代码与文档

| 位置 | 用途 |
| --- | --- |
| [frontend/app](frontend/app) | 创作台、模板预览、生成历史、素材库与消息提醒 |
| [backend/api/routers/studio.py](backend/api/routers/studio.py) | 创作台接口 |
| [backend/api/services](backend/api/services) | 商品资料、方案、视频和素材处理 |
| [backend/templates/studio.json](backend/templates/studio.json) | 内置模板与案例清单 |
| [scripts/build_public_demo.py](scripts/build_public_demo.py) | 导出带内置数据的静态演示站 |

- [前端运行与构建](frontend/README.md) · [模型配置](docs/configuration.md) · [场景与模型管理](docs/extending.md)
- [工作流架构](docs/architecture.md) · [工作流 API](docs/api.md) · [场景配置](docs/scenarios.md) · [场景示例](docs/examples.md)
- [会话格式](docs/session_format.md) · [Agent 集成](integrations/agent-skill/README.md) · [贡献指南](CONTRIBUTING.md) · [MIT License](LICENSE)

## 本地验证

```bash
(cd backend && uv run --extra dev pytest)
(cd frontend && npx tsc --noEmit && npm run build -- --webpack)
```
