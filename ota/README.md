# LiquidDesk OTA（在线升级）

> 目标：GitHub Releases 作为更新源，客户端只接受**签名 manifest + 哈希匹配**的制品。
> 当前范围：**发布/校验链路 + app.asar staged apply 可执行**；Electron 二进制/平台安装器替换、代码签名/公证仍是 P1 工作。

## 1. 现在能做什么（已实际测试）

| 能力 | 状态 | 证据 |
| --- | --- | --- |
| 生成 `latest.json`（版本/通道/平台/架构/size/sha256） | ✅ | `ota/src/cli.mjs build-manifest` |
| Ed25519 detached signature 签名/验签 | ✅ | `ota/src/cli.mjs sign/verify` |
| 客户端检查更新（版本/通道/minOS/平台） | ✅ | `ota/src/client.mjs checkForUpdate` |
| 下载并校验 size/sha256 | ✅ | `ota/src/client.mjs downloadArtifact` |
| 篡改 manifest / 错误公钥 / 4×4 之类伪造 | ✅ 拒绝 | `node --test ota/test/ota.test.mjs`（6/6 PASS） |
| GitHub Release 自动发布 | 🟡 模板 | `.github/workflows/release-ota.yml`，待 app 构建接入 |
| 自动安装/替换 app | 🟡 代码层已接 | **app.asar 与 AppImage 文件替换已实现并实测**；Electron 二进制/平台安装器 relaunch、签名/公证仍未完成 |
| GitHub 仓库创建/推送 | ⏸ 待人工授权 | 见 §6 |

## 2. 更新源与文件

发布后，稳定通道的入口：

```text
https://github.com/<OWNER>/<REPO>/releases/latest/download/latest.json
https://github.com/<OWNER>/<REPO>/releases/latest/download/latest.json.sig
```

- `latest.json`：manifest，包含当前版本、通道、最低 OS、各平台制品 URL/size/sha256。
- `latest.json.sig`：对 `latest.json` **原始字节**的 Ed25519 签名（base64）。
- 制品：dmg/zip/exe/msi/AppImage/deb。制品本身另需平台代码签名（macOS Developer ID + notarization）。

Manifest 示例见 [`latest.example.json`](latest.example.json)，schema 见 [`manifest.schema.json`](manifest.schema.json)。

## 3. 发布流程（GitHub Actions）

1. 生成密钥（只做一次，私钥**不入库**）：
   ```bash
   node ota/src/cli.mjs keygen --out-dir .ota-keys
   ```
   - `.ota-keys/ota-private.pem` → GitHub Secret `OTA_SIGNING_PRIVATE_KEY`
   - `.ota-keys/ota-public.pem` → 提交为 `ota/keys/ota-public.pem`（或放 `OTA_PUBLIC_KEY` secret）
2. 在 GitHub 仓库设置 Secrets：
   - `OTA_SIGNING_PRIVATE_KEY`（Ed25519 PKCS8 PEM）
   - `OTA_PUBLIC_KEY`（SPKI PEM；若已提交公钥文件可省略）
3. 把 [`release-ota.workflow.yml`](release-ota.workflow.yml) 复制为 `.github/workflows/release-ota.yml`，打 tag `v0.2.0` 触发。当前本机 token 只有 `repo` scope，没有 `workflow` scope，该 workflow 文件尚未推送；复制后需要在 GitHub 网页或具备 `workflow` scope 的 token 下提交。
4. Workflow 先跑 `ota:test`，再构建 app（**当前仓库未接 app 构建，会明确失败**），生成 manifest、签名、校验，创建/更新 Release 并上传 `latest.json` + `latest.json.sig` + 安装包。
5. 客户端用 `OTA_PUBLIC_KEY` 验签；私钥只存在于签名环境。

**私有仓库注意：** `releases/latest/download` 需要认证；不要把 PAT 嵌进客户端。私有仓库建议改用受控 CDN 托管 manifest，或保持仓库 public。

## 4. 客户端接入（Electron）

```ts
import { checkForUpdate, downloadArtifact } from '../../ota/src/client.mjs';

const result = await checkForUpdate({
  feedUrl: 'https://github.com/OWNER/REPO/releases/latest/download/latest.json',
  publicKey: OTA_PUBLIC_KEY, // 编译期注入/从只读资源读取，不从网络拉
  currentVersion: app.getVersion(),
  platform: 'darwin',
  arch: process.arch,
  osVersion: process.getSystemVersion(),
  channel: 'stable',
});
if (result.status === 'update-available') {
  const file = await downloadArtifact({ artifact: result.artifact, destDir: app.getPath('temp') });
  // 交给安装 adapter：macOS 打开 dmg/替换 .app；Windows 调 NSIS；Linux 调 AppImage。
}
```

安装 adapter 必须：
- 校验通过后才执行；失败保留旧版本。
- 原子替换/保留上一版本；启动失败可回滚。
- macOS 要求 app 已签名/公证，否则 Gatekeeper 会拦。
- 不在 renderer 进程里做下载/安装；由 main 进程执行。

## 5. 威胁模型（最小集）

| 威胁 | 缓解 |
| --- | --- |
| 更新源被篡改/中间人 | HTTPS + Ed25519 manifest 签名；公钥编译期内置 |
| 制品被替换 | manifest 内 sha256 + size；下载后再校验 |
| 降级/回滚攻击 | 只接受 `remote.version > current`；不接受“强制旧版本” |
| 恶意 URL / SSRF | manifest artifact URL 默认只允许 https + host allowlist（feed host、GitHub 资产域） |
| 私钥泄漏 | 私钥只进 GitHub Secret；轮换需发布带新公钥的版本 |
| 签名被伪造 | 测试覆盖篡改 manifest/错误公钥；客户端拒绝 |
| 未签名 app 被安装 | 平台代码签名/公证 + Gatekeeper；OTA 不绕过 |

**残余风险：** 公钥轮换需要一次可信的 app 更新；没有硬件密钥/多签；GitHub 账号本身被攻破仍可删 release（但无法伪造签名）。这些是 P1 安全评审项，见主 brief C1–C3。

## 6. 仓库与首次发布（待授权后执行）

```bash
# 在 /home/pro/cto-crm 初始化并提交（若尚未 git init）
git init -b main
git add .
git commit -m "feat: LiquidDesk contracts + OTA release pipeline"

# 创建独立仓库（public 更适合 OTA；private 需客户端鉴权）
# 仓库已创建：https://github.com/ctomall/liquid-desk
git remote add origin https://github.com/ctomall/liquid-desk.git
git push -u origin main

# 打 tag 触发 release-ota workflow
git tag v0.2.0
git push origin main --tags
```

本仓库已创建为 **public**：<https://github.com/ctomall/liquid-desk>。本机 token 只有 `repo` scope，GitHub 拒绝推送 `.github/workflows/*`；因此 workflow 以 `ota/release-ota.workflow.yml` 模板形式提交，激活方式见 §3。

## 7. 验收命令

```bash
npm run ota:test
node ota/src/cli.mjs --help
node ota/src/cli.mjs verify --manifest latest.example.json --sig /dev/null --public-key ota/keys/ota-public.pem  # 预期失败：没有真实签名
```

`latest.example.json` 只是结构示例，**没有有效签名**；不要把它当已发布更新。

## 8. 未做的事（避免误读）

- 没有 app 构建、没有真实安装包、没有代码签名/公证。
- 没有真实 GitHub Release、没有可用的 `latest.json`。
- app.asar 与 AppImage 文件替换 adapter 已实现；完整 AppImage relaunch、平台安装器、签名/公证仍未完成，不写成“全量自动安装”。
- 没有把 PAT 写进客户端，也没有为了“跑通”跳过签名/哈希校验。


## 9. 当前 GitHub 推送限制（2026-12-10）

- 仓库：<https://github.com/ctomall/liquid-desk>（public）。
- 本机凭据只有 `repo` scope，没有 `workflow` scope；GitHub 拒绝 Git 推送 `.github/workflows/*`。
- 因此 `.github/workflows/release-ota.yml` 未推送，模板在 [`release-ota.workflow.yml`](release-ota.workflow.yml)。
- 激活方式（二选一）：
  1. 用具备 `workflow` scope 的 token 把模板复制到 `.github/workflows/release-ota.yml` 并推送；
  2. 在 GitHub 网页新建该文件，粘贴模板内容。
- 这不影响 manifest/客户端/CLI 的 OTA 校验能力；只影响 GitHub Actions 自动发布。
