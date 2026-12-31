"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// index.html の <script> から UI より前のロジックだけを取り出して実行する
function loadLogic() {
    const htmlPath = path.join(__dirname, "..", "index.html");
    const html = fs.readFileSync(htmlPath, "utf8");
    const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
    if (!scriptMatch) {
        throw new Error("index.html に <script>...</script> が見つかりません");
    }

    const scriptBody = scriptMatch[1];
    const marker = "const WORK_KEY";
    const cutAt = scriptBody.indexOf(marker);
    if (cutAt === -1) {
        throw new Error(`index.html の <script> 内に「${marker}」が見つかりません`);
    }

    // 必要な関数を context に取り出す行を末尾に足す
    const code = scriptBody.slice(0, cutAt)
        + "\n;Object.assign(globalThis, { rewriteItem, needsAi, sweepDocument, parseSource, toPlain });\n";
    const context = vm.createContext({});
    vm.runInContext(code, context, { filename: htmlPath });
    return context;
}

// ケースファイルを読み、1行ごとのテスト情報に分解する
function loadCases(fileName) {
    const filePath = path.join(__dirname, fileName);
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
    const sep = " ⇒ ";
    const aiMark = "[AI] ";
    const cases = [];

    for (let i = 0; i < lines.length; i++) {
        const lineNo = i + 1;
        const trimmed = lines[i].trim();
        if (!trimmed || trimmed.startsWith("#")) continue;

        const sepAt = trimmed.indexOf(sep);
        if (sepAt === -1) {
            throw new Error(`${fileName}:${lineNo} に「${sep}」がありません: ${trimmed}`);
        }

        const left = trimmed.slice(0, sepAt);
        const expected = trimmed.slice(sepAt + sep.length);
        const expectAi = left.startsWith(aiMark);
        const input = expectAi ? left.slice(aiMark.length) : left;

        cases.push({ fileName, lineNo, input, expected, expectAi });
    }

    return cases;
}

const { rewriteItem, needsAi, sweepDocument } = loadLogic();
const CASE_FILES = ["cases-fix.txt", "cases-keep.txt"];

for (const fileName of CASE_FILES) {
    for (const c of loadCases(fileName)) {
        test(`${c.fileName}:${c.lineNo} ${c.input}`, () => {
            const actual = rewriteItem(c.input);
            assert.equal(actual, c.expected, "rewriteItem の結果が期待と違います");
            assert.equal(
                needsAi(actual),
                c.expectAi,
                c.expectAi ? "needsAi が true になるべきです" : "needsAi が false になるべきです"
            );

            if (!c.expectAi) {
                // コピー前の見直しで壊れないことを確かめる
                const bulletLine = "・" + actual;
                assert.equal(
                    sweepDocument(bulletLine),
                    bulletLine,
                    "sweepDocument で結果が変わってしまいました"
                );
            }
        });
    }
}
