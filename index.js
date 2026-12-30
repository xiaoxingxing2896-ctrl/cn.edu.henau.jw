/* 河南农业大学（jw.henau.edu.cn）青果 KINGOSOFT 教务登录与选课扩展
 * 继承 builtin.kingo：补充本校带盐 DES 登录与验证码流程，完整适配 study.* 与 selection.*。
 * 许可证：GPL-3.0-or-later
 */
(function () {
  "use strict";

  var BASE_URL = "https://jw.henau.edu.cn";
  var CAS_LOGIN_URL = BASE_URL + "/caslogin";
  var LOGIN_PAGE_URL = BASE_URL + "/cas/login.action";
  var ACCOUNT_LOGIN_URL = LOGIN_PAGE_URL + "?tzflag=1";
  var LOGON_URL = BASE_URL + "/cas/logon.action";
  var ENCRYPT_JS_URL = BASE_URL + "/custom/js/SetKingoEncypt.jsp";
  var CAPTCHA_URL = BASE_URL + "/cas/genValidateCode";
  var COMPLETION_URL = BASE_URL + "/frame/homes.action";
  var PROFILE_URL = BASE_URL + "/frame/home/js/SetMainInfo.jsp";
  var PENDING_KEY = "henau.pending";
  var PENDING_TTL_MS = 20 * 60 * 1000;
  var HENAU_PERIODS = [
    { number: 1, start: "08:00", end: "08:45" },
    { number: 2, start: "08:55", end: "09:40" },
    { number: 3, start: "10:00", end: "10:45" },
    { number: 4, start: "10:55", end: "11:40" },
    { number: 5, start: "14:30", end: "15:15" },
    { number: 6, start: "15:25", end: "16:10" },
    { number: 7, start: "16:30", end: "17:15" },
    { number: 8, start: "17:25", end: "18:10" },
    { number: 9, start: "19:00", end: "19:45" },
    { number: 10, start: "19:55", end: "20:40" },
    { number: 11, start: "20:50", end: "21:35" }
  ];

  function isSessionExpiredResponse(res) {
    var url = String((res && res.url) || "");
    var body = String((res && res.body) || "");
    return (
      res.status === 401 ||
      res.status === 403 ||
      url.indexOf(BASE_URL + "/") !== 0 ||
      url.indexOf(BASE_URL + "/cas/login") === 0 ||
      /<input\b[^>]*type\s*=\s*['"]?password/i.test(body) ||
      /(?:top|window|parent)\.location[^\n]*login/i.test(body) ||
      /凭证已失效|会话已过期|请重新登录|娓╅Θ鎻愮ず/.test(body) ||
      (/window\.frmbody/.test(body) && /location\.href\s*=\s*['"]\/['"]/.test(body))
    );
  }

  // Kingo UTF-16 block DES (与 jkingo.des.js / kingo.eduplugin 完全一致)
  var IP = [
    58, 50, 42, 34, 26, 18, 10, 2, 60, 52, 44, 36, 28, 20, 12, 4,
    62, 54, 46, 38, 30, 22, 14, 6, 64, 56, 48, 40, 32, 24, 16, 8,
    57, 49, 41, 33, 25, 17, 9, 1, 59, 51, 43, 35, 27, 19, 11, 3,
    61, 53, 45, 37, 29, 21, 13, 5, 63, 55, 47, 39, 31, 23, 15, 7
  ];
  var FP = [
    40, 8, 48, 16, 56, 24, 64, 32, 39, 7, 47, 15, 55, 23, 63, 31,
    38, 6, 46, 14, 54, 22, 62, 30, 37, 5, 45, 13, 53, 21, 61, 29,
    36, 4, 44, 12, 52, 20, 60, 28, 35, 3, 43, 11, 51, 19, 59, 27,
    34, 2, 42, 10, 50, 18, 58, 26, 33, 1, 41, 9, 49, 17, 57, 25
  ];
  var PC1 = Array.from({ length: 7 }, function (_, bit) {
    return Array.from({ length: 8 }, function (_2, byte) {
      return 8 * (7 - byte) + bit + 1;
    });
  }).flat();
  var PC2 = [
    14, 17, 11, 24, 1, 5, 3, 28, 15, 6, 21, 10, 23, 19, 12, 4,
    26, 8, 16, 7, 27, 20, 13, 2, 41, 52, 31, 37, 47, 55, 30, 40,
    51, 45, 33, 48, 44, 49, 39, 56, 34, 53, 46, 42, 50, 36, 29, 32
  ];
  var E = [
    32, 1, 2, 3, 4, 5, 4, 5, 6, 7, 8, 9, 8, 9, 10, 11,
    12, 13, 12, 13, 14, 15, 16, 17, 16, 17, 18, 19, 20, 21, 20, 21,
    22, 23, 24, 25, 24, 25, 26, 27, 28, 29, 28, 29, 30, 31, 32, 1
  ];
  var P = [
    16, 7, 20, 21, 29, 12, 28, 17, 1, 15, 23, 26, 5, 18, 31, 10,
    2, 8, 24, 14, 32, 27, 3, 9, 19, 13, 30, 6, 22, 11, 4, 25
  ];
  var S = [
    [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
    [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
    [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
    [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
    [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
    [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
    [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
    [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11]
  ];

  function permute(value, width, positions) {
    return positions.reduce(function (out, position) {
      return (out << 1n) | ((value >> BigInt(width - position)) & 1n);
    }, 0n);
  }

  function utf16Block(value) {
    var result = 0n;
    for (var i = 0; i < 4; i++) {
      result = (result << 16n) | BigInt(i < value.length ? value.charCodeAt(i) : 0);
    }
    return result;
  }

  function keySchedule(key) {
    var key56 = permute(utf16Block(key), 64, PC1);
    var mask = (1n << 28n) - 1n;
    var left = key56 >> 28n;
    var right = key56 & mask;
    return [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1].map(function (count) {
      var n = BigInt(count);
      left = ((left << n) | (left >> (28n - n))) & mask;
      right = ((right << n) | (right >> (28n - n))) & mask;
      return permute((left << 28n) | right, 56, PC2);
    });
  }

  function encryptBlock(block, keys) {
    var initial = permute(block, 64, IP);
    var mask = 0xffffffffn;
    var left = initial >> 32n;
    var right = initial & mask;
    for (var k = 0; k < keys.length; k++) {
      var expanded = permute(right, 32, E) ^ keys[k];
      var substituted = 0n;
      for (var i = 0; i < 8; i++) {
        var bits = Number((expanded >> BigInt(42 - 6 * i)) & 63n);
        var row = ((bits >> 4) & 2) | (bits & 1);
        var col = (bits >> 1) & 15;
        substituted = (substituted << 4n) | BigInt(S[i][row * 16 + col]);
      }
      var nextRight = left ^ permute(substituted, 32, P);
      left = right;
      right = nextRight;
    }
    return permute((right << 32n) | left, 64, FP);
  }

  function encodeDes(value, keyText) {
    if (!keyText || keyText.length > 64 || value.length > 16000) {
      fail("PAGE_CHANGED", "青果登录加密参数无效");
    }
    var keys = [];
    for (var ko = 0; ko < keyText.length; ko += 4) {
      keys.push(keySchedule(keyText.slice(ko, ko + 4)));
    }
    var result = "";
    for (var vo = 0; vo < value.length; vo += 4) {
      var block = utf16Block(value.slice(vo, vo + 4));
      for (var ki = 0; ki < keys.length; ki++) {
        block = encryptBlock(block, keys[ki]);
      }
      result += block.toString(16).toUpperCase().padStart(16, "0");
    }
    return result;
  }

  function ok(data) {
    return { ok: true, data: data };
  }

  function fail(code, message) {
    var error = new Error(message);
    error.code = code;
    throw error;
  }

  function newId() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function decodeJsString(source, start) {
    var quote = source[start];
    if (quote !== '"' && quote !== "'") return "";
    var out = "";
    var escapes = {
      n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v",
      "0": "\0", "\\": "\\", '"': '"', "'": "'", "/": "/"
    };
    for (var i = start + 1; i < source.length; i++) {
      var ch = source[i];
      if (ch === quote) return out;
      if (ch === "\n" || ch === "\r") return "";
      if (ch !== "\\") {
        out += ch;
        continue;
      }
      var next = source[++i];
      if (next === "x" || next === "u") {
        var size = next === "x" ? 2 : 4;
        var hex = source.slice(i + 1, i + 1 + size);
        if (hex.length !== size || !/^[\da-f]+$/i.test(hex)) return "";
        out += String.fromCharCode(parseInt(hex, 16));
        i += size;
      } else if (Object.prototype.hasOwnProperty.call(escapes, next)) {
        out += escapes[next];
      } else {
        return "";
      }
    }
    return "";
  }

  function jsStringVar(source, name) {
    var re = new RegExp("\\b(?:var|let|const)\\s+" + name + "\\s*=\\s*(['\"])");
    var match = re.exec(source);
    if (!match) return "";
    return decodeJsString(source, match.index + match[0].length - 1);
  }

  function resolveSameOriginUrl(path) {
    var raw = String(path || "").trim();
    if (!raw) return "";
    if (/^https:\/\//i.test(raw)) {
      return raw.indexOf(BASE_URL + "/") === 0 ? raw : "";
    }
    if (raw.indexOf("//") === 0) return "";
    if (raw.indexOf("/") === 0) return BASE_URL + raw;
    // Relative to /cas/login.action or /cas/logon.action
    var segments = ["cas"];
    var parts = raw.split("?");
    var rel = parts[0].split("/");
    for (var i = 0; i < rel.length; i++) {
      var seg = rel[i];
      if (!seg || seg === ".") continue;
      if (seg === "..") {
        segments.pop();
      } else {
        segments.push(seg);
      }
    }
    var query = parts.length > 1 ? "?" + parts.slice(1).join("?") : "";
    return BASE_URL + "/" + segments.join("/") + query;
  }

  function charType(num) {
    if (num >= 48 && num <= 57) return 8;
    if (num >= 97 && num <= 122) return 4;
    if (num >= 65 && num <= 90) return 2;
    return 1;
  }

  function passwordMetrics(username, password) {
    var expr = 0;
    for (var i = 0; i < password.length; i++) {
      expr |= charType(password.charCodeAt(i));
    }
    var inUser = password.toLowerCase().trim().indexOf(username.toLowerCase().trim()) > -1 ? "1" : "0";
    var policy = !password || username === password || password.length < 6 ? "0" : "1";
    return {
      expression: String(expr),
      length: String(password.length),
      inUser: inUser,
      policy: policy
    };
  }

  async function saveWebPending(s, mode) {
    var pending = {
      id: newId(),
      mode: mode || "web",
      expires: Date.now() + PENDING_TTL_MS
    };
    await s.state.set(PENDING_KEY, pending);
    return ok({
      status: "webLogin",
      continuationId: pending.id,
      url: CAS_LOGIN_URL,
      completionUrl: COMPLETION_URL
    });
  }

  async function readPending(s, id) {
    var pending = await s.state.get(PENDING_KEY);
    if (!pending || pending.id !== id || !pending.expires || pending.expires < Date.now()) {
      await s.state.remove(PENDING_KEY);
      fail("SESSION_EXPIRED", "登录验证已过期，请重新登录");
    }
    return pending;
  }

  async function fetchCaptcha(s, pending) {
    var v = Math.floor(Math.random() * 100000) + 1;
    var response = await s.http({
      url: CAPTCHA_URL + "?v=" + v,
      method: "GET",
      purpose: "auth",
      sameOriginReferer: true,
      responseType: "base64"
    });
    if (response.status >= 500) {
      fail("NETWORK_RETRYABLE", "验证码服务暂时不可用，请稍后重试");
    }
    if (response.status !== 200 || !response.body) {
      fail("PAGE_CHANGED", "未能获取验证码图片，请改用网页登录");
    }
    pending.hidFlag = "";
    pending.expires = Date.now() + PENDING_TTL_MS;
    await s.state.set(PENDING_KEY, pending);
    return ok({
      status: "captcha",
      continuationId: pending.id,
      imageBase64: response.body,
      mimeType: "image/jpeg"
    });
  }

  async function getEncParamsSalt(s, rawParams) {
    var keyRes = await s.http({
      url: BASE_URL + "/frame/homepage?method=getTempDeskey",
      method: "GET",
      purpose: "auth",
      sameOriginReferer: true
    });
    var timeRes = await s.http({
      url: BASE_URL + "/frame/homepage?method=getTempNowtime",
      method: "GET",
      purpose: "auth",
      sameOriginReferer: true
    });
    var saltRes = await s.http({
      url: BASE_URL + "/frame/homepage?method=getTempSalt",
      method: "GET",
      purpose: "auth",
      sameOriginReferer: true
    });
    if (keyRes.status >= 500 || timeRes.status >= 500 || saltRes.status >= 500) {
      fail("NETWORK_RETRYABLE", "学校认证服务暂时不可用，请稍后重试");
    }
    var tempDeskey = String(keyRes.body || "").trim();
    var timestamp = String(timeRes.body || "").trim();
    var salt = String(saltRes.body || "").trim();
    if (!tempDeskey || tempDeskey.length > 64 || !timestamp || timestamp.length > 64 || !salt || salt.length > 128) {
      fail("PAGE_CHANGED", "学校登录加密参数已变化，请改用网页登录");
    }
    var inner = await s.crypto.digest("MD5", (await s.crypto.digest("MD5", rawParams)) + (await s.crypto.digest("MD5", timestamp)));
    var token = await s.crypto.digest("MD5", inner + (await s.crypto.digest("MD5", salt)));
    var encParams = await s.crypto.base64(encodeDes(rawParams, tempDeskey));
    return { params: encParams, token: token, timestamp: timestamp };
  }

  async function loadProfile(s, purpose) {
    var res = await s.http({
      url: PROFILE_URL,
      method: "GET",
      purpose: purpose || "auth",
      sameOriginReferer: true,
      charset: "UTF-8"
    });
    if (res.status >= 500) {
      fail("NETWORK_RETRYABLE", "学校教务暂时不可用");
    }
    if (isSessionExpiredResponse(res)) {
      fail("SESSION_EXPIRED", "尚未取得学生教务身份，请完成学校登录");
    }
    if (res.status !== 200) {
      fail("PAGE_CHANGED", "学校未返回预期的教务身份信息");
    }
    var body = res.body || "";
    var studentId = jsStringVar(body, "G_USER_LOGINID") || jsStringVar(body, "_loginid");
    var studentName = jsStringVar(body, "G_USER_NAME") || jsStringVar(body, "_userName");
    var studentKey = jsStringVar(body, "G_USER_CODE");
    var userType = jsStringVar(body, "G_USER_TYPE");
    if (!studentId || !studentName || !/^[A-Za-z0-9_-]+$/.test(studentKey) || userType !== "STU") {
      fail("SESSION_EXPIRED", "尚未取得学生教务身份，请完成学校登录");
    }
    var account = await s.state.get("account");
    if (account && account !== studentId) {
      await s.state.remove("kingo.profile");
      fail("INVALID_CREDENTIALS", "学校登录账号与当前账号不一致");
    }
    await s.state.set("kingo.profile", {
      studentId: studentId,
      studentName: studentName,
      studentKey: studentKey
    });
    return {
      status: "authenticated",
      studentId: studentId,
      studentName: studentName
    };
  }

  async function checkProfile(s) {
    return loadProfile(s, "auth");
  }

  async function submitLogon(s, pending, randnumber, hidFlag) {
    var username = pending.username;
    var password = pending.password;
    var sessionId = pending.sessionId || "";
    var ssessionId = pending.ssessionId || sessionId;
    var deskey = pending.deskey || "";
    var code = String(randnumber || "").trim();
    var metrics = passwordMetrics(username, password);
    var hashedPwd = await s.crypto.digest(
      "MD5",
      (await s.crypto.digest("MD5", password)) + (await s.crypto.digest("MD5", code.toLowerCase()))
    );
    var encodedUser = await s.crypto.base64(username + ";;" + sessionId);
    var rawParams =
      "_u" + code + "=" + encodedUser +
      "&_p" + code + "=" + hashedPwd +
      "&randnumber=" + code +
      "&isPasswordPolicy=" + metrics.policy +
      "&txt_mm_expression=" + metrics.expression +
      "&txt_mm_length=" + metrics.length +
      "&txt_mm_userzh=" + metrics.inUser +
      "&hid_flag=" + hidFlag +
      "&hidlag=1&hid_dxyzm=";

    var enc = await getEncParamsSalt(s, rawParams);
    var res = await s.http({
      url: LOGON_URL,
      method: "POST",
      purpose: "auth",
      sameOriginReferer: true,
      charset: "UTF-8",
      form: {
        params: enc.params,
        token: enc.token,
        timestamp: enc.timestamp,
        deskey: deskey,
        ssessionid: ssessionId
      }
    });

    if (res.status >= 500) {
      fail("NETWORK_RETRYABLE", "学校认证服务暂时不可用，请稍后重试");
    }

    var data;
    try {
      data = JSON.parse(res.body || "");
    } catch (_e) {
      await s.state.remove(PENDING_KEY);
      return saveWebPending(s, "web");
    }

    var status = String(data && data.status != null ? data.status : "");
    var rawMessage = String(data && data.message != null ? data.message : "");
    var cwcs = 0;
    var message = rawMessage;
    if (rawMessage.indexOf("|") > -1) {
      var parts = rawMessage.split("|");
      message = parts[0];
      cwcs = parseInt(parts[1], 10) || 0;
    }

    if (status === "200") {
      await s.state.remove(PENDING_KEY);
      var target = resolveSameOriginUrl(data.result);
      if (target) {
        var landing = await s.http({
          url: target,
          method: "GET",
          purpose: "auth",
          sameOriginReferer: true,
          charset: "GB18030"
        });
        if (landing.status >= 500) {
          fail("NETWORK_RETRYABLE", "学校教务首页暂时不可用，请稍后重试");
        }
      }
      return ok(await checkProfile(s));
    }

    if (status === "505") {
      await s.state.remove(PENDING_KEY);
      return saveWebPending(s, "web");
    }

    if (status === "401" || /验证码/.test(message)) {
      return fetchCaptcha(s, pending);
    }

    if (
      status === "402" ||
      status === "407" ||
      status === "410" ||
      /账号或密码|密码有误|密码错误|用户名|锁定|不存在|停用|禁用/.test(message)
    ) {
      await s.state.remove(PENDING_KEY);
      fail("INVALID_CREDENTIALS", message || "账号或密码有误");
    }

    if (cwcs >= 2) {
      return fetchCaptcha(s, pending);
    }

    await s.state.remove(PENDING_KEY);
    return saveWebPending(s, "web");
  }

  async function start(args, _ctx, s) {
    var username = String((args && args.username) || "").trim();
    var password = String((args && args.password) || "");

    await s.state.remove("kingo.profile");
    await s.state.remove("kingo.gradeDetails");
    await s.state.remove(PENDING_KEY);
    if (username) {
      await s.state.set("account", username);
    } else {
      await s.state.remove("account");
    }

    if (!username || !password) {
      return saveWebPending(s, "web");
    }
    if (password.length > 30) {
      fail("INVALID_CREDENTIALS", "密码不能超过30位");
    }

    var page = await s.http({
      url: ACCOUNT_LOGIN_URL,
      method: "GET",
      purpose: "auth",
      sameOriginReferer: true,
      charset: "GB18030"
    });
    if (page.status >= 500) {
      fail("NETWORK_RETRYABLE", "学校认证服务暂时不可用，请稍后重试");
    }
    if (String(page.url || "").indexOf(BASE_URL + "/frame/homes.") === 0) {
      return ok(await checkProfile(s));
    }

    var html = page.body || "";
    var sessionId = jsStringVar(html, "_sessionid");
    var ssessionId = jsStringVar(html, "_ssessionid") || sessionId;
    var yzmbt = jsStringVar(html, "yzmbt") || "0";
    var form = s.html.form(html, "#dosub");
    var hidFlag = form && form.hid_flag != null ? String(form.hid_flag) : "1";

    if (!sessionId) {
      return saveWebPending(s, "web");
    }

    var encJs = await s.http({
      url: ENCRYPT_JS_URL,
      method: "GET",
      purpose: "auth",
      sameOriginReferer: true,
      charset: "GB18030"
    });
    var deskey = encJs.status === 200 ? jsStringVar(encJs.body || "", "_deskey") : "";

    var pending = {
      id: newId(),
      mode: "captcha",
      username: username,
      password: password,
      sessionId: sessionId,
      ssessionId: ssessionId,
      deskey: deskey,
      hidFlag: hidFlag,
      expires: Date.now() + PENDING_TTL_MS
    };

    if (yzmbt === "1" || hidFlag !== "1") {
      return fetchCaptcha(s, pending);
    }

    return submitLogon(s, pending, "", "1");
  }

  async function resume(args, _ctx, s) {
    var pending = await readPending(s, args && args.continuationId);
    if (args && args.webLoginCompleted) {
      await s.state.remove(PENDING_KEY);
      return ok(await checkProfile(s));
    }
    var captcha = String((args && args.captcha) || "").trim();
    if (captcha && pending.mode === "captcha" && pending.username && pending.password) {
      return submitLogon(s, pending, captcha, "");
    }
    if (pending.mode === "web") {
      fail("WEB_LOGIN_REQUIRED", "请先在学校网页完成登录验证");
    }
    fail("CAPTCHA_REQUIRED", "请输入验证码");
  }

  async function refreshCaptcha(args, _ctx, s) {
    var pending = await readPending(s, args && args.continuationId);
    if (pending.mode !== "captcha") {
      return ok({
        status: "webLogin",
        continuationId: pending.id,
        url: CAS_LOGIN_URL,
        completionUrl: COMPLETION_URL
      });
    }
    return fetchCaptcha(s, pending);
  }

  async function validate(_args, _ctx, s) {
    return ok(await checkProfile(s));
  }

  function clean(s, value) {
    return s.html.text(value).replace(/\s+/g, " ").trim();
  }

  function heading(value) {
    return value.replace(/\s|[：:]/g, "");
  }

  function courseInfo(value) {
    var m = /^\[([^\]]+)\]\s*(.+)$/.exec(value);
    return { code: m ? m[1] : "", name: m ? m[2] : value };
  }

  function tableRows(s, html) {
    return s.html.select(html, "tr").map(function (row) {
      return {
        row: row,
        cells: s.html.select("<table><tr>" + row.html + "</tr></table>", "tr > td,tr > th")
      };
    });
  }

  function termParts(termId) {
    var m = /^(19\d{2}|20\d{2}|21\d{2})-([01])$/.exec(String(termId || ""));
    if (!m) fail("VALIDATION_FAILED", "青果学期无效，请重新选择学期");
    return { xn: m[1], xq: m[2] };
  }

  function paginate(items, args) {
    if (args && args.cursor !== undefined && !/^(?:0|[1-9]\d{0,5})$/.test(args.cursor)) {
      fail("VALIDATION_FAILED", "分页位置无效");
    }
    var size = args && args.pageSize !== undefined ? args.pageSize : 50;
    var at = Number((args && args.cursor) || 0);
    if (!Number.isInteger(size) || size < 1 || size > 200) {
      fail("VALIDATION_FAILED", "每页数量应为 1 至 200");
    }
    var out = { items: items.slice(at, at + size) };
    if (at + size < items.length) out.nextCursor = String(at + size);
    return out;
  }

  async function queryStudent(s) {
    var value = await s.state.get("kingo.profile");
    var account = await s.state.get("account");
    if (value && (!account || account === value.studentId)) {
      return value;
    }
    await loadProfile(s, "query");
    value = await s.state.get("kingo.profile");
    if (!value || (account && account !== value.studentId)) {
      fail("SESSION_EXPIRED", "请先登录当前学校账号");
    }
    return value;
  }

  function textVal(v) {
    return v == null ? "" : String(v).trim();
  }

  function parseJson(body) {
    try {
      return JSON.parse(body);
    } catch (_e) {
      fail("PAGE_CHANGED", "青果教务返回了无法识别的数据");
    }
  }

  async function queryRequest(s, path, form, charset) {
    var effectiveCharset =
      charset ||
      (/\.(?:jsp|html)(?:\?|$)/.test(path) && path.indexOf("/frame/home/js/") !== 0
        ? "GB18030"
        : "UTF-8");
    var opts = {
      url: BASE_URL + path,
      method: form ? "POST" : "GET",
      purpose: "query",
      sameOriginReferer: true,
      charset: effectiveCharset
    };
    if (form) opts.form = form;
    var res = await s.http(opts);
    if (res.status >= 500) {
      fail("NETWORK_RETRYABLE", "学校教务暂时不可用");
    }
    if (isSessionExpiredResponse(res)) {
      fail("SESSION_EXPIRED", "学校登录已过期，请重新登录");
    }
    if (res.status !== 200 || /错误:无效访问请求|受限制或者无效的页面访问请求/.test(res.body || "")) {
      fail("PAGE_CHANGED", "学校未返回预期的教务页面");
    }
    return res.body || "";
  }

  async function currentTerm(s) {
    var student = await queryStudent(s);
    var data = parseJson(await queryRequest(s, "/jw/common/showYearTerm.action", {}));
    var id = textVal(data.xn) + "-" + textVal(data.xqM);
    termParts(id);
    if (textVal(data.userCode) !== student.studentKey) {
      fail("SESSION_EXPIRED", "教务会话账号已变化，请重新登录");
    }
    return id;
  }

  async function dropList(s, name, paramValue) {
    var data = parseJson(
      await queryRequest(s, "/frame/droplist/getDropLists.action", {
        comboBoxName: name,
        paramValue: paramValue || "",
        isYXB: "false",
        isCDDW: "false",
        isXQ: "false",
        isDJKSLB: "false",
        isZY: "false"
      })
    );
    if (!Array.isArray(data) || data.some(function (x) { return !x || typeof x !== "object"; })) {
      fail("PAGE_CHANGED", "学校下拉列表格式已变化");
    }
    return data;
  }

  async function terms(_args, _ctx, s) {
    var currentId = await currentTerm(s);
    var list = await dropList(s, "StMsXnxqDxDesc");
    var seen = {};
    var items = list.map(function (row) {
      var id = textVal(row.code);
      var tp = termParts(id);
      if (seen[id]) fail("PAGE_CHANGED", "学校学期目录不完整或重复");
      seen[id] = true;
      return {
        id: id,
        name: textVal(row.name) || tp.xn + "-" + (Number(tp.xn) + 1) + "学年第" + (Number(tp.xq) + 1) + "学期",
        year: Number(tp.xn),
        semester: Number(tp.xq) + 1,
        order: Number(tp.xn) * 10 + Number(tp.xq)
      };
    });
    if (!seen[currentId]) {
      fail("PAGE_CHANGED", "学校学期目录不完整或重复");
    }
    return ok({ items: items, currentId: currentId });
  }

  function parseWeeks(value) {
    var parity = /单/.test(value) ? 1 : /双/.test(value) ? 0 : null;
    var source = value.replace(/[（(]?[单双](?:周)?[）)]?/g, "").replace(/周/g, "").trim();
    var set = {};
    var parts = source.split(/[,，、]/);
    for (var i = 0; i < parts.length; i++) {
      var m = /^(\d{1,2})(?:\s*[-~至－]\s*(\d{1,2}))?$/.exec(parts[i].trim());
      if (!m) fail("PAGE_CHANGED", "课程周次格式发生变化");
      var startWeek = Number(m[1]);
      var endWeek = Number(m[2] || m[1]);
      if (startWeek < 1 || endWeek > 25 || startWeek > endWeek) {
        fail("PAGE_CHANGED", "课程周次超出支持范围");
      }
      for (var n = startWeek; n <= endWeek; n++) {
        if (parity === null || n % 2 === parity) set[n] = true;
      }
    }
    var result = Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
    if (!result.length) fail("PAGE_CHANGED", "课程周次为空");
    return result;
  }

  function parseSchedule(s, body, termId) {
    var entries = [];
    var recognized = false;
    var tables = s.html.select(body, "table");
    for (var ti = 0; ti < tables.length; ti++) {
      var data = tableRows(s, "<table>" + tables[ti].html + "</table>");
      var headers = data[0] ? data[0].cells.map(function (c) { return heading(clean(s, c.text)); }) : [];
      var nameAt = headers.indexOf("课程");
      var timeAt = headers.findIndex(function (h) { return /上课时间.*地点/.test(h); });
      if (nameAt < 0 || timeAt < 0) continue;
      recognized = true;
      var teacherAt = headers.indexOf("任课教师");
      var sectionAt = headers.indexOf("上课班级代码");
      var creditsAt = headers.indexOf("学分");
      for (var ri = 1; ri < data.length; ri++) {
        var cells = data[ri].cells;
        if (cells.length <= timeAt) continue;
        var info = courseInfo(clean(s, cells[nameAt].text));
        if (!info.name || /合计|总计/.test(info.name)) continue;
        var value = clean(s, cells[timeAt].html.replace(/<br\s*\/?\s*>/gi, "；"));
        if (!value || /^(?:未排|待定|暂无)/.test(value)) continue;
        var teacher = teacherAt < 0
          ? ""
          : clean(s, cells[teacherAt].html.replace(/<br\s*\/?\s*>/gi, "、")).replace(/\[[^\]]*\]/g, "").trim();
        var section = sectionAt < 0 ? "" : clean(s, cells[sectionAt].text);
        var creditsVal = creditsAt < 0 ? "" : clean(s, cells[creditsAt].text);
        var segments = value.split(/[；;]/).filter(Boolean);
        for (var si = 0; si < segments.length; si++) {
          var m = /^\s*(.+?周(?:[（(][单双](?:周)?[）)])?)\s*(?:星期|周)?([一二三四五六日天])\s*\[\s*(\d{1,2})(?:\s*[-~－]\s*(\d{1,2}))?\s*\]\s*(.*)$/.exec(segments[si]);
          if (!m) fail("PAGE_CHANGED", "上课时间格式发生变化，请使用学校课表核对");
          var startPeriod = Number(m[3]);
          var endPeriod = Number(m[4] || m[3]);
          if (startPeriod < 1 || endPeriod > 30 || endPeriod < startPeriod) {
            fail("PAGE_CHANGED", "课程节次无效");
          }
          var details = [];
          if (info.code) details.push({ id: "course-code", label: "课程号", value: info.code });
          if (section) details.push({ id: "section", label: "教学班", value: section });
          if (creditsVal) details.push({ id: "credits", label: "学分", value: creditsVal });
          var entry = {
            id: [termId, info.code || info.name, section, entries.length].join(":"),
            name: info.name,
            teacher: teacher,
            location: m[5].trim(),
            day: "一二三四五六日".indexOf(m[2] === "天" ? "日" : m[2]) + 1,
            startPeriod: startPeriod,
            endPeriod: endPeriod,
            weeks: parseWeeks(m[1])
          };
          if (details.length) entry.details = details;
          entries.push(entry);
        }
      }
    }
    if (!recognized && !/暂无|没有.*(?:课|记录)|无.*记录/.test(clean(s, body))) {
      fail("PAGE_CHANGED", "未找到青果课表数据");
    }
    var maxWeeks = 20;
    for (var ei = 0; ei < entries.length; ei++) {
      var ws = entries[ei].weeks;
      for (var wi = 0; wi < ws.length; wi++) {
        if (ws[wi] > maxWeeks) maxWeeks = ws[wi];
      }
    }
    return { termId: termId, entries: entries, maxWeeks: maxWeeks };
  }

  async function schedule(args, _ctx, s) {
    var termId = args && args.termId;
    var tp = termParts(termId);
    var student = await queryStudent(s);
    var params = await s.crypto.base64("xn=" + tp.xn + "&xq=" + tp.xq + "&xh=" + student.studentKey);
    var body = await queryRequest(s, "/wsxk/xkjg.ckdgxsxdkchj_data10319.jsp?params=" + encodeURIComponent(params));
    return ok(parseSchedule(s, body, termId));
  }

  async function calendar(args, _ctx, s) {
    var termId = args && args.termId;
    var tp = termParts(termId);
    var body = await queryRequest(
      s,
      "/public/SchoolCalendar.show.jsp",
      { xn: tp.xn, xq_m: tp.xq, rad: "1", sel_xn_xq: termId },
      "GB18030"
    );
    var m = /学期开始日期\s*[：:]\s*(\d{4}-\d{2}-\d{2})/.exec(clean(s, body));
    var result = { termId: termId, periods: HENAU_PERIODS };
    if (m && m[1]) result.startDate = m[1];
    return ok(result);
  }

  function parseGrades(s, body, requested) {
    var items = [];
    var details = {};
    var termId = requested || "";
    var recognized = false;
    var gradePointAverage = "";
    var totalCredits = "";
    var detailColumns = [
      ["类别", "课程类别"],
      ["修读性质", "修读性质"],
      ["考核方式", "考核方式"],
      ["取得方式", "取得方式"],
      ["总学时", "总学时"],
      ["获得学分", "获得学分"],
      ["绩点", "绩点"],
      ["学分绩点", "学分绩点"],
      ["备注", "备注"]
    ];
    var tables = s.html.select(body, "table");
    for (var ti = 0; ti < tables.length; ti++) {
      var table = tables[ti];
      var label = /学年学期\s*[：:]\s*(\d{4})\s*-\s*\d{4}学年第([一二])学期/.exec(clean(s, table.text));
      if (label) termId = label[1] + "-" + (label[2] === "一" ? "0" : "1");
      var data = tableRows(s, "<table>" + table.html + "</table>");
      var heads = data[0] ? data[0].cells.map(function (c) { return heading(clean(s, c.text)); }) : [];
      var gpaHeadAt = heads.findIndex(function (h) { return /^(?:获得)?平均学分绩点$/.test(h); });
      if (gpaHeadAt >= 0) {
        for (var si = 1; si < data.length; si++) {
          var sCells = data[si].cells;
          if (!sCells.length) continue;
          if (heading(clean(s, sCells[0].text)) === "合计") {
            var gpaVal = sCells[gpaHeadAt] ? clean(s, sCells[gpaHeadAt].text) : "";
            if (gpaVal) gradePointAverage = gpaVal;
            var credAt = heads.indexOf("获得学分");
            if (credAt < 0) credAt = heads.indexOf("学分");
            var credVal = credAt >= 0 && sCells[credAt] ? clean(s, sCells[credAt].text) : "";
            if (credVal) totalCredits = credVal;
            break;
          }
        }
        continue;
      }
      var nameAt = heads.findIndex(function (h) { return /^课程(?:\/环节|名称)?$/.test(h); });
      var scoreAt = heads.findIndex(function (h) { return /^(?:成绩|总评成绩)$/.test(h); });
      if (nameAt < 0 || scoreAt < 0) continue;
      recognized = true;
      for (var ri = 1; ri < data.length; ri++) {
        var cells = data[ri].cells;
        if (cells.length <= scoreAt) continue;
        var info = courseInfo(clean(s, cells[nameAt].text));
        var score = clean(s, cells[scoreAt].text);
        if (!info.name || !score || /合计|平均|总计/.test(info.name)) continue;
        var get = function (col) {
          var at = heads.indexOf(col);
          return at < 0 ? "" : clean(s, cells[at] ? cells[at].text : "");
        };
        var id = termId + ":" + (info.code || info.name) + ":" + items.length;
        var entry = { id: id, name: info.name, score: score };
        if (termId) entry.termId = termId;
        if (info.code) entry.code = info.code;
        var credits = get("学分");
        if (credits) entry.credits = credits;
        var gradePoint = get("绩点");
        if (gradePoint) entry.gradePoint = gradePoint;
        var type = get("类别");
        if (type) entry.type = type;
        items.push(entry);
        var parts = [];
        for (var hi = 0; hi < heads.length; hi++) {
          if (/^(?:平时|期中|期末|实验|实践|考勤|卷面)成绩$/.test(heads[hi])) {
            var partScore = clean(s, cells[hi] ? cells[hi].text : "");
            if (partScore) parts.push({ name: heads[hi], score: partScore });
          }
        }
        for (var di = 0; di < detailColumns.length; di++) {
          var val = get(detailColumns[di][0]);
          if (val) parts.push({ name: detailColumns[di][1], score: val });
        }
        if (parts.length) details[id] = parts;
      }
    }
    if (!recognized && !/暂无|没有.*(?:成绩|记录)|无.*记录/.test(clean(s, body))) {
      fail("PAGE_CHANGED", "未找到青果成绩表");
    }
    var filtered = requested ? items.filter(function (g) { return g.termId === requested; }) : items;
    var allowSummary = !requested || (items.length > 0 && filtered.length === items.length);
    return {
      items: filtered,
      details: details,
      gradePointAverage: allowSummary ? gradePointAverage : "",
      totalCredits: allowSummary ? totalCredits : ""
    };
  }

  async function fetchGradesData(s, termId) {
    await queryStudent(s);
    var page = await queryRequest(s, "/student/xscj.stuckcj.jsp");
    var defaults = s.html.form(page, "#ActionForm");
    var baseFields = {
      sjxz: termId ? "sjxz3" : "sjxz1",
      zx: "1",
      fx: "1",
      wz: "0",
      rxnj: (defaults && defaults.rxnj) || "",
      nj: (defaults && defaults.nj) || "",
      xsjd: "1"
    };
    if (termId) {
      var tp = termParts(termId);
      baseFields.xn = tp.xn;
      baseFields.xq = tp.xq;
      baseFields.xn1 = String(Number(tp.xn) + 1);
    }
    var effFields = Object.assign({}, baseFields, { ysyx: "yxcj" });
    var data = parseGrades(s, await queryRequest(s, "/student/xscj.stuckcj_data.jsp", effFields), termId);
    if (!data.items.length) {
      var rawFields = Object.assign({}, baseFields, { ysyx: "yscj" });
      data = parseGrades(s, await queryRequest(s, "/student/xscj.stuckcj_data.jsp", rawFields), termId);
    }
    var existing = await s.state.get("kingo.gradeDetails");
    var merged = {};
    if (existing && typeof existing === "object" && !Array.isArray(existing)) {
      var exKeys = Object.keys(existing);
      for (var ei = 0; ei < exKeys.length; ei++) {
        merged[exKeys[ei]] = existing[exKeys[ei]];
      }
    }
    var newKeys = Object.keys(data.details);
    for (var ni = 0; ni < newKeys.length; ni++) {
      merged[newKeys[ni]] = data.details[newKeys[ni]];
    }
    await s.state.set("kingo.gradeDetails", merged);
    return data;
  }

  async function grades(args, _ctx, s) {
    var a = args || {};
    var data = await fetchGradesData(s, a.termId);
    var page = paginate(data.items, a);
    if (data.gradePointAverage) page.gradePointAverage = data.gradePointAverage;
    if (data.totalCredits) page.totalCredits = data.totalCredits;
    return ok(page);
  }

  function findGradeDetail(details, gradeId) {
    if (!details || typeof details !== "object") return null;
    if (Object.prototype.hasOwnProperty.call(details, gradeId)) {
      return details[gradeId];
    }
    var parts = String(gradeId || "").split(":");
    if (parts.length >= 2 && parts[1]) {
      var prefix = parts[0] + ":" + parts[1] + ":";
      var keys = Object.keys(details);
      for (var i = 0; i < keys.length; i++) {
        if (keys[i].indexOf(prefix) === 0) return details[keys[i]];
      }
    }
    return null;
  }

  async function gradeDetails(args, _ctx, s) {
    var gradeId = args && args.gradeId;
    var details = await s.state.get("kingo.gradeDetails");
    var matched = findGradeDetail(details, gradeId);
    if (!matched) {
      var firstPart = String(gradeId || "").split(":")[0];
      var termId = /^\d{4}-[01]$/.test(firstPart) ? firstPart : undefined;
      await fetchGradesData(s, termId);
      details = await s.state.get("kingo.gradeDetails");
      matched = findGradeDetail(details, gradeId);
    }
    if (!matched) {
      fail("UNSUPPORTED", "学校未提供该成绩的分项明细");
    }
    return ok({ gradeId: gradeId, items: matched });
  }

  async function exams(args, _ctx, s) {
    var a = args || {};
    var termId = a.termId;
    var tp = termParts(termId);
    var published = await dropList(s, "Ms_COMMON_FBXNXQ", "xtdm=jw&zxtdm=7&kgmc=kw_fbksap");
    var publishedTerm = published.find(function (t) {
      var c = textVal(t.code);
      return c === termId || c === tp.xn + tp.xq;
    });
    if (!publishedTerm) return ok({ items: [] });
    var rounds = await dropList(
      s,
      "Ms_KSSW_FBKSLC",
      "xtdm=jw&zxtdm=7&kgmc=kw_fbksap&xnxq=" + textVal(publishedTerm.code)
    );
    var items = [];
    for (var i = 0; i < rounds.length; i++) {
      var round = rounds[i];
      var code = textVal(round.code);
      if (!code) continue;
      var body = await queryRequest(
        s,
        "/student/ksap.ksapb_date.jsp",
        { xn: tp.xn, xq: tp.xq, kslc: code, title: textVal(round.name) },
        "GB18030"
      );
      var recognized = false;
      var tables = s.html.select(body, "table");
      for (var ti = 0; ti < tables.length; ti++) {
        var data = tableRows(s, "<table>" + tables[ti].html + "</table>");
        var heads = data[0] ? data[0].cells.map(function (c) { return heading(clean(s, c.text)); }) : [];
        var at = heads.findIndex(function (h) { return /课程名称|^课程$/.test(h); });
        if (at < 0) continue;
        recognized = true;
        for (var ri = 1; ri < data.length; ri++) {
          var values = data[ri].cells.map(function (x) { return clean(s, x.text); });
          if (!values[at]) continue;
          var get = function (re) {
            var idx = heads.findIndex(function (h) { return re.test(h); });
            return idx < 0 ? "" : values[idx] || "";
          };
          var time = [get(/日期/), get(/时间/)].filter(Boolean).join(" ");
          if (!time) fail("PAGE_CHANGED", "考试安排缺少时间");
          items.push({
            id: termId + ":" + code + ":" + items.length,
            name: courseInfo(values[at]).name,
            time: time,
            location: get(/地点|教室/),
            seat: get(/座位/),
            examName: textVal(round.name)
          });
        }
      }
      if (!recognized && !/暂无|无.*安排|没有.*记录/.test(clean(s, body))) {
        fail("PAGE_CHANGED", "学校考试安排表发生变化");
      }
    }
    return ok(paginate(items, a));
  }

  // ==================== 选课适配（selection.*） ====================

  var SELECTION_FILTER_FIELDS = [
    {
      id: "category",
      label: "课程类别",
      value: function (row) { return row.fields.lb || row.fields.kclbmc || ""; }
    },
    {
      id: "property",
      label: "课程属性",
      value: function (row) { return row.fields.kcsx || ""; }
    },
    {
      id: "teacher",
      label: "授课教师",
      value: function (row) { return row.course.teacher || ""; }
    }
  ];

  function formString(fields) {
    var parts = [];
    var keys = Object.keys(fields || {});
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = fields[k];
      parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(v == null ? "" : String(v)));
    }
    return parts.join("&");
  }

  async function encryptedParams(s, fields) {
    var params = formString(fields);
    var key = (await queryRequest(s, "/frame/homepage?method=getTempDeskey", null, "UTF-8")).trim();
    var timestamp = (await queryRequest(s, "/frame/homepage?method=getTempNowtime", null, "UTF-8")).trim();
    if (!key || key.length > 64 || !timestamp || timestamp.length > 64) {
      fail("PAGE_CHANGED", "学校选课加密参数无效");
    }
    var token = await s.crypto.digest(
      "MD5",
      (await s.crypto.digest("MD5", params)) + (await s.crypto.digest("MD5", timestamp))
    );
    var b64 = await s.crypto.base64(encodeDes(params, key));
    return { params: b64, token: token, timestamp: timestamp };
  }

  function isRateLimitedBody(body) {
    return /请求太过频繁|无效的访问请求|璇锋眰澶繃棰戠箒|鏃犳晥鐨勮闂姹/.test(String(body || ""));
  }

  async function mutationRequest(s, path, form) {
    var res = await s.http({
      url: BASE_URL + path,
      method: "POST",
      form: form,
      purpose: "mutation",
      sameOriginReferer: true,
      charset: "UTF-8"
    });
    if (isSessionExpiredResponse(res)) {
      fail("SESSION_EXPIRED", "学校登录已过期，请重新登录");
    }
    if (isRateLimitedBody(res.body)) {
      fail("NETWORK_RETRYABLE", "学校教务请求过于频繁，请稍后重试");
    }
    if (res.status !== 200 || String(res.url || "").indexOf(BASE_URL + "/jw/common/") !== 0) {
      fail("RESULT_UNKNOWN", "学校尚未确认选退课结果，请刷新已选课程");
    }
    return res.body || "";
  }

  function namedCells(s, rowHtml) {
    var fields = {};
    var cellHtml = {};
    var cells = s.html.select("<table><tr>" + rowHtml + "</tr></table>", "td[id]");
    for (var i = 0; i < cells.length; i++) {
      var idAttr = cells[i].attributes && cells[i].attributes.id;
      var m = /^tr\d+_(.+)$/.exec(idAttr || "");
      if (m && m[1] !== "__proto__" && m[1] !== "constructor" && m[1] !== "prototype") {
        fields[m[1]] = clean(s, cells[i].text);
        cellHtml[m[1]] = String(cells[i].html || "");
      }
    }
    return { fields: fields, cellHtml: cellHtml };
  }

  function dataRows(s, body) {
    if (isRateLimitedBody(body)) {
      fail("NETWORK_RETRYABLE", "学校教务请求过于频繁，请稍后重试");
    }
    var all = tableRows(s, body);
    var result = [];
    for (var i = 0; i < all.length; i++) {
      var parsed = namedCells(s, all[i].row.html);
      if (parsed.fields.kcdm || parsed.fields.skbjdm) {
        result.push({ row: all[i].row, cells: all[i].cells, fields: parsed.fields, cellHtml: parsed.cellHtml });
      }
    }
    var totalMatch =
      /\b(?:totalRecord|totalRows)\s*[:=]\s*['"]?(\d+)/.exec(body) ||
      /showTotalRecord\(\s*['"]\d+['"]\s*,\s*['"]?(\d+)/.exec(body);
    var total = totalMatch ? Number(totalMatch[1]) : undefined;
    if (!result.length && total !== 0 && !/无.*记录|没有.*记录|暂无/.test(clean(s, body))) {
      fail("PAGE_CHANGED", "学校课程表格式发生变化");
    }
    return { result: result, total: total };
  }

  async function tableRowsPaged(s, initialPath, form) {
    var output = [];
    var visited = {};
    var visitedCount = 0;
    var seenAcrossPages = {};
    var tidMatch = /[?&]tableId=(\d+)/.exec(initialPath);
    if (!tidMatch) fail("PAGE_CHANGED", "缺少课程表编号");
    var tableId = tidMatch[1];
    var path = initialPath;
    var declaredTotal = 0;

    while (path) {
      if (visited[path] || visitedCount >= 50) {
        fail("PAGE_CHANGED", "学校课程分页循环或数量异常");
      }
      visited[path] = true;
      visitedCount++;
      var body = await queryRequest(s, path, form, "GB18030");
      var page = dataRows(s, body);
      if (page.total !== undefined && page.total > declaredTotal) {
        declaredTotal = page.total;
      }
      var pageKeys = {};
      for (var i = 0; i < page.result.length; i++) {
        var r = page.result[i];
        var key = [r.fields.kcdm || "", r.fields.skbjdm || "", r.fields.skbzdm || ""].join(":");
        if (seenAcrossPages[key]) {
          fail("PAGE_CHANGED", "学校课程分页包含重复记录");
        }
        pageKeys[key] = true;
        output.push(r);
      }
      var pageKeyList = Object.keys(pageKeys);
      for (var ki = 0; ki < pageKeyList.length; ki++) {
        seenAcrossPages[pageKeyList[ki]] = true;
      }
      var links = s.html.select(body, "a[href]").filter(function (a) {
        var rel = (a.attributes && a.attributes.rel) || "";
        return rel === "next" || /^(?:下一页|下页|Next)$/i.test(textVal(a.text));
      });
      if (links.length > 1) {
        fail("PAGE_CHANGED", "学校下一页入口不唯一");
      }
      path = (links[0] && links[0].attributes && links[0].attributes.href) || "";
      if (path) {
        if (path.indexOf(BASE_URL + "/") === 0) {
          path = path.slice(BASE_URL.length);
        }
        path = path
          .replace(/^(?:\.\/)?DataTable\.jsp\?/, "/taglib/DataTable.jsp?")
          .replace(/^\.\.\/taglib\//, "/taglib/");
        var nextTid = /[?&]tableId=(\d+)/.exec(path);
        if (!/^\/taglib\/DataTable\.jsp\?[^#]*$/.test(path) || !nextTid || nextTid[1] !== tableId) {
          fail("UNTRUSTED_URL", "课程分页地址不属于当前查询");
        }
      }
    }
    if (declaredTotal > output.length) {
      fail("PAGE_CHANGED", "学校课程表有未加载的分页，请使用学校网页核对");
    }
    return output;
  }

  function splitScopes(fields) {
    var rawCodes = textVal(fields && fields.kcfw);
    if (!rawCodes) return [{ code: "", label: "" }];
    var rawLabels = textVal(fields && fields.kcfwmc);
    var codes = rawCodes.split(",");
    var labels = rawLabels ? rawLabels.split(",") : [];
    var scopes = [];
    var seen = {};
    for (var i = 0; i < codes.length; i++) {
      var code = textVal(codes[i]);
      if (!code || seen[code]) continue;
      seen[code] = true;
      var label = textVal(labels[i]) || code;
      scopes.push({ code: code, label: label });
    }
    return scopes.length ? scopes : [{ code: "", label: "" }];
  }

  function njzyForScope(fields, kcfw) {
    if (kcfw === "zxggrx" || kcfw === "tspyggrx") return "";
    var nj = textVal(fields && fields.nj);
    var zydm = textVal(fields && fields.zydm);
    return nj && zydm ? nj + "|" + zydm : "";
  }

  function parseIntSafe(value) {
    var text = textVal(value);
    return /^\d{1,6}$/.test(text) ? Number(text) : undefined;
  }

  function parseCapacityAndSelected(fields) {
    var capacity = parseIntSafe(fields.xkrssx || fields.rsxz || fields.xxrs);
    var selected;
    var xkrsText = textVal(fields.xkrs);
    var xkrsMatch = /^(\d{1,6})(?:\s*\/\s*\d+)?$/.exec(xkrsText);
    if (xkrsMatch) {
      selected = Number(xkrsMatch[1]);
    } else {
      selected = parseIntSafe(fields.yxrs);
      if (selected === undefined && capacity !== undefined) {
        var remaining = parseIntSafe(fields.kxrs);
        if (remaining !== undefined && capacity >= remaining) {
          selected = capacity - remaining;
        }
      }
    }
    var out = {};
    if (capacity !== undefined) out.capacity = capacity;
    if (selected !== undefined) out.selected = selected;
    return out;
  }

  async function fetchSelectionWindow(s, requestedRoundId) {
    var raw = parseJson(await queryRequest(s, "/jw/common/getWsxkTimeRange.action?xktype=2", {}, "UTF-8"));
    var f = raw.result;
    if (typeof f === "string") f = parseJson(f);
    if (!f || typeof f !== "object" || Array.isArray(f)) {
      if (/未开放|未.*选课|不是.*选课|无.*轮次|尚未定义/.test(textVal(raw.message))) {
        var closedRound = { id: "2:closed", name: "选课未开放", termId: "", open: false, kcfw: "", fields: {} };
        if (requestedRoundId && requestedRoundId !== closedRound.id) {
          fail("NOT_OPEN", "选课轮次已变化，请刷新列表");
        }
        return { rounds: [closedRound], selected: requestedRoundId ? closedRound : null };
      }
      fail("PAGE_CHANGED", "学校选课轮次格式发生变化");
    }
    var termId = textVal(f.xn) + "-" + textVal(f.xqM != null ? f.xqM : f.xq);
    termParts(termId);
    var student = await queryStudent(s);
    if (textVal(f.xh) && textVal(f.xh) !== student.studentKey) {
      fail("SESSION_EXPIRED", "选课账号发生变化，请重新登录");
    }
    var lcid = textVal(f.lcid) || "closed";
    var isOpen = String(raw.status) === "200" && String(f.isValidTimerange) === "1" && !!textVal(f.lcid);
    var baseName = textVal(f.lcmc) || (textVal(f.xnxqDesc) ? textVal(f.xnxqDesc) + "选课" : "网上选课");
    var scopes = splitScopes(f);
    var rounds = scopes.map(function (scope) {
      return {
        id: scope.code ? "2:" + termId + ":" + lcid + ":" + scope.code : "2:" + termId + ":" + lcid,
        name: scope.label ? baseName + " · " + scope.label : baseName,
        termId: termId,
        open: isOpen,
        kcfw: scope.code,
        fields: f
      };
    });
    if (requestedRoundId) {
      var found = null;
      for (var i = 0; i < rounds.length; i++) {
        if (rounds[i].id === requestedRoundId) {
          found = rounds[i];
          break;
        }
      }
      if (!found) {
        fail("NOT_OPEN", "选课轮次已变化，请刷新列表");
      }
      return { rounds: rounds, selected: found };
    }
    return { rounds: rounds, selected: null };
  }

  async function requireOpenRound(s, roundId) {
    var win = await fetchSelectionWindow(s, roundId);
    if (!win.selected || !win.selected.open) {
      fail("NOT_OPEN", "当前时间不是有效的选课时间区段");
    }
    return win.selected;
  }

  async function fetchCourses(s, round) {
    var f = round.fields;
    var student = await queryStudent(s);
    var tp = termParts(round.termId);
    var kcfw = round.kcfw || "";
    var data = await tableRowsPaged(s, "/taglib/DataTable.jsp?tableId=2568", {
      xktype: "2",
      xh: student.studentKey,
      xn: tp.xn,
      xq: tp.xq,
      nj: textVal(f.nj),
      zydm: textVal(f.zydm),
      yxbdm: textVal(f.yxbdm),
      lcid: textVal(f.lcid),
      kcfw: kcfw,
      _kcfw: kcfw,
      njzy: njzyForScope(f, kcfw),
      initQry: "0",
      kcmc: "",
      lbgl: "",
      kcsx: ""
    });
    return data.map(function (item) {
      var v = item.fields;
      var opHtml = item.cellHtml && typeof item.cellHtml.operation === "string" ? item.cellHtml.operation : null;
      var xsbjdmMatch = opHtml ? /\bxsbjdm\s*=\s*['"]([^'"]*)['"]/i.exec(opHtml) : null;
      var xsbjdm = xsbjdmMatch ? xsbjdmMatch[1] : "";
      var isView = opHtml ? /\bisview\s*=\s*['"]1['"]/i.test(opHtml) : false;
      var canCancel = opHtml ? /cancelElectiveCourse\s*\(/i.test(opHtml) : false;
      var name = courseInfo(textVal(v.kcmc || v.kc)).name;
      if (!name) {
        for (var ci = 0; ci < item.cells.length; ci++) {
          var parsed = courseInfo(clean(s, item.cells[ci].text));
          if (parsed.code === v.kcdm && parsed.name) {
            name = parsed.name;
            break;
          }
        }
      }
      if (!v.kcdm || !name) {
        fail("PAGE_CHANGED", "课程缺少标识或名称");
      }
      var cap = parseCapacityAndSelected(v);
      var course = {
        id: v.kcdm,
        name: name,
        roundId: round.id,
        teacher: v.rkjs || v.jsmc || "",
        time: v.sksj || "",
        location: v.skdd || "",
        credits: v.xf || ""
      };
      if (cap.capacity !== undefined) course.capacity = cap.capacity;
      if (cap.selected !== undefined) course.selected = cap.selected;
      return {
        fields: v,
        xsbjdm: xsbjdm,
        isView: isView,
        hasOperationCell: opHtml !== null,
        canCancel: canCancel,
        course: course
      };
    });
  }

  async function buildFilterModel(s, round, rowsData) {
    var groups = [];
    for (var fi = 0; fi < SELECTION_FILTER_FIELDS.length; fi++) {
      var field = SELECTION_FILTER_FIELDS[fi];
      var optionMap = {};
      for (var ri = 0; ri < rowsData.length; ri++) {
        var val = textVal(field.value(rowsData[ri]));
        if (val && val !== "-") optionMap[val] = val;
      }
      var keys = Object.keys(optionMap).sort();
      if (keys.length) {
        groups.push({
          id: field.id,
          label: field.label,
          kind: "multi",
          options: keys.map(function (k) { return { value: k, label: optionMap[k] }; })
        });
      }
    }
    var student = await queryStudent(s);
    var revision = await s.crypto.digest(
      "SHA-256",
      JSON.stringify([BASE_URL, student.studentId, round.id, groups])
    );
    return { roundId: round.id, revision: revision, groups: groups };
  }

  function matchFilters(model, chosen) {
    var stale = function () {
      fail("STALE_CONTEXT", "筛选项已变化，请刷新课程筛选");
    };
    if (!chosen) return function () { return true; };
    if (chosen.revision !== model.revision) stale();
    var valuesMap = chosen.values || {};
    var chosenKeys = Object.keys(valuesMap);
    for (var i = 0; i < chosenKeys.length; i++) {
      var key = chosenKeys[i];
      var selectedValues = valuesMap[key] || [];
      var group = null;
      for (var gi = 0; gi < model.groups.length; gi++) {
        if (model.groups[gi].id === key) {
          group = model.groups[gi];
          break;
        }
      }
      if (!group) stale();
      for (var vi = 0; vi < selectedValues.length; vi++) {
        var foundOpt = false;
        for (var oi = 0; oi < group.options.length; oi++) {
          if (group.options[oi].value === selectedValues[vi]) {
            foundOpt = true;
            break;
          }
        }
        if (!foundOpt) stale();
      }
    }
    return function (row) {
      for (var ci = 0; ci < chosenKeys.length; ci++) {
        var ck = chosenKeys[ci];
        var allowed = valuesMap[ck] || [];
        if (!allowed.length) continue;
        var field = null;
        for (var fi = 0; fi < SELECTION_FILTER_FIELDS.length; fi++) {
          if (SELECTION_FILTER_FIELDS[fi].id === ck) {
            field = SELECTION_FILTER_FIELDS[fi];
            break;
          }
        }
        if (!field || allowed.indexOf(textVal(field.value(row))) < 0) return false;
      }
      return true;
    };
  }

  async function fetchSectionData(s, round, courseId) {
    var list = await fetchCourses(s, round);
    var courseRow = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].course.id === courseId) {
        courseRow = list[i];
        break;
      }
    }
    if (!courseRow) {
      fail("VALIDATION_FAILED", "课程已变化，请刷新可选列表");
    }
    var f = round.fields;
    var v = courseRow.fields;
    var student = await queryStudent(s);
    var tp = termParts(round.termId);
    var kcfw = round.kcfw || "";
    var njzy = njzyForScope(f, kcfw);
    var xsbjdm = courseRow.xsbjdm || "";
    var query = {
      kcdm: courseId,
      xh: student.studentKey,
      xn: tp.xn,
      xq: tp.xq,
      nj: textVal(f.nj),
      zydm: textVal(f.zydm),
      kclb1: v.kclb1 || "",
      kclb2: v.kclb2 || "",
      khfs: v.khfs || "",
      xf: v.xf || "",
      xktype: "2",
      lcid: textVal(f.lcid),
      xxkckzfs: textVal(f.xxkckzfs),
      yxsjct: textVal(f.yxsjct),
      kcfw: kcfw,
      checked: "false",
      skbjdm: "",
      xsbjdm: xsbjdm,
      yxkzyfxxk: textVal(f.yxkzyfxxk),
      isbuybook: v.is_buy_book || "",
      iscx: v.is_cx || "",
      isyxtj: v.is_yxtj || "",
      kclb3: v.kclb3 || "",
      xfsx: textVal(f.xfsx),
      mssx: textVal(f.mssx)
    };
    var encoded = await encryptedParams(s, query);
    var prompt = await queryRequest(
      s,
      "/student/report/wsxk.zx_promt.jsp?" + formString(encoded),
      null,
      "GB18030"
    );
    var defaults = s.html.form(prompt, "#ActionForm") || {};
    var formKeys = Object.keys(defaults);
    if (!formKeys.some(function (k) { return k.indexOf("electiveCourseForm.") === 0; })) {
      fail("PAGE_CHANGED", "学校选课确认表单发生变化");
    }
    var expectedPairs = {
      xn: tp.xn,
      xq: tp.xq,
      xh: student.studentKey,
      kcdm: courseId,
      lcid: textVal(f.lcid)
    };
    var pairKeys = Object.keys(expectedPairs);
    for (var pi = 0; pi < pairKeys.length; pi++) {
      var pk = pairKeys[pi];
      if (defaults["electiveCourseForm." + pk] !== expectedPairs[pk]) {
        fail("STALE_CONTEXT", "选课确认表单与当前账号或轮次不一致");
      }
    }
    defaults["electiveCourseForm.njzy"] = njzy;
    var dtQuery = formString({
      xn: tp.xn,
      xq_m: tp.xq,
      xh: student.studentKey,
      kcdm: courseId,
      skbjdm: "",
      xktype: "2",
      kcfw: kcfw,
      isyxkc: "false",
      lcid: textVal(f.lcid),
      xsbjdm: xsbjdm
    });
    var data = await tableRowsPaged(s, "/taglib/DataTable.jsp?tableId=6142&" + dtQuery, defaults);
    var groupOrder = [];
    var groups = {};
    for (var di = 0; di < data.length; di++) {
      var item = data[di];
      var sf = item.fields;
      if (!sf.skbjdm || (sf.kcdm && sf.kcdm !== courseId)) {
        fail("PAGE_CHANGED", "教学班标识与课程不匹配");
      }
      var groupKey = "k:" + sf.skbjdm;
      if (!groups[groupKey]) {
        groups[groupKey] = [];
        groupOrder.push(groupKey);
      }
      groups[groupKey].push(item);
    }
    var sections = groupOrder.map(function (groupKey) {
      var rows = groups[groupKey];
      var primary = rows[0];
      for (var ri = 0; ri < rows.length; ri++) {
        var rChk = rows[ri].cellHtml && rows[ri].cellHtml.ischk ? rows[ri].cellHtml.ischk : "";
        if (/<input\b/i.test(rChk)) {
          primary = rows[ri];
          break;
        }
      }
      var pf = primary.fields;
      var primaryChk = primary.cellHtml && primary.cellHtml.ischk ? primary.cellHtml.ischk : "";
      var chkMatch = /chksfxjc\(\s*['"]([^'"]*)['"]\s*\)/i.exec(primaryChk);
      var chksfxjc = chkMatch ? chkMatch[1] : "0";
      var teachers = [];
      var times = [];
      var locations = [];
      var addDistinct = function (list, val) {
        var t = textVal(val);
        if (t && list.indexOf(t) < 0) list.push(t);
      };
      for (var gi = 0; gi < rows.length; gi++) {
        var gf = rows[gi].fields;
        addDistinct(teachers, gf.rkjs || gf.jsmc || "");
        addDistinct(times, gf.sksj || "");
        addDistinct(locations, gf.skdd || "");
      }
      var displayName;
      if (pf.skbjmc && pf.xqmc && pf.skbjmc.indexOf(pf.xqmc) < 0) {
        displayName = pf.skbjmc + " (" + pf.xqmc + ")";
      } else if (pf.skbjmc) {
        displayName = pf.skbjmc;
      } else if (pf.xqmc) {
        displayName = pf.skbjdm + " (" + pf.xqmc + ")";
      } else {
        displayName = pf.skbjdm;
      }
      var cap = parseCapacityAndSelected(pf);
      var section = {
        id: pf.skbjdm,
        courseId: courseId,
        name: displayName,
        teacher: teachers.join("、"),
        time: times.join("；"),
        location: locations.join("；")
      };
      if (cap.capacity !== undefined) section.capacity = cap.capacity;
      if (cap.selected !== undefined) section.selected = cap.selected;
      return { fields: pf, chksfxjc: chksfxjc, section: section };
    });
    return { course: courseRow, defaults: defaults, njzy: njzy, sections: sections };
  }

  function parseEnrolled(s, body) {
    var tables = s.html.select(body, "#reportArea");
    var table = tables[0];
    if (!table) {
      if (/暂无|没有.*选课|无.*记录/.test(clean(s, body))) return [];
      fail("PAGE_CHANGED", "学校已选课程表发生变化");
    }
    var all = tableRows(s, "<table>" + table.html + "</table>");
    var heads = all[0]
      ? all[0].cells.map(function (c) { return clean(s, c.text).replace(/\s/g, ""); })
      : [];
    var at = heads.indexOf("课程");
    var sectionAt = heads.indexOf("上课班级");
    if (at < 0 || sectionAt < 0) {
      fail("PAGE_CHANGED", "已选课程缺少课程和教学班标识");
    }
    var timeHeadAt = heads.findIndex(function (h) { return /上课时间/.test(h); });
    var shiftedTimeAt = timeHeadAt < 0 ? -1 : timeHeadAt + (heads.indexOf("人数") >= 0 ? 2 : 0);
    var teacherAt = heads.indexOf("任课教师");
    var creditsAt = heads.indexOf("学分");
    var output = [];
    for (var i = 0; i < all.length; i++) {
      var row = all[i].row;
      var cells = all[i].cells;
      var cls = (row.attributes && row.attributes.class) || "";
      if (cls.split(/\s/).indexOf("H") >= 0 || cells.length <= sectionAt) continue;
      var cellHtml = cells[at].html || "";
      var info = courseInfo(clean(s, cells[at].text));
      var internalMatch = /showCourseInfo\(\s*['"]([^'"]+)['"]\s*\)/.exec(cellHtml);
      var sectionId = clean(s, cells[sectionAt].text);
      var courseId = (internalMatch && internalMatch[1]) || info.code;
      if (!courseId || !sectionId || sectionId === "上课班级") continue;
      var entry = {
        id: courseId + ":" + sectionId,
        courseId: courseId,
        sectionId: sectionId,
        name: info.name,
        teacher: teacherAt < 0 ? "" : clean(s, (cells[teacherAt] && cells[teacherAt].text) || ""),
        credits: creditsAt < 0 ? "" : clean(s, (cells[creditsAt] && cells[creditsAt].text) || ""),
        time: shiftedTimeAt < 0 ? "" : clean(s, (cells[shiftedTimeAt] && cells[shiftedTimeAt].text) || "")
      };
      output.push(entry);
    }
    return output;
  }

  async function fetchEnrolled(s) {
    return parseEnrolled(s, await queryRequest(s, "/student/wsxk.zxjg.jsp", null, "GB18030"));
  }

  function matchesEnrollment(e, courseId, sectionId) {
    return (
      e.sectionId === sectionId &&
      (e.courseId === courseId || e.sectionId.indexOf(courseId + "-") === 0)
    );
  }

  function mapSelectionErrorMessage(message, isPrecheck) {
    var msg = textVal(message);
    if (/冲突/.test(msg)) fail("CONFLICT", msg);
    if (/学分.*[限超]|超过.*学分/.test(msg)) fail("CREDIT_LIMIT", msg);
    if (/人数|名额|已满|上限/.test(msg)) fail("NO_CAPACITY", msg);
    if (/未开放|关闭|不在.*区段|不是有效的.*时间|选课时间/.test(msg)) fail("NOT_OPEN", msg);
    if (isPrecheck) fail("VALIDATION_FAILED", msg || "当前课程暂不可选");
  }

  async function mutateSelection(s, args, isDrop) {
    var a = args || {};
    var round = await requireOpenRound(s, a.roundId);
    var prior = await fetchEnrolled(s);
    var previous = null;
    for (var i = 0; i < prior.length; i++) {
      if (matchesEnrollment(prior[i], a.courseId, a.sectionId)) {
        previous = prior[i];
        break;
      }
    }
    if (!isDrop && previous) {
      fail("ALREADY_SELECTED", "该教学班已在已选列表中");
    }
    if (isDrop && (!previous || a.enrollmentId !== previous.id)) {
      fail("VALIDATION_FAILED", "已选课程已变化，请刷新后操作");
    }
    var student = await queryStudent(s);
    var tp = termParts(round.termId);
    var lcid = textVal(round.fields.lcid);
    var form;

    if (isDrop) {
      var list = await fetchCourses(s, round);
      var record = null;
      for (var li = 0; li < list.length; li++) {
        if (list[li].fields.kcdm === a.courseId && list[li].fields.skbjdm === a.sectionId) {
          record = list[li];
          break;
        }
      }
      if (!record || (record.hasOperationCell && !record.canCancel)) {
        fail("NOT_OPEN", "该已选课程未提供可退入口，请使用学校网页核对");
      }
      form = {
        xn: tp.xn,
        xq: tp.xq,
        xh: student.studentKey,
        kcdm: a.courseId,
        skbjdm: a.sectionId,
        skbzdm: record.fields.skbzdm || "",
        lcid: lcid,
        xktype: "2"
      };
    } else {
      var checkRaw = parseJson(
        await queryRequest(
          s,
          "/jw/common/isSelectableSkbjdm.action",
          { xn: tp.xn, xq_m: tp.xq, xh: student.studentKey, kcdm: a.courseId },
          "UTF-8"
        )
      );
      if (String(checkRaw.status) !== "200") {
        mapSelectionErrorMessage(checkRaw.message, true);
      }
      var current = await fetchSectionData(s, round, a.courseId);
      var targetSection = null;
      for (var si = 0; si < current.sections.length; si++) {
        if (current.sections[si].section.id === a.sectionId) {
          targetSection = current.sections[si];
          break;
        }
      }
      if (!targetSection) {
        fail("VALIDATION_FAILED", "教学班已变化，请刷新后选择");
      }
      form = {};
      var defKeys = Object.keys(current.defaults);
      for (var dk = 0; dk < defKeys.length; dk++) {
        var key = defKeys[dk];
        if (key === "buy_book_radio") continue;
        var outKey = key.indexOf("electiveCourseForm.") === 0
          ? key.slice("electiveCourseForm.".length)
          : key;
        form[outKey] = current.defaults[key];
      }
      if (
        form.is_buy_book === "1" ||
        current.course.fields.is_buy_book === "1" ||
        targetSection.chksfxjc === "1" ||
        targetSection.fields.yxsyxkb === "1" ||
        Number(form.xk_points || 0) > 0
      ) {
        fail("UNSUPPORTED", "该课程需要确认教材或选课币，请在学校网页完成");
      }
      form.xn = tp.xn;
      form.xq = tp.xq;
      form.xh = student.studentKey;
      form.kcdm = a.courseId;
      form.skbjdm = a.sectionId;
      form.skbzdm = targetSection.fields.skbzdm || "";
      form.lcid = lcid;
      form.xktype = "2";
      form.kcfw = round.kcfw || "";
      form.njzy = current.njzy;
      form.is_checkTime = "1";
      form.is_buy_book = "0";
      form.is_cx = current.course.fields.is_cx === "1" ? "1" : "0";
      form.is_yxtj = current.course.fields.is_yxtj === "0" ? "0" : "1";
      form.outnumber = targetSection.fields.outnumber || "0";
      form.zfx_m = targetSection.fields.zfx_m || "0";
      form.xk_points = form.xk_points || "0";
    }

    var encrypted = await encryptedParams(s, form);
    var response;
    var match = null;
    try {
      var body = await mutationRequest(
        s,
        "/jw/common/" + (isDrop ? "cancelElectiveCourse.action" : "saveElectiveCourse.action"),
        encrypted
      );
      response = parseJson(body);
      var after = await fetchEnrolled(s);
      for (var ai = 0; ai < after.length; ai++) {
        if (matchesEnrollment(after[ai], a.courseId, a.sectionId)) {
          match = after[ai];
          break;
        }
      }
      if (String(response.status) === "200" && (isDrop ? !match : !!match)) {
        var receipt = {
          confirmed: true,
          message: isDrop ? "已确认退课结果" : "已确认选课结果"
        };
        if (!isDrop && match) receipt.enrollment = match;
        return ok(receipt);
      }
      if (isDrop ? !match : !!match) {
        fail("RESULT_UNKNOWN", "学校应答与已选结果不一致，请核对已选列表");
      }
    } catch (e) {
      if (e && (e.code === "SESSION_EXPIRED" || e.code === "NETWORK_RETRYABLE")) throw e;
      fail("RESULT_UNKNOWN", "选退课结果尚未确认，请刷新已选课程后再操作");
    }
    if (String(response && response.status) !== "200") {
      mapSelectionErrorMessage(response && response.message, false);
    }
    fail("RESULT_UNKNOWN", "学校未确认单门课程的选退结果，请核对已选列表");
  }

  async function catalog(args, _ctx, s) {
    var win = await fetchSelectionWindow(s);
    var items = win.rounds.map(function (r) {
      var entry = { id: r.id, name: r.name, open: r.open };
      if (r.termId) entry.termId = r.termId;
      return entry;
    });
    return ok(paginate(items, args || {}));
  }

  async function filters(args, _ctx, s) {
    var a = args || {};
    var round = await requireOpenRound(s, a.roundId);
    return ok(await buildFilterModel(s, round, await fetchCourses(s, round)));
  }

  async function courses(args, _ctx, s) {
    var a = args || {};
    var round = await requireOpenRound(s, a.roundId);
    var rowsData = await fetchCourses(s, round);
    var accepts = matchFilters(await buildFilterModel(s, round, rowsData), a.filters);
    var seen = {};
    var list = [];
    for (var i = 0; i < rowsData.length; i++) {
      var row = rowsData[i];
      if (!accepts(row)) continue;
      if (seen[row.course.id]) continue;
      seen[row.course.id] = true;
      var c = row.course;
      if (a.keyword && c.name.indexOf(a.keyword) < 0 && c.id.indexOf(a.keyword) < 0) continue;
      if (a.teacher && (!c.teacher || c.teacher.indexOf(a.teacher) < 0)) continue;
      list.push(c);
    }
    return ok(paginate(list, a));
  }

  async function sections(args, _ctx, s) {
    var a = args || {};
    var round = await requireOpenRound(s, a.roundId);
    var data = await fetchSectionData(s, round, a.courseId);
    return ok(paginate(data.sections.map(function (r) { return r.section; }), a));
  }

  async function enrolled(args, _ctx, s) {
    return ok(paginate(await fetchEnrolled(s), args || {}));
  }

  async function selectCourse(args, _ctx, s) {
    return mutateSelection(s, args, false);
  }

  async function dropCourse(args, _ctx, s) {
    return mutateSelection(s, args, true);
  }

  globalThis.plugin = {
    auth: {
      start: start,
      resume: resume,
      refreshCaptcha: refreshCaptcha,
      validate: validate
    },
    study: {
      terms: terms,
      schedule: schedule,
      calendar: calendar,
      grades: grades,
      gradeDetails: gradeDetails,
      exams: exams
    },
    selection: {
      catalog: catalog,
      filters: filters,
      courses: courses,
      sections: sections,
      enrolled: enrolled,
      select: selectCourse,
      drop: dropCourse
    }
  };
})();
