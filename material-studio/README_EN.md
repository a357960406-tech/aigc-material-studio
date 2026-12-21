# AIGC Material Studio

[Open the demo](https://a357960406-tech.github.io/aigc-material-studio/) · [简体中文](README.md)

Create product photos, lifestyle scenes and vertical videos for international marketing. Start from a product brief or a template, refine the composition or storyboard, then track the task in generation history. In the asset library you can download results, reuse settings and record which assets your team selected.

The public demo includes templates and sample tasks. It keeps changes in your browser and does not call paid generation services. Social cards show five-second category illustrations. The arrow on each card opens the original TikTok post.

## Local development

Run these commands from the `material-studio` directory with uv, Python 3.12 and Node.js 20.9 or later.

```bash
(cd backend && uv sync --locked --python 3.12)
(cd frontend && npm ci)
./scripts/dev.sh
```

Open [the studio](http://localhost:3000/). The API listens on port 8000. The macOS launcher in the repository root serves the production UI on port 3100.

Try a built-in example without credentials. To run a model, configure the provider under **模型设置**. Provider charges may apply. Keep keys in local configuration or environment variables.

## Development references

- [Frontend](frontend/README.md) · [Model configuration](docs/configuration.md) · [Studio routes](backend/api/routers/studio.py)
- [Workflow architecture](docs/architecture.md) · [Workflow API](docs/api.md) · [Scenario settings](docs/scenarios.md)
- [Static export](scripts/build_public_demo.py) · [Contributor guide](CONTRIBUTING.md) · [MIT License](LICENSE)
