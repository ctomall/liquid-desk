# 桌面打包 / 签名 / OTA

> 目标：把 Electron 壳变成可分发制品，并把签名更新链路接上。
> **当前环境是 Linux 无 Apple 证书、无公证账号，因此签名/公证不能在这里执行，不能声称完成。**

## 1. 已执行：Linux 打包

```bash
npm run desktop:package
# electron-packager apps/desktop LiquidDesk --platform=linux --arch=x64 \
#   --electron-version=45.7.0 --out=dist/desktop --overwrite --asar
```

产物：

- unpacked：`dist/desktop/LiquidDesk-linux-x64/`，约 275MB，主程序 `LiquidDesk`。
- **AppImage**：`dist/desktop-appimage/LiquidDesk-0.2.1-x86_64.AppImage`，约 120MB；`npm run desktop:appimage`。
- AppImage 已在 Xvfb 中以 `APPIMAGE_EXTRACT_AND_RUN=1` 启动、CDP 接管、登录控制台并截图（1440×900，0 页面错误）。

Electron 启动仍需身份服务：

```bash
node services/identity/src/cli.mjs serve --port 4310 --db liquid_desk_identity
CONSOLE_URL=http://127.0.0.1:4310/console/ dist/desktop/LiquidDesk-linux-x64/LiquidDesk
```

## 2. macOS 签名 + 公证（未执行）

前置：Apple Developer ID Application 证书、Team ID、notarytool 凭据。

```bash
# 1) 打包（在 macOS 上）
npx electron-packager apps/desktop LiquidDesk --platform=darwin --arch=arm64 \
  --electron-version=45.7.0 --out=dist/desktop --overwrite --asar \
  --osx-sign.identity="Developer ID Application: <TEAM>" \
  --osx-sign.hardened-runtime --osx-sign.entitlements=build/entitlements.mac.plist

# 2) 公证
ditto -c -k --keepParent dist/desktop/LiquidDesk-darwin-arm64/LiquidDesk.app LiquidDesk.zip
xcrun notarytool submit LiquidDesk.zip --keychain-profile <PROFILE> --wait
xcrun stapler staple dist/desktop/LiquidDesk-darwin-arm64/LiquidDesk.app

# 3) 打 dmg
hdiutil create -volname LiquidDesk -srcfolder LiquidDesk.app -ov -format UDZO LiquidDesk-0.2.1.dmg
```

**未执行原因**：本机 Linux，无证书/公证账号；`apps/desktop` 也还没有 entitlements 文件。不要写“已签名/已公证”。

## 3. Windows 签名（未执行）

需要 Authenticode 证书；`signtool sign /fd SHA256 /tr <timestamp> /td SHA256`。当前未配置。

## 4. OTA 链路（已执行本地 fixture）

```text
Electron main update-manager
  → ota/src/client.mjs checkForUpdate
  → fetch latest.json + latest.json.sig
  → Ed25519 verifyDetachedSignature(public key)
  → selectArtifact(platform/arch)
  → downloadArtifact → size + sha256 校验
  → 状态 verified（不安装）
```

已验证：0.2.1 → 0.2.2，本地 HTTP feed，DEV Ed25519 公钥 `ota/keys/ota-public.pem`，artifact 4123 bytes，sha256 校验通过，0 页面错误。

**已实现**：
- unpacked：app.asar staged apply（打包副本实测 0.2.1→0.2.2）。
- AppImage：新 `.AppImage` 暂存 → 启动前校验 sha256 → 替换 `process.env.APPIMAGE` 目标；目标文件 sha256 与 0.2.2 一致，解包后 app.asar version=0.2.2。

**未做**：运行中的 AppImage 完整 relaunch E2E；AppImage 只读 squashfs 内的 resources 不用 app.asar adapter。
**未实现**：macOS dmg、Windows NSIS 安装器替换、完整 AppImage relaunch E2E、回滚、差分更新、后台静默更新。

### 生产发布步骤

1. 生成**独立生产** Ed25519 密钥；公钥发版，私钥只放签名机/GitHub Secret。仓库里的 `ota/keys/ota-public.pem` 是 DEV key，不是生产信任根。
2. 打包/签名/公证得到 `LiquidDesk.dmg` / `.zip` / `.AppImage`。
3. 用 `ota/src/cli.mjs build-manifest --version … --base-url https://github.com/.../releases/download/v… --artifact darwin:arm64:dmg:…` 生成 manifest。
4. `sign` 生成 `.sig`；上传制品、`latest.json`、`latest.json.sig`。
5. 客户端检查/下载/校验；app.asar 安装 adapter 已实现。Electron 二进制/平台安装器与签名仍需单独实现。

## 5. 当前状态

| 能力 | 状态 |
| --- | --- |
| Electron Linux unpacked 包 | ✅ 已生成 |
| Linux AppImage | ✅ 已生成并实跑（120MB） |
| dmg/AppImage/deb | ❌ 未做 |
| macOS Developer ID 签名 | ❌ 无证书，未执行 |
| Apple notarization | ❌ 无账号，未执行 |
| OTA 签名 manifest 检查 | ✅ 本地 fixture 验证 |
| OTA 下载 + size/sha256 | ✅ 本地 fixture 验证 |
| OTA app.asar 安装（unpacked） | ✅ 已实测（打包副本 0.2.1→0.2.2） |
| OTA AppImage 文件替换 | ✅ 目标文件/内部版本 0.2.2 已实测；完整 relaunch 未 E2E |
| OTA 二进制/平台安装器替换、回滚 | ❌ P1 |
| 生产密钥轮换 | ❌ 当前是 DEV key |

## 6. 安全边界

- 不把私钥、证书、notarytool 密码写入仓库、日志或截图。
- 客户端只内置公钥；不从网络拉公钥。
- `allowInsecure` 只允许本地 fixture，生产必须 https。
- app.asar adapter 会校验 pending asar sha256；Electron 二进制/平台安装器必须额外校验代码签名/公证，不能只信 manifest。
