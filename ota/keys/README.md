# OTA 签名密钥

## 生成（只做一次）

```bash
node ota/src/cli.mjs keygen --out-dir .ota-keys
```

- `.ota-keys/ota-private.pem`：Ed25519 私钥，**只放 GitHub Secret `OTA_SIGNING_PRIVATE_KEY`**，不得提交。
- `.ota-keys/ota-public.pem`：可提交到本目录（`ota/keys/ota-public.pem`），供客户端验签；也可放 Secret `OTA_PUBLIC_KEY`。

## 轮换

1. 生成新密钥对。
2. 先发布一个带新公钥的版本（旧版本仍信旧公钥）。
3. 之后的新 manifest 用新私钥签名；观察一个发布周期后再移除旧公钥。

## 约束

- 私钥只存在于签名机器/GitHub Secret，不进入客户端、日志、诊断包。
- 公钥变更必须走 app 发版；不能让客户端从网络拉“可信公钥”，否则签名失去意义。
- 当前仓库没有提交任何真实公私钥；`ota/keys/` 为空即未完成签名配置。
