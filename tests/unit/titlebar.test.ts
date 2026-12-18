import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { describe as describeEl, INTERACTIVE } from "../../src/navigation/titlebar.ts";

describe("titlebar guard helpers", () => {
  it("describes elements without throwing on null", () => {
    assert.equal(describeEl(null), "null");
  });
  it("selector covers buttons, links, inputs and ARIA widgets", () => {
    for (const s of ["button", "a[href]", "input", "[role='button']", "[role='combobox']"]) assert.ok(INTERACTIVE.includes(s), s);
  });
});
