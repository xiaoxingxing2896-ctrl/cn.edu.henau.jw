#!/usr/bin/env node
"use strict";

/**
 * 河南农业大学（cn.edu.henau.jw）离线选课 Mock 测试套件
 * 基于 jw.henau.edu.cn 实测抓包 HTML/JSON 结构，无需开放选课或真实写请求即可验证全部 selection.* 分支，
 * 并对照 app/src/main/assets/academic-plugin/contract.schema.json 校验返回结构。
 *
 * 用法：node plugins/cn.edu.henau.jw/test_selection_mock.js
 */

const assert = require("assert");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const PLUGIN_DIR = __dirname;
const REPO_ROOT = path.resolve(PLUGIN_DIR, "..", "..");
const INDEX_JS = path.join(PLUGIN_DIR, "index.js");
const MANIFEST_JSON = path.join(PLUGIN_DIR, "manifest.json");
const CONTRACT_SCHEMA_JSON = path.join(
  REPO_ROOT,
  "app",
  "src",
  "main",
  "assets",
  "academic-plugin",
  "contract.schema.json"
);
const MANIFEST_SCHEMA_JSON = path.join(
  REPO_ROOT,
  "app",
  "src",
  "main",
  "assets",
  "academic-plugin",
  "manifest.schema.json"
);

const contractSchema = fs.existsSync(CONTRACT_SCHEMA_JSON)
  ? JSON.parse(fs.readFileSync(CONTRACT_SCHEMA_JSON, "utf8"))
  : null;
const manifestSchema = fs.existsSync(MANIFEST_SCHEMA_JSON)
  ? JSON.parse(fs.readFileSync(MANIFEST_SCHEMA_JSON, "utf8"))
  : null;

// Minimal JSON Schema validator covering the keywords used in contract.schema.json / manifest.schema.json
function resolveRef(root, ref) {
  assert(ref.startsWith("#/"), `Unsupported $ref: ${ref}`);
  return ref
    .slice(2)
    .split("/")
    .reduce((obj, seg) => obj[seg], root);
}

function validateSchema(root, schema, value, loc) {
  if (schema.$ref) {
    return validateSchema(root, resolveRef(root, schema.$ref), value, loc);
  }
  if (schema.enum) {
    assert(schema.enum.includes(value), `${loc}: expected one of ${JSON.stringify(schema.enum)}, got ${JSON.stringify(value)}`);
  }
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const ok = types.some((t) => {
      if (t === "object") return value !== null && typeof value === "object" && !Array.isArray(value);
      if (t === "array") return Array.isArray(value);
      if (t === "integer") return typeof value === "number" && Number.isInteger(value);
      return typeof value === t;
    });
    assert(ok, `${loc}: expected type ${schema.type}, got ${typeof value} (${JSON.stringify(value)})`);
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined) assert(value.length >= schema.minLength, `${loc}: length < ${schema.minLength}`);
    if (schema.maxLength !== undefined) assert(value.length <= schema.maxLength, `${loc}: length > ${schema.maxLength}`);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined) assert(value >= schema.minimum, `${loc}: ${value} < ${schema.minimum}`);
    if (schema.maximum !== undefined) assert(value <= schema.maximum, `${loc}: ${value} > ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined) assert(value.length <= schema.maxItems, `${loc}: array too large`);
    if (schema.items) {
      value.forEach((item, i) => validateSchema(root, schema.items, item, `${loc}[${i}]`));
    }
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    if (schema.required) {
      for (const req of schema.required) {
        assert(Object.prototype.hasOwnProperty.call(value, req), `${loc}: missing required property '${req}'`);
      }
    }
    if (schema.properties) {
      for (const [k, v] of Object.entries(value)) {
        if (Object.prototype.hasOwnProperty.call(schema.properties, k)) {
          validateSchema(root, schema.properties[k], v, `${loc}.${k}`);
        } else if (schema.additionalProperties === false) {
          assert.fail(`${loc}: unexpected property '${k}'`);
        }
      }
    }
  }
}

function assertContract(method, response) {
  assert(response && response.ok === true, `${method}: expected ok=true, got ${JSON.stringify(response)}`);
  if (!contractSchema) return;
  const defName = contractSchema.methods[method];
  assert(defName, `Unknown contract method: ${method}`);
  validateSchema(contractSchema, { $ref: `#/$defs/${defName}` }, response.data, `${method}.data`);
}

// Reversible Kingo UTF-16 block DES decryptor to verify encrypted submission payloads
const IP = [58,50,42,34,26,18,10,2,60,52,44,36,28,20,12,4,62,54,46,38,30,22,14,6,64,56,48,40,32,24,16,8,57,49,41,33,25,17,9,1,59,51,43,35,27,19,11,3,61,53,45,37,29,21,13,5,63,55,47,39,31,23,15,7];
const FP = [40,8,48,16,56,24,64,32,39,7,47,15,55,23,63,31,38,6,46,14,54,22,62,30,37,5,45,13,53,21,61,29,36,4,44,12,52,20,60,28,35,3,43,11,51,19,59,27,34,2,42,10,50,18,58,26,33,1,41,9,49,17,57,25];
const PC1 = Array.from({ length: 7 }, (_, bit) => Array.from({ length: 8 }, (_2, byte) => 8 * (7 - byte) + bit + 1)).flat();
const PC2 = [14,17,11,24,1,5,3,28,15,6,21,10,23,19,12,4,26,8,16,7,27,20,13,2,41,52,31,37,47,55,30,40,51,45,33,48,44,49,39,56,34,53,46,42,50,36,29,32];
const E = [32,1,2,3,4,5,4,5,6,7,8,9,8,9,10,11,12,13,12,13,14,15,16,17,16,17,18,19,20,21,20,21,22,23,24,25,24,25,26,27,28,29,28,29,30,31,32,1];
const P = [16,7,20,21,29,12,28,17,1,15,23,26,5,18,31,10,2,8,24,14,32,27,3,9,19,13,30,6,22,11,4,25];
const S = [
  [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
  [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
  [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
  [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
  [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
  [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
  [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
  [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11]
];
function perm(val, w, pos) { return pos.reduce((out, p) => (out << 1n) | ((val >> BigInt(w - p)) & 1n), 0n); }
function u16Block(str) { let r = 0n; for (let i = 0; i < 4; i++) r = (r << 16n) | BigInt(i < str.length ? str.charCodeAt(i) : 0); return r; }
function keySchedule(key) {
  let k56 = perm(u16Block(key), 64, PC1), mask = (1n << 28n) - 1n;
  let l = k56 >> 28n, r = k56 & mask;
  return [1,1,2,2,2,2,2,2,1,2,2,2,2,2,2,1].map((n) => {
    const b = BigInt(n);
    l = ((l << b) | (l >> (28n - b))) & mask;
    r = ((r << b) | (r >> (28n - b))) & mask;
    return perm((l << 28n) | r, 56, PC2);
  });
}
function runDesBlock(block, keys) {
  const init = perm(block, 64, IP), mask = 0xffffffffn;
  let l = init >> 32n, r = init & mask;
  for (const k of keys) {
    const ex = perm(r, 32, E) ^ k;
    let sub = 0n;
    for (let i = 0; i < 8; i++) {
      const bits = Number((ex >> BigInt(42 - 6 * i)) & 63n);
      sub = (sub << 4n) | BigInt(S[i][(((bits >> 4) & 2) | (bits & 1)) * 16 + ((bits >> 1) & 15)]);
    }
    const nr = l ^ perm(sub, 32, P);
    l = r; r = nr;
  }
  return perm((r << 32n) | l, 64, FP);
}
function decodeKingoDes(hex, keyText) {
  const keyGroups = [];
  for (let ko = 0; ko < keyText.length; ko += 4) {
    keyGroups.push(keySchedule(keyText.slice(ko, ko + 4)).reverse());
  }
  keyGroups.reverse();
  const out = [];
  for (let i = 0; i < hex.length; i += 16) {
    let dec = BigInt("0x" + hex.slice(i, i + 16));
    for (const keys of keyGroups) {
      dec = runDesBlock(dec, keys);
    }
    for (let j = 3; j >= 0; j--) {
      const code = Number((dec >> BigInt(j * 16)) & 0xffffn);
      if (code !== 0) out.push(String.fromCharCode(code));
    }
  }
  return out.join("");
}
function decryptEncParams(form, keyText) {
  const hex = Buffer.from(form.params, "base64").toString("utf8");
  const qs = decodeKingoDes(hex, keyText);
  const md5 = (v) => crypto.createHash("md5").update(v, "utf8").digest("hex");
  const expectedToken = md5(md5(qs) + md5(form.timestamp));
  assert.strictEqual(form.token, expectedToken, "Encrypted MD5 token mismatch");
  return Object.fromEntries(new URLSearchParams(qs).entries());
}

// Minimal HTML parser helpers matching host-sdk.js behavior for HENAU tables & forms
function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&ensp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}
function parseAttrs(str) {
  const attrs = {};
  for (const m of String(str || "").matchAll(/([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  }
  return attrs;
}
function extractElements(html, tagName) {
  const re = new RegExp(`<${tagName}\\b([^>]*)>([\\s\\S]*?)<\\/${tagName}>`, "gi");
  const items = [];
  let m;
  while ((m = re.exec(html)) !== null) {
    items.push({ tag: tagName, attributes: parseAttrs(m[1]), html: m[2], text: stripTags(m[2]) });
  }
  return items;
}
function mockSelect(html, selector) {
  if (selector === "#reportArea") {
    const m = /<table\b([^>]*id=["']reportArea["'][^>]*)>([\s\S]*?)<\/table>/i.exec(html) ||
      /<div\b([^>]*id=["']reportArea["'][^>]*)>([\s\S]*?)<\/div>/i.exec(html);
    if (!m) return [];
    return [{ attributes: parseAttrs(m[1]), html: m[2], text: stripTags(m[2]) }];
  }
  if (selector === "tr") return extractElements(html, "tr");
  if (selector === "tr > td,tr > th") {
    const m = /<tr\b[^>]*>([\s\S]*?)<\/tr>/i.exec(html);
    const inner = m ? m[1] : html;
    const out = [];
    for (const cm of inner.matchAll(/<(td|th)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
      out.push({ tag: cm[1].toLowerCase(), attributes: parseAttrs(cm[2]), html: cm[3], text: stripTags(cm[3]) });
    }
    return out;
  }
  if (selector === "td[id]") {
    return extractElements(html, "td").filter((e) => e.attributes.id);
  }
  if (selector === "a[href]") {
    return extractElements(html, "a").filter((e) => e.attributes.href !== undefined);
  }
  if (selector === "table") return extractElements(html, "table");
  throw new Error(`Unsupported mock selector: ${selector}`);
}
function mockForm(html, _selector) {
  const out = {};
  for (const m of String(html || "").matchAll(/<input\b([^>]*)>/gi)) {
    const attrs = parseAttrs(m[1]);
    if (attrs.name) out[attrs.name] = attrs.value || "";
  }
  return out;
}

// Sanitized mock fixtures based on jw.henau.edu.cn HTML/JSON structure
const TEMP_DES_KEY = "HenauMockDesKey12345678";
const TEMP_NOW = "2026-12-28 09:00:01";
const STUDENT_KEY = "202600000001";
const STUDENT_ID = "2026000101";
const LCID = "10000000000000000000001";

function timeRangeJson(open) {
  return JSON.stringify({
    status: open ? "200" : "400",
    message: open ? "操作成功!" : "当前时间不是有效的选课时间区段！",
    result: JSON.stringify({
      xn: "2026", xqM: "1", xqName: "第二学期", lx: "2",
      qssj: "2026-12-28 09:00", jssj: "2026-12-31 12:00",
      isXjls: "0", xh: STUDENT_KEY, xnxqDesc: "2026-2027学年第二学期",
      isValidTimerange: open ? "1" : "0",
      yxsjct: "0", xxkckzfs: "0", yxkzyfxxk: "0",
      lcid: LCID, lcmc: "正选",
      nj: "2026", zydm: "0101", zymc: "测试专业",
      kcfw: "zxbnj,zxggrx",
      kcfwmc: "主修(本年级/专业),主修(公共任选)",
      yxbdm: "01", xfsx: "", mssx: ""
    })
  });
}

function dt2568Html(kcfw, includeDropSection, allowCancel) {
  var canCancel = allowCancel !== false;
  if (kcfw === "zxbnj") {
    var opHtml = includeDropSection
      ? `<a href='javascript:void(0)' isview='1' xsbjdm='01012601' onclick='parent.viewResume(this)'>查看</a>` +
        (canCancel ? ` | <a href='javascript:void(0)' onclick='parent.cancelElectiveCourse(this)'>退选</a>` : "")
      : `<a href='javascript:void(0)' isview='0' xsbjdm='01012601' onclick='parent.viewResume(this)'>选择</a>`;
    return `<table><tbody>
      <tr id="tr0">
        <td id="tr0_kc">[11002056]体育II</td><td id="tr0_xf">1.0</td><td id="tr0_lb">素质类/必修课</td>
        <td id="tr0_kcsx">通识类/普通课</td><td id="tr0_rkjs">陈老师</td>
        <td id="tr0_operation">${opHtml}</td>
        <td id="tr0_kcdm">11002056</td><td id="tr0_kclb1">01</td><td id="tr0_kclb2">12</td><td id="tr0_kclb3">14</td>
        <td id="tr0_khfs">01</td><td id="tr0_is_buy_book"></td><td id="tr0_is_cx"></td><td id="tr0_is_yxtj"></td>
        <td id="tr0_skbjdm">${includeDropSection ? "11002056-004" : ""}</td><td id="tr0_skbzdm"></td>
      </tr>
    </tbody></table><script>showTotalRecord('2568','1')</script>`;
  }
  if (kcfw === "zxggrx") {
    var op060050 = includeDropSection
      ? `<a href='javascript:void(0)' isview='1' onclick='parent.viewResume(this)'>查看</a>` +
        (canCancel ? ` | <a href='javascript:void(0)' onclick='parent.cancelElectiveCourse(this)'>退选</a>` : "")
      : `<a href='javascript:void(0)' isview='0' onclick='parent.viewResume(this)'>选择</a>`;
    return `<table><tbody>
      <tr id="tr0">
        <td id="tr0_kc">[01011077]转基因安全评价</td><td id="tr0_xf">2.0</td><td id="tr0_lb">公共课/选修课</td>
        <td id="tr0_kcsx">综合素质类/普通课</td><td id="tr0_rkjs"></td>
        <td id="tr0_operation"><a href='javascript:void(0)' isview='0' onclick='parent.viewResume(this)'>选择</a></td>
        <td id="tr0_kcdm">010261</td><td id="tr0_kclb1">03</td><td id="tr0_kclb2">01</td><td id="tr0_kclb3">16</td>
        <td id="tr0_khfs">02</td><td id="tr0_is_buy_book"></td><td id="tr0_is_cx"></td><td id="tr0_is_yxtj"></td>
        <td id="tr0_skbjdm"></td><td id="tr0_skbzdm"></td>
      </tr>
      <tr id="tr1">
        <td id="tr1_kc">[B06032116]金融学基础</td><td id="tr1_xf">2.0</td><td id="tr1_lb">公共课/选修课</td>
        <td id="tr1_kcsx">经管类/普通课</td><td id="tr1_rkjs">周老师</td>
        <td id="tr1_operation">${op060050}</td>
        <td id="tr1_kcdm">060050</td><td id="tr1_kclb1">03</td><td id="tr1_kclb2">01</td><td id="tr1_kclb3">16</td>
        <td id="tr1_khfs">02</td><td id="tr1_is_buy_book">${includeDropSection ? "0" : ""}</td><td id="tr1_is_cx"></td><td id="tr1_is_yxtj"></td>
        <td id="tr1_skbjdm">${includeDropSection ? "060050-001" : ""}</td><td id="tr1_skbzdm"></td>
      </tr>
      <tr id="tr2">
        <td id="tr2_kc">[9909999]需买教材课</td><td id="tr2_xf">1.0</td><td id="tr2_lb">公共课/选修课</td>
        <td id="tr2_kcsx">综合素质类/普通课</td><td id="tr2_rkjs">张三</td>
        <td id="tr2_operation"><a href='javascript:void(0)' isview='0' onclick='parent.viewResume(this)'>选择</a></td>
        <td id="tr2_kcdm">9909999</td><td id="tr2_kclb1">03</td><td id="tr2_kclb2">01</td><td id="tr2_kclb3">16</td>
        <td id="tr2_khfs">02</td><td id="tr2_is_buy_book">1</td><td id="tr2_is_cx"></td><td id="tr2_is_yxtj"></td>
        <td id="tr2_skbjdm"></td><td id="tr2_skbzdm"></td>
      </tr>
      <tr id="tr3">
        <td id="tr3_kc">[9909998]选课币课程</td><td id="tr3_xf">1.0</td><td id="tr3_lb">公共课/选修课</td>
        <td id="tr3_kcsx">综合素质类/普通课</td><td id="tr3_rkjs">李四</td>
        <td id="tr3_operation"><a href='javascript:void(0)' isview='0' onclick='parent.viewResume(this)'>选择</a></td>
        <td id="tr3_kcdm">9909998</td><td id="tr3_kclb1">03</td><td id="tr3_kclb2">01</td><td id="tr3_kclb3">16</td>
        <td id="tr3_khfs">02</td><td id="tr3_is_buy_book">0</td><td id="tr3_is_cx"></td><td id="tr3_is_yxtj"></td>
        <td id="tr3_skbjdm"></td><td id="tr3_skbzdm"></td>
      </tr>
      <tr id="tr4">
        <td id="tr4_kc">[12002001]信息素养</td><td id="tr4_xf">2.0</td><td id="tr4_lb">公共课/选修课</td>
        <td id="tr4_kcsx">综合素质类/普通课</td><td id="tr4_rkjs">毕老师</td>
        <td id="tr4_operation"><a href='javascript:void(0)' isview='0' onclick='parent.viewResume(this)'>选择</a></td>
        <td id="tr4_kcdm">12002001</td><td id="tr4_kclb1">03</td><td id="tr4_kclb2">01</td><td id="tr4_kclb3">16</td>
        <td id="tr4_khfs">02</td><td id="tr4_is_buy_book">0</td><td id="tr4_is_cx"></td><td id="tr4_is_yxtj"></td>
        <td id="tr4_skbjdm"></td><td id="tr4_skbzdm"></td>
      </tr>
      <tr id="tr5">
        <td id="tr5_kc">[9909997]主干教材课</td><td id="tr5_xf">1.0</td><td id="tr5_lb">公共课/选修课</td>
        <td id="tr5_kcsx">综合素质类/普通课</td><td id="tr5_rkjs">王五</td>
        <td id="tr5_operation"><a href='javascript:void(0)' isview='0' onclick='parent.viewResume(this)'>选择</a></td>
        <td id="tr5_kcdm">9909997</td><td id="tr5_kclb1">03</td><td id="tr5_kclb2">01</td><td id="tr5_kclb3">16</td>
        <td id="tr5_khfs">02</td><td id="tr5_is_buy_book">0</td><td id="tr5_is_cx"></td><td id="tr5_is_yxtj"></td>
        <td id="tr5_skbjdm"></td><td id="tr5_skbzdm"></td>
      </tr>
      <tr id="tr6">
        <td id="tr6_kc">[9909996]允许选课币班</td><td id="tr6_xf">1.0</td><td id="tr6_lb">公共课/选修课</td>
        <td id="tr6_kcsx">综合素质类/普通课</td><td id="tr6_rkjs">赵六</td>
        <td id="tr6_operation"><a href='javascript:void(0)' isview='0' onclick='parent.viewResume(this)'>选择</a></td>
        <td id="tr6_kcdm">9909996</td><td id="tr6_kclb1">03</td><td id="tr6_kclb2">01</td><td id="tr6_kclb3">16</td>
        <td id="tr6_khfs">02</td><td id="tr6_is_buy_book">0</td><td id="tr6_is_cx"></td><td id="tr6_is_yxtj"></td>
        <td id="tr6_skbjdm"></td><td id="tr6_skbzdm"></td>
      </tr>
    </tbody></table><script>showTotalRecord('2568','7')</script>`;
  }
  return `<table><tbody></tbody></table><script>showTotalRecord('2568','0')</script>`;
}

function promptFormHtml(kcdm, kcfw, xkPoints) {
  return `<form id="ActionForm">
    <input type="hidden" name="electiveCourseForm.xktype" value="2"/>
    <input type="hidden" name="electiveCourseForm.lcid" value="${LCID}"/>
    <input type="hidden" name="xxkckzfs" value="0"/>
    <input type="hidden" name="yxkzyfxxk" value="0"/>
    <input type="hidden" name="electiveCourseForm.yxsjct" value="0"/>
    <input type="hidden" name="electiveCourseForm.xn" value="2026"/>
    <input type="hidden" name="electiveCourseForm.xq" value="1"/>
    <input type="hidden" name="electiveCourseForm.xh" value="${STUDENT_KEY}"/>
    <input type="hidden" name="electiveCourseForm.nj" value="2026"/>
    <input type="hidden" name="electiveCourseForm.zydm" value="0101"/>
    <input type="hidden" name="electiveCourseForm.kcdm" value="${kcdm}"/>
    <input type="hidden" name="electiveCourseForm.skbjdm" value=""/>
    <input type="hidden" name="electiveCourseForm.skbzdm" value=""/>
    <input type="hidden" name="electiveCourseForm.is_checkTime" value="1"/>
    <input type="hidden" name="electiveCourseForm.zfx_m" value="0"/>
    <input type="hidden" name="electiveCourseForm.outnumber" value="0"/>
    <input type="hidden" name="xsszxq" value="4"/>
    <input type="hidden" name="xqdm" value=""/>
    <input type="hidden" name="kcmc" value=""/>
    <input type="hidden" name="electiveCourseForm.kcfw" value="${kcfw}"/>
    <input type="hidden" name="electiveCourseForm.njzy" value=""/>
    <input type="text" name="txt_skbjdm" value=""/>
    <input type="hidden" name="electiveCourseForm.xk_points" value="${xkPoints || "0"}"/>
    <input type="radio" name="buy_book_radio" value="0"/>
    <input type="hidden" name="electiveCourseForm.is_buy_book" value=""/>
    <input type="hidden" name="electiveCourseForm.is_cx" value=""/>
    <input type="hidden" name="electiveCourseForm.is_yxtj" value=""/>
  </form>`;
}

function dt6142Html(kcdm) {
  if (kcdm === "010261") {
    return `<table><tbody></tbody></table><script>showTotalRecord('6142','0')</script>`;
  }
  if (kcdm === "11002056") {
    return `<table><tbody>
      <tr id="tr0">
        <td id="tr0_skbjdm">11002056-004</td><td id="tr0_skbjmc">男子篮球班1 文30708</td>
        <td id="tr0_xqmc">文化路校区</td><td id="tr0_rkjs">陈老师</td>
        <td id="tr0_xkrssx">66</td><td id="tr0_xkrs">1/0</td><td id="tr0_kxrs">65</td>
        <td id="tr0_sksj">1-16周 三(7-8节)</td><td id="tr0_skdd">文化路校区操场</td>
        <td id="tr0_ischk"><input type='radio' name='radio' onclick="parent.chksfxjc('0')" /></td>
        <td id="tr0_skbzdm"></td><td id="tr0_outnumber">0</td><td id="tr0_yxsyxkb">0</td><td id="tr0_zfx_m">0</td>
      </tr>
    </tbody></table><script>showTotalRecord('6142','1')</script>`;
  }
  if (kcdm === "060050") {
    return `<table><tbody>
      <tr id="tr0">
        <td id="tr0_skbjdm">060050-001</td><td id="tr0_skbjmc"></td>
        <td id="tr0_xqmc">文化路校区</td><td id="tr0_rkjs">周老师</td>
        <td id="tr0_xkrssx">80</td><td id="tr0_xkrs">0/0</td><td id="tr0_kxrs">80</td>
        <td id="tr0_sksj">1-6周 四(9-11节)</td><td id="tr0_skdd">3#101</td>
        <td id="tr0_ischk"><input type='radio' name='radio' onclick="parent.chksfxjc('0')" /></td>
        <td id="tr0_skbzdm"></td><td id="tr0_outnumber">0</td><td id="tr0_yxsyxkb">0</td><td id="tr0_zfx_m">0</td>
      </tr>
      <tr id="tr1">
        <td id="tr1_skbjdm">060050-001</td><td id="tr1_skbjmc"></td>
        <td id="tr1_xqmc">文化路校区</td><td id="tr1_rkjs">杨老师</td>
        <td id="tr1_xkrssx">80</td><td id="tr1_xkrs">0/0</td><td id="tr1_kxrs">80</td>
        <td id="tr1_sksj">7-11周 四(9-11节)</td><td id="tr1_skdd">3#101</td>
        <td id="tr1_ischk"></td>
        <td id="tr1_skbzdm"></td><td id="tr1_outnumber">0</td><td id="tr1_yxsyxkb">0</td><td id="tr1_zfx_m">0</td>
      </tr>
    </tbody></table><script>showTotalRecord('6142','2')</script>`;
  }
  if (kcdm === "12002001") {
    return `<table><tbody>
      <tr id="tr0">
        <td id="tr0_skbjdm">12002001-002</td><td id="tr0_skbjmc"></td>
        <td id="tr0_xqmc">文化路校区</td><td id="tr0_rkjs">毕老师</td>
        <td id="tr0_xkrssx">120</td><td id="tr0_xkrs">62/0</td><td id="tr0_kxrs">58</td>
        <td id="tr0_sksj">1-12周 一(9-10节)</td><td id="tr0_skdd">推广310</td>
        <td id="tr0_ischk"><input type='radio' name='radio' onclick="parent.chksfxjc('0')" /></td>
        <td id="tr0_skbzdm"></td><td id="tr0_outnumber">0</td><td id="tr0_yxsyxkb">0</td><td id="tr0_zfx_m">0</td>
      </tr>
      <tr id="tr1">
        <td id="tr1_skbjdm">12002001-002</td><td id="tr1_skbjmc"></td>
        <td id="tr1_xqmc">文化路校区</td><td id="tr1_rkjs">毕老师</td>
        <td id="tr1_xkrssx">120</td><td id="tr1_xkrs">62/0</td><td id="tr1_kxrs">58</td>
        <td id="tr1_sksj">13-16周 一(9-10节)</td><td id="tr1_skdd">图书馆（文）电子阅览室</td>
        <td id="tr1_ischk"></td>
        <td id="tr1_skbzdm"></td><td id="tr1_outnumber">0</td><td id="tr1_yxsyxkb">0</td><td id="tr1_zfx_m">0</td>
      </tr>
    </tbody></table><script>showTotalRecord('6142','2')</script>`;
  }
  return `<table><tbody>
    <tr id="tr0">
      <td id="tr0_skbjdm">${kcdm}-001</td><td id="tr0_skbjmc"></td>
      <td id="tr0_xqmc">文化路校区</td><td id="tr0_rkjs">教师</td>
      <td id="tr0_xkrssx">50</td><td id="tr0_xkrs">10/0</td><td id="tr0_kxrs">40</td>
      <td id="tr0_sksj">1-16周 五(1-2节)</td><td id="tr0_skdd">1#101</td>
      <td id="tr0_ischk"><input type='radio' name='radio' onclick="parent.chksfxjc('${kcdm === "9909997" ? "1" : "0"}')" /></td>
      <td id="tr0_skbzdm"></td><td id="tr0_outnumber">0</td><td id="tr0_yxsyxkb">${kcdm === "9909996" ? "1" : "0"}</td><td id="tr0_zfx_m">0</td>
    </tr>
  </tbody></table><script>showTotalRecord('6142','1')</script>`;
}

function zxjgHtml(enrolledList) {
  const rows = enrolledList.map(
    (e) => `<tr>
      <td style="display:none;"><input type="checkbox"/></td>
      <td><a href='javascript:void(0)' onclick='showCourseInfo("${e.internalCode}")'>[${e.displayCode}]${e.name}</a></td>
      <td>${e.credits}</td><td>公共课/选修课</td><td>${e.teacher}</td><td>${e.sectionId}</td><td></td>
      <td>学生选</td><td>否</td><td>选中</td><td>1/0</td><td>80</td><td>79</td><td>${e.time}</td>
      <td style="display:none;">${e.sectionId}</td>
    </tr>`
  ).join("");
  return `<table id="reportArea">
    <tr class="H"><td>选定</td><td>课程</td><td>学分</td><td>课程类别</td><td>任课教师</td><td>上课班级</td><td>上课班级名称</td><td>选课方式</td><td>外年级/专业</td><td>选课状态</td><td colspan="3">人数</td><td>上课时间/上课地点</td></tr>
    <tr class="H"><td>已选/免听</td><td>限选</td><td>可选</td></tr>
    ${rows}
  </table>`;
}

function createHarness() {
  const state = new Map([
    ["account", STUDENT_ID],
    ["kingo.profile", { studentId: STUDENT_ID, studentKey: STUDENT_KEY, name: "测试学生" }]
  ]);
  const calls = [];
  const cfg = {
    open: true,
    allowCancel: true,
    enrolled: [
      { internalCode: "080283", displayCode: "08001004b", name: "化学实验2", credits: "1.5", teacher: "化学实验二", sectionId: "080283-007", time: "2-9周 四[1-3] 化学实验室#1(0)" }
    ],
    precheckResponse: { status: "200", message: "操作成功!" },
    saveHandler: (decryptedForm) => {
      cfg.enrolled.push({
        internalCode: decryptedForm.kcdm,
        displayCode: decryptedForm.kcdm === "060050" ? "B06032116" : decryptedForm.kcdm,
        name: decryptedForm.kcdm === "060050" ? "金融学基础" : "体育II",
        credits: decryptedForm.kcdm === "060050" ? "2.0" : "1.0",
        teacher: "周老师",
        sectionId: decryptedForm.skbjdm,
        time: "1-6周 四(9-11节)"
      });
      return { status: "200", message: "选课成功!" };
    },
    dropHandler: (decryptedForm) => {
      cfg.enrolled = cfg.enrolled.filter((e) => e.sectionId !== decryptedForm.skbjdm);
      return { status: "200", message: "退课成功!" };
    },
    overrideResponse: null
  };

  const sdk = {
    http: async (opts) => {
      calls.push(opts);
      assert.strictEqual(opts.sameOriginReferer, true, `Expected sameOriginReferer=true for ${opts.url}`);
      if (cfg.overrideResponse) {
        const res = cfg.overrideResponse(opts);
        if (res) return res;
      }
      const u = new URL(opts.url);
      const p = u.pathname + u.search;
      if (p === "/jw/common/getWsxkTimeRange.action?xktype=2") {
        return { status: 200, url: opts.url, body: timeRangeJson(cfg.open) };
      }
      if (p === "/frame/homepage?method=getTempDeskey") {
        return { status: 200, url: opts.url, body: TEMP_DES_KEY };
      }
      if (p === "/frame/homepage?method=getTempNowtime") {
        return { status: 200, url: opts.url, body: TEMP_NOW };
      }
      if (u.pathname === "/taglib/DataTable.jsp" && u.searchParams.get("tableId") === "2568") {
        assert(!u.searchParams.has("fre"), `DataTable 2568 must not send fre=1, got ${opts.url}`);
        assert(!opts.form.kcfw.includes(","), `kcfw must be split, got ${opts.form.kcfw}`);
        const hasDrop = cfg.enrolled.some((e) => e.internalCode === "060050" || e.internalCode === "11002056");
        return { status: 200, url: opts.url, body: dt2568Html(opts.form.kcfw, hasDrop, cfg.allowCancel) };
      }
      if (u.pathname === "/student/report/wsxk.zx_promt.jsp") {
        const enc = Object.fromEntries(u.searchParams.entries());
        const dec = decryptEncParams(enc, TEMP_DES_KEY);
        assert(!dec.kcfw.includes(","), `promt kcfw must be split, got ${dec.kcfw}`);
        cfg.lastPromtParams = dec;
        return { status: 200, url: opts.url, body: promptFormHtml(dec.kcdm, dec.kcfw, dec.kcdm === "9909998" ? "5" : "0") };
      }
      if (u.pathname === "/taglib/DataTable.jsp" && u.searchParams.get("tableId") === "6142") {
        if (u.searchParams.has("fre")) {
          return {
            status: 200,
            url: opts.url,
            body: "<html><head><title>错误:请求太过频繁</title></head><body><span>无效的访问请求，请使用正常的途径访问本系统！</span></body></html>"
          };
        }
        cfg.lastDt6142Params = Object.fromEntries(u.searchParams.entries());
        return { status: 200, url: opts.url, body: dt6142Html(u.searchParams.get("kcdm")) };
      }
      if (u.pathname === "/student/wsxk.zxjg.jsp") {
        return { status: 200, url: opts.url, body: zxjgHtml(cfg.enrolled) };
      }
      if (u.pathname === "/jw/common/isSelectableSkbjdm.action") {
        return { status: 200, url: opts.url, body: JSON.stringify(cfg.precheckResponse) };
      }
      if (u.pathname === "/jw/common/saveElectiveCourse.action") {
        assert.strictEqual(opts.purpose, "mutation");
        const dec = decryptEncParams(opts.form, TEMP_DES_KEY);
        cfg.lastSaveForm = dec;
        return { status: 200, url: opts.url, body: JSON.stringify(cfg.saveHandler(dec)) };
      }
      if (u.pathname === "/jw/common/cancelElectiveCourse.action") {
        assert.strictEqual(opts.purpose, "mutation");
        const dec = decryptEncParams(opts.form, TEMP_DES_KEY);
        cfg.lastDropForm = dec;
        return { status: 200, url: opts.url, body: JSON.stringify(cfg.dropHandler(dec)) };
      }
      throw new Error(`Unexpected mock request: ${opts.url}`);
    },
    crypto: {
      digest: async (alg, str) => crypto.createHash(alg.toLowerCase().replace("-", "")).update(String(str)).digest("hex"),
      base64: async (s) => Buffer.from(String(s), "utf8").toString("base64")
    },
    html: {
      select: mockSelect,
      form: mockForm,
      text: stripTags
    },
    state: {
      get: async (k) => state.get(k),
      set: async (k, v) => state.set(k, v),
      remove: async (k) => state.delete(k)
    }
  };

  const ctx = { globalThis: {} };
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(INDEX_JS, "utf8"), ctx);
  return { plugin: ctx.globalThis.plugin, sdk, cfg, calls, state };
}

async function expectErrorCode(fn, expectedCode, label) {
  try {
    await fn();
    assert.fail(`${label}: expected error ${expectedCode}, but resolved`);
  } catch (err) {
    assert.strictEqual(err && err.code, expectedCode, `${label}: expected ${expectedCode}, got ${err && err.code} (${err && err.message})`);
  }
}

async function main() {
  // 0. Validate manifest.json against manifest.schema.json (when host schema is available)
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_JSON, "utf8"));
  if (manifestSchema) {
    validateSchema(manifestSchema, manifestSchema, manifest, "manifest");
    console.log("PASS 0: manifest.json matches manifest.schema.json");
  } else {
    assert(manifest.id === "cn.edu.henau.jw" && manifest.entry === "index.js");
    console.log("PASS 0: manifest.json basic checks (standalone mode)");
  }

  // 1. catalog closed & open (2 split rounds)
  {
    const { plugin, sdk, cfg } = createHarness();
    cfg.open = false;
    const closed = await plugin.selection.catalog({}, {}, sdk);
    assertContract("selection.catalog", closed);
    assert.strictEqual(closed.data.items.length, 2);
    assert.deepStrictEqual(Array.from(closed.data.items, (x) => x.open), [false, false]);
    assert.strictEqual(closed.data.items[0].id, `2:2026-1:${LCID}:zxbnj`);
    assert.strictEqual(closed.data.items[1].id, `2:2026-1:${LCID}:zxggrx`);

    cfg.open = true;
    const open = await plugin.selection.catalog({}, {}, sdk);
    assertContract("selection.catalog", open);
    assert.deepStrictEqual(Array.from(open.data.items, (x) => x.open), [true, true]);
    console.log("PASS 1: selection.catalog closed & open (multi-scope kcfw split)");
  }

  // 2. filters + courses + STALE_CONTEXT
  {
    const { plugin, sdk } = createHarness();
    const roundId = `2:2026-1:${LCID}:zxggrx`;
    const filters = await plugin.selection.filters({ roundId }, {}, sdk);
    assertContract("selection.filters", filters);
    const courses = await plugin.selection.courses({
      roundId,
      filters: { revision: filters.data.revision, values: { teacher: ["周老师"] } }
    }, {}, sdk);
    assertContract("selection.courses", courses);
    assert.strictEqual(courses.data.items.length, 1);
    assert.strictEqual(courses.data.items[0].id, "060050");

    await expectErrorCode(
      () => plugin.selection.courses({ roundId, filters: { revision: "deadbeef", values: {} } }, {}, sdk),
      "STALE_CONTEXT",
      "stale filter revision"
    );
    console.log("PASS 2: selection.filters + selection.courses + STALE_CONTEXT");
  }

  // 3. sections (xkrssx/xkrs/kxrs, multi-row duplicate skbjdm merge, xsbjdm forwarding, section name format, empty 6142)
  {
    const { plugin, sdk, cfg } = createHarness();
    const s1 = await plugin.selection.sections({ roundId: `2:2026-1:${LCID}:zxbnj`, courseId: "11002056" }, {}, sdk);
    assertContract("selection.sections", s1);
    assert.strictEqual(s1.data.items[0].capacity, 66);
    assert.strictEqual(s1.data.items[0].selected, 1);
    assert.strictEqual(s1.data.items[0].name, "男子篮球班1 文30708 (文化路校区)");
    assert.strictEqual(cfg.lastPromtParams.xsbjdm, "01012601");
    assert.strictEqual(cfg.lastDt6142Params.xsbjdm, "01012601");

    const s2 = await plugin.selection.sections({ roundId: `2:2026-1:${LCID}:zxggrx`, courseId: "060050" }, {}, sdk);
    assertContract("selection.sections", s2);
    assert.strictEqual(s2.data.items.length, 1);
    assert.strictEqual(s2.data.items[0].capacity, 80);
    assert.strictEqual(s2.data.items[0].selected, 0);
    assert.strictEqual(s2.data.items[0].teacher, "周老师、杨老师");
    assert.strictEqual(s2.data.items[0].time, "1-6周 四(9-11节)；7-11周 四(9-11节)");
    assert.strictEqual(s2.data.items[0].location, "3#101");

    const s3 = await plugin.selection.sections({ roundId: `2:2026-1:${LCID}:zxggrx`, courseId: "12002001" }, {}, sdk);
    assertContract("selection.sections", s3);
    assert.strictEqual(s3.data.items.length, 1);
    assert.strictEqual(s3.data.items[0].teacher, "毕老师");
    assert.strictEqual(s3.data.items[0].time, "1-12周 一(9-10节)；13-16周 一(9-10节)");
    assert.strictEqual(s3.data.items[0].location, "推广310；图书馆（文）电子阅览室");

    const sEmpty = await plugin.selection.sections({ roundId: `2:2026-1:${LCID}:zxggrx`, courseId: "010261" }, {}, sdk);
    assertContract("selection.sections", sEmpty);
    assert.strictEqual(sEmpty.data.items.length, 0);
    console.log("PASS 3: selection.sections (multi-row merge, xsbjdm forwarding, name format & empty 6142)");
  }

  // 4. enrolled (showCourseInfo internal code vs display code)
  {
    const { plugin, sdk } = createHarness();
    const enr = await plugin.selection.enrolled({}, {}, sdk);
    assertContract("selection.enrolled", enr);
    assert.strictEqual(enr.data.items.length, 1);
    assert.strictEqual(enr.data.items[0].courseId, "080283");
    assert.strictEqual(enr.data.items[0].sectionId, "080283-007");
    assert.strictEqual(enr.data.items[0].name, "化学实验2");
    console.log("PASS 4: selection.enrolled (showCourseInfo internal courseId)");
  }

  // 5. select + drop happy path (verifies precheck, encrypted form, zxjg confirmation)
  {
    const { plugin, sdk, cfg, calls } = createHarness();
    const roundId = `2:2026-1:${LCID}:zxggrx`;
    const sel = await plugin.selection.select({ roundId, courseId: "060050", sectionId: "060050-001" }, {}, sdk);
    assertContract("selection.select", sel);
    assert.strictEqual(sel.data.confirmed, true);
    assert.strictEqual(sel.data.enrollment.courseId, "060050");
    assert.strictEqual(sel.data.enrollment.sectionId, "060050-001");
    assert(calls.some((c) => c.url.includes("isSelectableSkbjdm.action")), "Missing isSelectableSkbjdm precheck");
    assert.strictEqual(cfg.lastSaveForm.kcfw, "zxggrx");
    assert.strictEqual(cfg.lastSaveForm.njzy, "");
    assert.strictEqual(cfg.lastSaveForm.xsszxq, "4");
    assert.strictEqual(cfg.lastSaveForm.xxkckzfs, "0");
    assert.strictEqual(cfg.lastSaveForm.is_yxtj, "1");
    assert.strictEqual(cfg.lastSaveForm.xk_points, "0");
    assert.strictEqual(Object.prototype.hasOwnProperty.call(cfg.lastSaveForm, "buy_book_radio"), false);

    // Non-droppable row (missing cancelElectiveCourse in operation cell) fails cleanly with NOT_OPEN
    cfg.allowCancel = false;
    await expectErrorCode(
      () => plugin.selection.drop({
        roundId,
        courseId: "060050",
        sectionId: "060050-001",
        enrollmentId: sel.data.enrollment.id
      }, {}, sdk),
      "NOT_OPEN",
      "non-droppable row"
    );
    cfg.allowCancel = true;

    const drop = await plugin.selection.drop({
      roundId,
      courseId: "060050",
      sectionId: "060050-001",
      enrollmentId: sel.data.enrollment.id
    }, {}, sdk);
    assertContract("selection.drop", drop);
    assert.strictEqual(drop.data.confirmed, true);
    assert.strictEqual(cfg.lastDropForm.kcdm, "060050");
    assert.strictEqual(cfg.lastDropForm.skbjdm, "060050-001");
    console.log("PASS 5: selection.select (zxggrx, njzy='') + selection.drop happy path");
  }

  // 5b. zxbnj encrypted njzy check
  {
    const { plugin, sdk, cfg } = createHarness();
    const roundId = `2:2026-1:${LCID}:zxbnj`;
    const sel = await plugin.selection.select({ roundId, courseId: "11002056", sectionId: "11002056-004" }, {}, sdk);
    assertContract("selection.select", sel);
    assert.strictEqual(cfg.lastSaveForm.kcfw, "zxbnj");
    assert.strictEqual(cfg.lastSaveForm.njzy, "2026|0101");
    console.log("PASS 5b: selection.select (zxbnj, njzy='2026|0101')");
  }

  // 6. All error branches
  {
    const roundId = `2:2026-1:${LCID}:zxggrx`;
    const { plugin, sdk, cfg } = createHarness();

    await expectErrorCode(
      () => plugin.selection.select({ roundId, courseId: "080283", sectionId: "080283-007" }, {}, sdk),
      "ALREADY_SELECTED",
      "already selected"
    );

    cfg.open = false;
    await expectErrorCode(
      () => plugin.selection.select({ roundId, courseId: "060050", sectionId: "060050-001" }, {}, sdk),
      "NOT_OPEN",
      "round closed"
    );
    cfg.open = true;

    await expectErrorCode(
      () => plugin.selection.select({ roundId, courseId: "9909999", sectionId: "9909999-001" }, {}, sdk),
      "UNSUPPORTED",
      "is_buy_book=1"
    );
    await expectErrorCode(
      () => plugin.selection.select({ roundId, courseId: "9909998", sectionId: "9909998-001" }, {}, sdk),
      "UNSUPPORTED",
      "xk_points=5"
    );
    await expectErrorCode(
      () => plugin.selection.select({ roundId, courseId: "9909997", sectionId: "9909997-001" }, {}, sdk),
      "UNSUPPORTED",
      "chksfxjc=1"
    );
    await expectErrorCode(
      () => plugin.selection.select({ roundId, courseId: "9909996", sectionId: "9909996-001" }, {}, sdk),
      "UNSUPPORTED",
      "yxsyxkb=1"
    );

    const serverCases = [
      ["该教学班人数已满！", "NO_CAPACITY"],
      ["存在上课时间冲突！", "CONFLICT"],
      ["超过最大选课学分上限！", "CREDIT_LIMIT"],
      ["当前时间不在选课区段！", "NOT_OPEN"],
      ["未知系统异常", "RESULT_UNKNOWN"]
    ];
    for (const [msg, code] of serverCases) {
      cfg.saveHandler = () => ({ status: "400", message: msg });
      await expectErrorCode(
        () => plugin.selection.select({ roundId, courseId: "060050", sectionId: "060050-001" }, {}, sdk),
        code,
        `server msg: ${msg}`
      );
    }

    // Response says 200 but zxjg does not contain enrolled row -> RESULT_UNKNOWN
    cfg.saveHandler = () => ({ status: "200", message: "操作成功" });
    await expectErrorCode(
      () => plugin.selection.select({ roundId, courseId: "060050", sectionId: "060050-001" }, {}, sdk),
      "RESULT_UNKNOWN",
      "200 without zxjg confirmation"
    );

    // UTF-8 and GB18030 mojibake SESSION_EXPIRED on query and mutation
    const expiredPayloads = [
      "<script>alert('温馨提示：凭证已失效，请重新登录!');window.top.location.href='/';</script>",
      "<script>alert('娓╅Θ鎻愮ず锛氬嚟璇佸凡澶辨晥锛岃閲嶆柊鐧诲綍!');window.top.location.href='/';</script>"
    ];
    for (const body of expiredPayloads) {
      cfg.overrideResponse = (o) => ({ status: 200, url: o.url, body });
      await expectErrorCode(() => plugin.selection.catalog({}, {}, sdk), "SESSION_EXPIRED", "catalog expired");
      await expectErrorCode(() => plugin.selection.enrolled({}, {}, sdk), "SESSION_EXPIRED", "enrolled expired");
      cfg.overrideResponse = (o) => (o.purpose === "mutation" ? { status: 200, url: o.url, body } : null);
      cfg.saveHandler = () => ({ status: "200", message: "ok" });
      await expectErrorCode(
        () => plugin.selection.select({ roundId, courseId: "060050", sectionId: "060050-001" }, {}, sdk),
        "SESSION_EXPIRED",
        "mutation expired"
      );
    }
    // UTF-8 and GB18030 mojibake rate-limit page -> NETWORK_RETRYABLE
    const rateLimitPayloads = [
      "<html><head><title>错误:请求太过频繁</title></head><body><span>无效的访问请求，请使用正常的途径访问本系统！</span></body></html>",
      "<html><head><title>閿欒:璇锋眰澶繃棰戠箒</title></head><body><span>鏃犳晥鐨勮闂姹傦紝璇蜂娇鐢ㄦ甯哥殑閫斿緞璁块棶鏈郴缁燂紒</span></body></html>"
    ];
    for (const body of rateLimitPayloads) {
      cfg.overrideResponse = (o) => (o.url.includes("tableId=6142") ? { status: 200, url: o.url, body } : null);
      await expectErrorCode(
        () => plugin.selection.sections({ roundId, courseId: "060050" }, {}, sdk),
        "NETWORK_RETRYABLE",
        "rate limit on 6142"
      );
      cfg.overrideResponse = (o) => (o.purpose === "mutation" ? { status: 200, url: o.url, body } : null);
      await expectErrorCode(
        () => plugin.selection.select({ roundId, courseId: "060050", sectionId: "060050-001" }, {}, sdk),
        "NETWORK_RETRYABLE",
        "rate limit on mutation"
      );
    }
    cfg.overrideResponse = null;

    console.log("PASS 6: all error branches, SESSION_EXPIRED & NETWORK_RETRYABLE (UTF-8 + GB18030 mojibake)");
  }

  // Test 7: cold session auto-hydrates kingo.profile via purpose="query" & auth.start empty falls back to /caslogin
  {
    const { plugin, sdk, cfg, calls, state } = createHarness();
    state.delete("kingo.profile");
    state.delete("account");
    cfg.overrideResponse = (o) => {
      const u = new URL(o.url);
      if (u.pathname === "/frame/home/js/SetMainInfo.jsp") {
        assert.strictEqual(o.purpose, "query", "cold queryStudent must use purpose='query'");
        return {
          status: 200,
          url: o.url,
          body: `var G_USER_LOGINID="${STUDENT_ID}";var G_USER_NAME="测试学生";var G_USER_CODE="${STUDENT_KEY}";var G_USER_TYPE="STU";`
        };
      }
      if (u.pathname === "/jw/common/showYearTerm.action") {
        return { status: 200, url: o.url, body: JSON.stringify({ xn: "2026", xqM: "0", userCode: STUDENT_KEY }) };
      }
      if (u.pathname === "/frame/droplist/getDropLists.action") {
        return { status: 200, url: o.url, body: JSON.stringify([{ code: "2026-0", name: "2026-2027学年第一学期" }]) };
      }
      return null;
    };
    const termsRes = await plugin.study.terms({}, {}, sdk);
    assertContract("study.terms", termsRes);
    assert.strictEqual(termsRes.data.currentId, "2026-0");
    assert(calls.some((c) => c.url.includes("/frame/home/js/SetMainInfo.jsp") && c.purpose === "query"));
    assert.strictEqual(
      JSON.stringify(state.get("kingo.profile")),
      JSON.stringify({
        studentId: STUDENT_ID,
        studentName: "测试学生",
        studentKey: STUDENT_KEY
      })
    );

    const startRes = await plugin.auth.start({ username: "", password: "" }, {}, sdk);
    assertContract("auth.start", startRes);
    assert.strictEqual(startRes.data.status, "webLogin");
    assert.strictEqual(startRes.data.url, "https://jw.henau.edu.cn/caslogin");
    assert.strictEqual(startRes.data.completionUrl, "https://jw.henau.edu.cn/frame/homes.action");

    console.log("PASS 7: cold session profile hydration (purpose='query') & /caslogin webLogin fallback");
  }

  console.log("ALL MOCK TESTS PASSED!");
}

main().catch((err) => {
  console.error("MOCK TEST FAILED:", err);
  process.exit(1);
});
