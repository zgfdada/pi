# Pi Roam 自定义适配 / Custom integrations

此分支基于 earendil-works/pi 的 MIT 源码。独立维护 Windows 文件夹选择、OpenAI 专项 MCP、实时语音插件；不包含安装包、用户数据、密钥或账户信息。当前适配基准为 Pi Roam 1.10.0 Windows Alpha build 202612211633，源文件与上游 main 的原始 blob 一致（location-page.tsx: 5141f46429cd0ee12f5bf66a379be16a6afb8968；server.ts: 5a3e87ad2d324898e037ed8e916a24845c98118f）。分支不代表官方发布。

## Current Windows stable build: 1.12.0 (202612251826)

- Upstream release commit `145f6b3a1f9239e82e587ad60a17290227ae1b55` is the new base. The 1.12 source was merged file-by-file against the exact 1.10 release and the deployed custom source; the release source blobs match the upstream commit. The previous branch remains a merge parent.
- The complete, independently tested release overlay is `patches/windows-1.12.0-custom.patch`, relative to the installed `@earendil-works/pi-roam` package root (`git apply --check`, then `git apply`). It replaces the sequence of 1.10-specific overlays only for this build. The fork contains the merged runtime source; the overlay also carries the standalone Node regression fixtures.
- Resolve `__PI_LOCAL_DEVICE_ID__`, `__HERMES_SPECIAL_SERVER_ID__` and `__HERMES_PROVIDER_UUID__` with the existing local resolver scripts before deploying, and materialize the provider ID in the context-default plugin. Keep actual IDs, configs, keys and state outside Git. Existing provider and MCP identities are retained; to change only the model provider display name, use the Global Settings provider item's Rename action.
- The v2 provider contract retains native model-specific `thinkingLevels`; pricing tier data and the custom per-conversation context budget stay separate. The new native total-spend figure is preserved. After switching builds, refresh the browser: an already-loaded v1 page reconnects with the obsolete model-contract version and will incorrectly show an empty model picker until reloaded.
- Verification: 27 pure regression cases, 3 background shell checks, 20 voice checks, 22 adapter checks, real-engine boundaries at 128K, economic 272K (222848), 512K, 1M and model maximum, clean plugin startup, actual browser model picker, context budget, native folder entry, voice settings, inline media and home recent sessions. No real microphone recording or paid model test was performed during this upgrade.
- Back up state/config and the previous launcher before switching the production build. Preserve the old installation for rollback. Windows SSH hosts remain unsupported upstream.

## 功能

- Windows 原生文件夹选择：共用 sessions/location-page 页面添加 Windows Explorer 文件夹对话框，支持新建目录、默认目录继承、中文路径回填和取消。原有浏览器内目录选择保留。仅本机 Windows、已登录 owner、This device 且具有 Use 权限显示；服务端 owner 检查，固定命令，不增加监听端口。
- 专项 MCP v1.2.0：图片生成/编辑、语音合成、语音识别、音频理解/对话、分类、向量、审核、模型列表；慢任务异步轮询与取消，不自动重试付费请求，输入限定于项目 inputs/outputs。
- 实时语音 v0.3.0：左键麦克风开始/停止；口述逐段写入真实输入框，持续安静10秒后原生 composer 自动提交，右键绿/灰切换自动朗读（默认开启）；没有独立通话面板或手动转写。新会话根据所选目录、模型、隐私正常创建，已有会话直接绑定，Agent 自动调用 MCP；回复文本保留在原会话，按需朗读。
- 模型示例仅提供已配置的 28 个聊天模型元数据，不承诺所有模型可调用（以账户实际可用性为准）。

## 本地接入

1. 使用官方 Windows Pi Roam 安装包。确认 pi-roam status、pi-roam config check，备份配置及源文件。Windows 原生选择器是内置 sessions 源码补丁：见本分支对 apps/roam/plugins/sessions/ 的四文件改动。仅当旧源文件与基准一致时才同步这四个文件到安装包的同名路径，并执行 pi-roam apply；内置模块的新远程契约可能需要在确认无活跃 worker 后执行 pi-roam restart，再刷新浏览器验证实际入口（本地实测 apply 返回成功但直到 restart 后入口才出现）。如果源码不同，先根据差异重新适配、隔离测试，再部署，不能直接覆盖整个目录。
2. 保留现有模型和 MCP 配置，按 models.example.json 和 mcp.example.json 合并所需项，替换路径部分。不要提交实际配置。设置进程环境 OPENAI_API_KEY（官方配置格式为 $OPENAI_API_KEY）；Windows DPAPI 老部署也可使用 PI_ROAM_OPENAI_DPAPI_FILE 指明当前 Windows 用户加密的密钥文件，原部署默认本地 Pi credentials/hermes-openai.dpapi。不要把明文 key 写进仓库、启动参数或日志。
3. 将 voice-plugin/ 放入 Pi 自己的 plugins 目录，确保 Pi 能解析官方插件 API。v0.3.0 需要本分支的 coding/start-composer.tsx 与 transcript/contract.web.ts、composer-buttons.tsx、composer.tsx 的窄补丁。Windows 1.10.0 build 202612211633 可在备份包目录后先用 patches/windows-1.10.0-voice-composer.patch 执行 git apply --check -p3，再 git apply -p3；其他版本在对应源码上重新合并，禁止直接覆盖不匹配的上游文件。默认 Pi 可使用 pi-roam paths 找到路径，运行 pi-roam apply；在无活跃会话时按需要重启。
4. 将 special-adapter/ 放在自己的工作目录，优先使用 Pi bundled Node 和 ws；使用独立 Node 时在适配器目录运行 npm install --ignore-scripts。合并 MCP 示例后 pi-roam config check。普通聊天不经过该 MCP，付费生成工具只在用户实际需要时调用。
5. 开启新的会话后检查 MCP 工具列表、语音按钮、默认路径；使用测试文件和隔离 Pi 验证。不要在现有用户会话里运行测试，也不要自动产生付费 API 调用。

## 测试与更新

- 在 special-adapter 下运行 node --test adapter.test.mjs credential.test.mjs；在 voice-plugin 下运行 node --test voice-service.test.mjs agent-turn.test.mjs session-handoff.test.mjs silence-gate.test.mjs credential.test.mjs。全部用模拟 API，避免费用。实际部署验证包括原生对话框、中文子目录回填、默认工作位置刷新持久化、取消不修改、语音转写与当前会话回复。
- 保持 fork 的 main 与 upstream/main 对齐，定制提交留在 custom/windows-hermes。上游更新时先 git fetch upstream，在独立测试分支 merge upstream/main，检查冲突和插件 API/模型变化，再跑测试并通过验收后更新实际安装。
- 不自动推送上游、不自动发 PR、不自动修改生产服务。不上传 token、个人模型配置、数据库、录音、生成文件、测试会话或用户文件。
- apply-native-folder.ps1 是守护式安装脚本：传入官方 npm 包目录，先使用 -WhatIf 检查；只在基准哈希完全匹配时备份并复制四个文件。已应用时不重复写入，上游变更或部分改动时拒绝覆盖。脚本本身不重启服务，完成后在无活跃 worker 时运行 pi-roam apply。

## Context-budget overlay (Windows 1.10.0)

- `patches/windows-1.10.0-context-budget.patch` is the tested release-specific overlay, not a blind replacement of newer upstream source. Apply it against the exact release tree (`git apply --check` first). Rebase the changes on newer upstream versions and test separately.
- `context-budget/` contains the worker defaults, local provider-ID resolver, guarded metadata migration, official model evidence and engine boundary test. Provider IDs must be resolved locally and replaced in both template files; never commit the materialized instance ID or API credentials.
- The footer, meter and remaining-token count follow the selected nominal budget. The popover separately reports the model's total window and effective compaction threshold; for verified long-priced models the 272K economy preset starts background compaction above 222,848 tokens, 512K above 512,000, 1M above 889,232, and maximum blocking above 922,000. These are preparation thresholds, not guarantees on an individual API call.
- Unit tests: `node --experimental-strip-types --test apps/roam/plugins/transcript/context-budget.test.ts`. Installed engine boundary test: `node --experimental-strip-types contrib/pi-roam-custom/context-budget/verify-engine.mjs <pi-durable/dist/harness directory> <patched context-budget.ts>`. This tests the real engine policy resolver and exact threshold function with synthetic token counts and an eligible cut, not paid API requests.
## Generated artifacts and recent sessions (Windows 1.10.0)

- `patches/windows-1.10.0-artifacts.patch`: inline raster images and browser-native audio/video controls, without redundant filename hyperlinks; left-click open/play and right-click reveal directly in Windows Explorer, selecting the file. The native action is owner-only, local Windows only, and checks Files permission before invoking the fixed Windows Shell API. The existing file download route remains unchanged. Prior artifacts stay at their original locations.
- `special-adapter` v1.3.0 + MCP worker overlay must be deployed together: the worker derives the current conversation's actual Windows location and supplies the private output scope **after** tool input validation. The adapter creates `download` there, refuses missing scope/remote-machine routing, rejects a download junction resolving outside the working folder, and persists the scope with the durable job. Home-only sessions use an isolated Pi scratch subdirectory. Existing source/project files are not moved. General deliverables receive a scoped prompt; code/project edits remain at their appropriate source paths.
- Before installing the MCP worker patch, run `node resolve-artifact-ids.mjs <Pi state directory>` locally and materialize `__PI_LOCAL_DEVICE_ID__` and `__HERMES_SPECIAL_SERVER_ID__` in `plugins/mcp/artifact-routing.ts`. Never publish resolved identifiers. Do not deploy the updated adapter alone.
- `patches/windows-1.10.0-recent-sessions.patch`: Home shows up to 10 accessible, nonarchived sessions, ordered by max shared activity and private per-reader opening time. Opening a session does not create shared activity. The links use Pi's native Coding route.
- Tests: release-patch fixture applying exactly; `node --experimental-strip-types --test plugins/files/artifact-policy.test.ts plugins/mcp/artifact-routing.test.ts plugins/home/recent-rank.test.ts`; adapter mocks and credentials tests via `node --test` in `special-adapter`. The deployed UI was checked using an existing generated image (inline rendering without redundant links, click/open, right-click native Windows Explorer selection) and the existing actual session (homepage link and opened-time refresh). No new paid media request was made for testing.


## Media reliability, Mandarin dictation and background commands (Windows 1.10.0)

- Apply `patches/windows-1.10.0-media-reliability.patch` **after** the original artifacts patch (with the same placeholder IDs, then resolve IDs locally). Local media Markdown links such as `file:///C:/work/download/speech.wav` remain inert and are routed through the existing permission-checked artifact cards. Audio and video have real responsive control widths; right-click uses the existing native owner-only Explorer handler.
- Adapter v1.4.0 exposes `create_narrated_video` and `compose_video`. These create actual local H.264/AAC MP4 files (silent plus narrated) from an image with camera zoom or an existing clip. They are **not** generative face animation/lip-sync, and never pretend to be a cloud video model. The first tool synthesizes narration once; if the local encoder fails, it preserves the WAV and reports this partial outcome. In the adapter directory install the optional encoder with `python -m pip install --target local-deps imageio-ffmpeg==0.6.0` on Windows x64, or set `PI_ROAM_FFMPEG` to an absolute path of a trusted installed FFmpeg executable. Do not commit the binary/dependency folder.
- Voice v0.3.1 adds Mandarin language guidance, verbatim Simplified Chinese transcription, common technical vocabulary, and a longer speech segmentation window while retaining the 10-second auto-send and current-session behavior.
- `patches/windows-1.10.0-background-terminal.patch` gives Agent a backend PowerShell tool using the host coding-tool schema and execution environment, checking the same command switch and grant as bash; Agent terminal calls no longer automatically open a pane or standalone card. User-operated terminals remain accessible.
- Verification: run the adapter tests including `video-compose.test.mjs` with FFmpeg configured, the voice-plugin suite, the Markdown artifact-link test, and `node --test background-command.test.mjs` with `PI_ROAM_PLUGIN_ROOT` pointing to the patched release plugins directory. Verify the live Pi plugin list after rollout and check the actual conversation view.

- Voice v0.3.2 adds per-browser explicit input-device selection and a local WebRTC input level / outgoing-data indicator. It uses the already-authorized capture stream only, does not record or persist audio, and disables double browser DSP for named virtual audio devices (e.g. VB-CABLE/CrossDesk). The device selection is stored locally in the browser, never in the repository. Test with node --test voice-plugin/mic-input.test.mjs.
