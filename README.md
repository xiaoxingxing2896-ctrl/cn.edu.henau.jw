# 河南农业大学教务适配（`cn.edu.henau.jw`）

适配河南农业大学青果 KINGOSOFT 教务系统（`https://jw.henau.edu.cn`，学校代码 `10466`），基于 `zhengfang-apk` 内置的 `builtin.kingo`（`org.zf.protocol.kingo`，API v3，最低 App `versionCode: 124`）扩展。

## 文件说明

- `manifest.json`：插件清单，声明继承 `builtin.kingo`、允许 `jw.henau.edu.cn`（`auth`、`query`、`mutation`）与 `oauth.henau.edu.cn`（`auth`）网络范围，声明全部 17 项能力（`auth.*`、`study.*`、`selection.*`），以及郑州校区默认 11 节作息时间。
- `index.js`：补充河南农大带盐 DES 账号密码登录（`/cas/login.action?tzflag=1` → `/cas/logon.action`）、图形验证码（`/cas/genValidateCode`）、统一授权网页登录兜底（`/cas/login.action` / `oauth.henau.edu.cn`），完整实现 `study.*` 查询与 `selection.*` 选课适配（详见下方“选课适配说明”），并精准识别河南农大 `温馨提示：凭证已失效，请重新登录!` 过期响应返回 `SESSION_EXPIRED`。
- `test_selection_mock.js`：基于脱敏 HTML/JSON 结构的离线 Node.js Mock 测试套件，校验全部 `selection.*` 分支、DES 加密回环与 `contract.schema.json`。
- `pack.py`：计算 `index.js` SHA-256、同步更新 `manifest.json`，打包 `dist/cn.edu.henau.jw-1.0.5.eduplugin`；加 `--sync-bundled` 可同步到 `app/src/main/assets/bundled-academic/henau.eduplugin` 与 `school-overrides.json`。

## 选课适配说明

基于对 `jw.henau.edu.cn` 选课前端（`wsxk.zx.html`、`wsxk.zx_promt.jsp`、`wsxk.zxjg.jsp`、`SetKingoEncypt.jsp`、`getWsxkTimeRange.action`、`DataTable 2568/6142`）的只读探测，修复了通用 `builtin.kingo` 的 5 处差异：

1. **多课程范围 `kcfw` 拆分**：`getWsxkTimeRange.action?xktype=2` 返回 `"kcfw": "zxbnj,zxggrx"`，原样提交给 `DataTable 2568` 会返回空表；已按逗号拆分为独立轮次（`正选 · 主修(本年级/专业)` 与 `正选 · 主修(公共任选)`）。
2. **`DataTable 6142` 容量字段名**：河南农大使用 `xkrssx`（上限）、`xkrs`（`已选/旁听`）、`kxrs`（剩余），而非 `rsxz`/`xxrs`/`yxrs`。
3. **已选表内部课程码解析**：`wsxk.zxjg.jsp` 显示 `[08001004b]化学实验2` / `[B06032116]金融学基础`，但内部 `kcdm` 为 `080283` / `060050`（位于 `onclick='showCourseInfo("...")'`）；已优先提取内部码，保证选后确认不误报 `RESULT_UNKNOWN`。
4. **表单参数与预检对齐**：按 `kcfw` 设置 `njzy`（`zxggrx`/`tspyggrx` 传空，其余传 `nj|zydm`），携带 `outnumber`/`zfx_m`/`xsbjdm`，并在 `saveElectiveCourse.action` 前调用 `/jw/common/isSelectableSkbjdm.action` 预检。
5. **同源 `Referer` 与过期识别**：全部选课请求携带 `sameOriginReferer: true`（缺失时 `wsxk.zxjg.jsp` 会返回无效访问页面），并复用 `isSessionExpiredResponse`（兼容 UTF-8 与 GB18030 乱码 `娓╅Θ鎻愮ず`）。

## 离线测试与重新打包

```bash
node test_selection_mock.js
python3 pack.py
```

## 安装到官方 App

> 适用版本：`zhengfang-apk` **v1.0.124 及以上**（支持 `builtin.kingo`）。

1. 将 `dist/cn.edu.henau.jw-1.0.5.eduplugin` 传到手机。
2. 打开教务助手 → **插件中心 → 插件高级工具**。
3. 打开 **开发者模式**（未签名本地包需要开发者模式导入）。
4. 点击 **导入适配包**，选中 `cn.edu.henau.jw-1.0.5.eduplugin`。
5. 导入完成后在弹窗中选择 **使用适配**（或从学校列表选择 **河南农业大学**）即可登录。

也可将该扩展源码及打包结果提交至 [插件商店开发者中心](https://plugins.hidisiwa.xyz/developers) 进行审核签名发布。

## 登录方式

1. **教务账号密码直连**：通过 `/cas/login.action?tzflag=1` 获取会话与加密参数，按学校 `loginbar.js` 与 `SetKingoEncypt.jsp` 的 `getEncParams_salt` 规则（UTF-16 分块 DES + 加盐双重 MD5 token）提交到 `/cas/logon.action`；遇到需要验证码时自动拉取 `/cas/genValidateCode` 并弹出验证码输入框；遇到短信二次验证（`status: "505"`）或其他异常挑战时自动切换至网页登录。
2. **网页登录兜底**：输入空账号密码或触发 `505` / 未知响应时，打开 `https://jw.henau.edu.cn/cas/login.action`（内嵌 `oauth.henau.edu.cn` 统一授权，支持喜鹊儿/微信扫码、短信或校园网账号登录），进入 `https://jw.henau.edu.cn/frame/homes.action` 后自动校验身份并返回 App。

## 作息时间说明

默认内置 **郑州校区** 11 节作息（来源于 `POST /public/SchoolTimetable.show.jsp`）：

| 节次 | 时间 | 许昌校区备注 |
| --- | --- | --- |
| 1 | 08:00–08:45 | 08:30–09:15 |
| 2 | 08:55–09:40 | 09:25–10:10 |
| 3 | 10:00–10:45 | 10:20–11:05 |
| 4 | 10:55–11:40 | 11:15–12:00 |
| 5 | 14:30–15:15 | 14:10–14:55 |
| 6 | 15:25–16:10 | 15:05–15:50 |
| 7 | 16:30–17:15 | 16:00–16:45 |
| 8 | 17:25–18:10 | 16:55–17:40 |
| 9 | 19:00–19:45 | — |
| 10 | 19:55–20:40 | — |
| 11 | 20:50–21:35 | — |

许昌校区同学可在 App 的 **课表设置 → 作息预设** 中新增并应用许昌校区时间表。

## 重新打包

```bash
python3 pack.py
```

## 验证范围说明

- **已在真实学生账号（只读）与无账号条件下实测验证**：
  - `manifest.json` 满足 `manifest.schema.json` 及 `PluginManifest` / `BuiltinAcademicInheritance` / `PluginNetworkPolicy` / `PluginPackageVerifier` 全部校验规则；
  - `host-sdk.js` 下 `__inspect` 返回全部 10 项能力（`auth.*` + `study.*`），与清单完全一致；
  - DES 加密实现与线上 `jkingo.des.js` `strEnc` 输出逐位一致，`/cas/genValidateCode` 返回合法 JPEG；
  - 模拟沙盒测试覆盖登录成功/失败、验证码、短信 `505` 兜底、空成绩 `没有检索到记录!`、有成绩表解析与 `study.gradeDetails`，以及河南农大 523 字节 `温馨提示：凭证已失效，请重新登录!`（含 UTF-8 与 GB18030 解码乱码两种形式）在全部 `study.*` 接口下均返回 `SESSION_EXPIRED`；
  - 真机 USB只读验收测试（`ExternalSchoolPluginLiveDeviceTest` 与 `PluginLiveSchoolDeviceTest`）全部通过。
- **尚未实测范围**：
  - 有成绩记录时的线上实表解析及 `study.gradeDetails`（该测试账号当前暂无已发布成绩，已通过模拟表验证）；
  - 开放选课窗口下的 `selection.courses` / `selection.sections` / `selection.select` / `selection.drop`（当前轮次 `open: false`，且未执行写操作）；
  - Android 真机导入与登录流程。
