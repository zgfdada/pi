# Pi Roam 上下文预算候选（v1.10.0）

## 文件和安装要求

- `plugins/transcript`：context-budget.ts、context-budget-control.tsx、figures.tsx、session-composer.tsx。
- `plugins/providers`：contract.ts、model-definitions.ts、catalog-models.ts，透传模型 cost.tiers 的实际阈值与费率。
- `zt.context-budget-default`：独立 worker 插件，贡献 HarnessSettings 默认 modelOverrides。
- `resolve-provider-id.mjs`：只读查目标 Pi 服务 SQLite，返回唯一实际 provider UUID。所有源码保留占位符，不提交个人 Pi UUID。

先备份目标安装及 models.json，再刷新已核验的15个 Hermes 模型元数据（13个由272000修正为1050000，另2个原已1050000）。在部署副本的 transcript/context-budget.ts 与 zt.context-budget-default/policy.ts 中同时替换 __HERMES_PROVIDER_UUID__；以 resolve-provider-id.mjs 对同一个 Pi 得到的UUID为准。插件目录复制到目标 Pi state/plugins/zt.context-budget-default。必须同时完成真实模型元数据、UI与worker策略，避免经济档显示与后台不一致。官方 CLI apply 或重启后确认插件为 on；通过 pi.debug 的会话信息→运行设置验证 modelOverrides 使用实际 provider ID。若首次创建 Pi，需先启动让 models.json 注册 provider 后，再读取UUID、停止、生成部署文件和重启。

Windows plugin check 的目录 symlink 会因权限返回 EPERM；直接放入目标 state/plugins 并重启的方式已独立验证可加载。

## 语义

名义档128K/272K/512K/1M/模型最大，动态隐藏大于或等于真实窗口的固定项。已核验15个 Hermes 长价模型默认272K经济档，后台自动压缩目标222,848，reserve=128,000，阻塞压缩阈值922,000。1M名义档目标889,232，模型最大显式会话策略目标922,000。272K档清除会话模型override恢复worker经济默认，其他模型的策略不动。压缩不保证实际输入硬限，特别是无可压缩历史时。旧聊天保留。128K输出预留提高了摘要允许maxTokens上限至102.4K（默认旧上限约13K），不等于必然消耗，摘要仍可能产生费用。

加价徽标以每个模型真实cost.tiers中的inputTokensAbove和价格倍率为准；选择档位本身不收费。已观测当前上下文超过阈值时另外提示，并不代表已发生收费。

## 验证

- 11/11 Node单测通过。
- 独立真实UI模拟模型：1.05M、272K价格分界；400K、200K价格分界；128K无tier。
- Debug worker运行设置确认UUID正确且经济policy命中；服务器会话设置确认最大持久化、刷新复现、返回经济时 compaction null。
- 所有模拟请求只访问localhost:1，无有效API key，费用0。
- 自动测试8896已停；8897人工验收独立状态，不与正式Pi或自动测试数据共享。
