// © 2019 Google LLC.  All rights reserved.
//
// This software is subject to the Google Cloud Terms of Service, as
// modified by the "General Software Terms" of the Google Cloud Service Specific Terms, available at: https://cloud.google.com/terms/service-terms.

const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const webpack = require("webpack");
const { JSDOM } = require("jsdom");

let bundleSource = "";

function compileAsterBundle() {
  return new Promise((resolve, reject) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aster-plot-test-"));
    const cleanup = () => {
      if (fs.existsSync(tmpDir)) {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    };
    try {
      const compiler = webpack({
        mode: "development",
        devtool: false,
        entry: path.resolve(__dirname, "aster_plot_src.js"),
        output: {
          filename: "bundle.js",
          path: tmpDir,
          library: "aster_plot",
          libraryTarget: "umd",
        },
      });
      compiler.run((err, stats) => {
        const finish = (finalErr, code) => {
          const settle = (closeErr) => {
            cleanup();
            const firstErr = finalErr || closeErr;
            if (firstErr) {
              reject(firstErr);
            } else {
              resolve(code);
            }
          };
          try {
            compiler.close(settle);
          } catch (closeErr) {
            settle(closeErr);
          }
        };

        if (err) {
          finish(err);
          return;
        }
        if (!stats || stats.hasErrors()) {
          finish(
            new Error(
              stats
                ? stats.toString("errors-only")
                : "Webpack compilation returned no stats"
            )
          );
          return;
        }
        try {
          const code = fs.readFileSync(path.join(tmpDir, "bundle.js"), "utf8");
          finish(null, code);
        } catch (readErr) {
          finish(readErr);
        }
      });
    } catch (syncErr) {
      cleanup();
      reject(syncErr);
    }
  });
}

function createHarness() {
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="vis"></div></body></html>', {
    runScripts: "dangerously",
    pretendToBeVisual: true,
  });
  const { window } = dom;

  // Polyfill SVG geometry helpers missing from jsdom for legend box & d3-tip positioning.
  if (window.SVGElement) {
    window.SVGElement.prototype.getBBox = function () {
      return { x: 0, y: 0, width: 80, height: 40 };
    };
    window.SVGElement.prototype.getScreenCTM = function () {
      return { a: 1, b: 0, c: 0, d: 1, e: 100, f: 100 };
    };
    window.SVGElement.prototype.createSVGPoint = function () {
      return {
        x: 0,
        y: 0,
        matrixTransform() {
          return { x: this.x, y: this.y };
        },
      };
    };
  }

  const registered = [];
  window.looker = {
    plugins: {
      visualizations: {
        add(viz) {
          registered.push(viz);
        },
      },
    },
  };

  window.eval(bundleSource);
  assert.equal(registered.length, 1, "expected aster plot to register once");

  const errors = [];
  const clearedGroups = [];
  const vis = Object.assign({}, registered[0], {
    addError(err) {
      errors.push(err);
    },
    clearErrors(group) {
      clearedGroups.push(group);
    },
  });

  const element = window.document.getElementById("vis");
  Object.defineProperty(element, "clientWidth", { value: 500, configurable: true });
  Object.defineProperty(element, "clientHeight", { value: 500, configurable: true });

  vis.create(element, {});
  return { dom, window, element, vis, errors, clearedGroups };
}

function makeQueryResponse(dimCount = 1, measCount = 2, pivotCount = 0, useTableCalcOnly = false) {
  const dims = Array.from({ length: dimCount }, (_, i) => ({ name: `dim_${i}` }));
  const measures = Array.from({ length: measCount }, (_, i) => ({ name: `meas_${i}` }));
  return {
    fields: {
      pivots: Array.from({ length: pivotCount }, (_, i) => ({ name: `piv_${i}` })),
      dimensions: useTableCalcOnly ? [] : [...dims],
      dimension_like: [...dims],
      measures: useTableCalcOnly ? [] : [...measures],
      measure_like: [...measures],
    },
  };
}

function makeSampleData() {
  return [
    { dim_0: { value: "North" }, meas_0: { value: 80, rendered: "80%" }, meas_1: { value: 2 } },
    { dim_0: { value: "South" }, meas_0: { value: 40, rendered: "40%" }, meas_1: { value: 2 } },
    { dim_0: { value: "East" }, meas_0: { value: 60, rendered: "60%" }, meas_1: { value: 1 } },
    { dim_0: { value: "West" }, meas_0: { value: 100, rendered: "100%" }, meas_1: { value: 3 } },
  ];
}

function defaultConfig(overrides = {}) {
  return {
    legend: "off",
    label_value: "on",
    center_value: "avg",
    color_range: ["#9E0041", "#C32F4B", "#E1514B", "#F47245"],
    inner_circle_color: "#ffffff",
    text_color: "#000000",
    font_size: 40,
    threshold: 0.2,
    label_size: 10,
    chart_size: "100%",
    ...overrides,
  };
}

describe("Aster Plot visualization", () => {
  before(async () => {
    bundleSource = await compileAsterBundle();
  });

  it("registers all expected Format and Data options", () => {
    const { dom, vis } = createHarness();
    try {
      assert.equal(vis.options.legend.default, "off");
      assert.equal(vis.options.label_value.default, "on");
      assert.equal(vis.options.center_value.default, "avg");
      assert.equal(vis.options.color_range.default.length, 14);
      assert.equal(vis.options.inner_circle_color.default, "#ffffff");
      assert.equal(vis.options.text_color.default, "#000000");
      assert.equal(vis.options.font_size.default, 40);
      assert.equal(vis.options.radius.type, "number");
      assert.equal(vis.options.threshold.default, 0.2);
      assert.equal(vis.options.label_size.default, 10);
      assert.equal(vis.options.chart_size.default, "100%");
    } finally {
      dom.window.close();
    }
  });

  it("enforces exact dimension, measure, and pivot constraints and always invokes done()", () => {
    const cases = [
      { dims: 0, meas: 2, piv: 0, title: "Not Enough Dimensions", group: "dim-req" },
      { dims: 2, meas: 2, piv: 0, title: "Too Many Dimensions", group: "dim-req" },
      { dims: 1, meas: 1, piv: 0, title: "Not Enough Measures", group: "mes-req" },
      { dims: 1, meas: 3, piv: 0, title: "Too Many Measures", group: "mes-req" },
      { dims: 1, meas: 2, piv: 1, title: "Too Many Pivots", group: "pivot-req" },
    ];

    for (const c of cases) {
      const { dom, element, vis, errors } = createHarness();
      try {
        let doneCount = 0;
        vis.updateAsync(
          makeSampleData(),
          element,
          defaultConfig(),
          makeQueryResponse(c.dims, c.meas, c.piv),
          undefined,
          () => {
            doneCount += 1;
          }
        );
        assert.equal(doneCount, 1);
        assert.equal(errors.length, 1);
        assert.equal(errors[0].title, c.title);
        assert.equal(errors[0].group, c.group);
        assert.equal(element.querySelector("svg"), null);
      } finally {
        dom.window.close();
      }
    }

    // Table-calculation overflow: 2 base measures + 1 extra measure_like table calc -> Too Many Measures
    const { dom, element, vis, errors } = createHarness();
    try {
      let doneCount = 0;
      const tcOverflowResp = makeQueryResponse(1, 2, 0);
      tcOverflowResp.fields.measure_like.push({ name: "tc_extra" });
      assert.equal(tcOverflowResp.fields.measures.length, 2);
      assert.equal(tcOverflowResp.fields.measure_like.length, 3);
      vis.updateAsync(
        makeSampleData(),
        element,
        defaultConfig(),
        tcOverflowResp,
        undefined,
        () => {
          doneCount += 1;
        }
      );
      assert.equal(doneCount, 1);
      assert.equal(errors.length, 1);
      assert.equal(errors[0].title, "Too Many Measures");
      assert.equal(errors[0].group, "mes-req");
      assert.equal(element.querySelector("svg"), null);
    } finally {
      dom.window.close();
    }
  });

  it("renders slices, guide arcs, flipped bottom-half label arcs, inner circle, and center weighted average (including table calculations)", () => {
    const { dom, element, vis, errors, clearedGroups } = createHarness();
    try {
      let doneCount = 0;
      // Weighted avg = (80*2 + 40*2 + 60*1 + 100*3) / (2+2+1+3) = 600 / 8 = 75
      vis.updateAsync(
        makeSampleData(),
        element,
        defaultConfig(),
        makeQueryResponse(1, 2, 0, true),
        undefined,
        () => {
          doneCount += 1;
        }
      );

      assert.equal(doneCount, 1);
      assert.equal(errors.length, 0);
      assert.ok(clearedGroups.includes("pivot-req"));
      assert.ok(clearedGroups.includes("dim-req"));
      assert.ok(clearedGroups.includes("mes-req"));

      const solidArcs = element.querySelectorAll("path.solidArc");
      const outlineArcs = element.querySelectorAll("path.outlineArc");
      const hiddenArcs = element.querySelectorAll("path.hiddenDonutArcs");
      assert.equal(solidArcs.length, 4);
      assert.equal(outlineArcs.length, 4);
      assert.equal(hiddenArcs.length, 4);

      for (const arcPath of solidArcs) {
        const d = arcPath.getAttribute("d") || "";
        assert.ok(d.length > 0 && !d.includes("NaN"), `invalid arc path: ${d}`);
      }

      // Weights [2, 2, 1, 3] => endAngles [90deg, 180deg, 225deg, 360deg]:
      // only slices 1 (South, 180deg) and 2 (East, 225deg) lie strictly in (90deg, 270deg) and flip to " 0 0 0 "
      const flipPattern = Array.from(hiddenArcs).map((p) =>
        (p.getAttribute("d") || "").includes(" 0 0 0 ")
      );
      assert.deepEqual(flipPattern, [false, true, true, false]);
      const line1Dys = Array.from(element.querySelectorAll(".label-line-1")).map((t) =>
        t.getAttribute("dy")
      );
      assert.deepEqual(line1Dys, ["-21", "18", "18", "-21"]);

      assert.equal(element.querySelector(".aster-score").textContent, "75");
      assert.equal(element.querySelector(".score-sublabel").textContent, "AVG");
      assert.equal(element.querySelector("circle").getAttribute("fill"), "#ffffff");
    } finally {
      dom.window.close();
    }
  });

  it("applies format options: color_range wrapping, default palette fallback, inner_circle_color, text_color, font_size, threshold, label_size, and chart_size clamping", () => {
    const { dom, element, vis } = createHarness();
    try {
      // Custom 2-color range wraps across 4 slices + custom styling
      vis.updateAsync(
        makeSampleData(),
        element,
        defaultConfig({
          color_range: ["#111111", "#222222"],
          inner_circle_color: "#eeeeee",
          text_color: "#123456",
          font_size: 50,
          label_size: 14,
          threshold: 1.0, // East (1/8 * 2pi = 0.785 rad) hidden; others (>= 1.57 rad) shown
        }),
        makeQueryResponse(),
        undefined,
        () => {}
      );

      const fills = Array.from(element.querySelectorAll("path.solidArc")).map((p) =>
        p.getAttribute("fill")
      );
      assert.deepEqual(fills, ["#111111", "#222222", "#111111", "#222222"]);
      assert.equal(element.querySelector("circle").getAttribute("fill"), "#eeeeee");
      assert.equal(element.querySelector(".aster-score").style.fill, "#123456");
      assert.equal(element.querySelector(".aster-score").getAttribute("font-size"), "50");
      assert.equal(element.querySelector(".score-sublabel").getAttribute("font-size"), "20");

      const line1Texts = Array.from(
        element.querySelectorAll(".label-line-1 textPath")
      ).map((tp) => tp.textContent);
      assert.deepEqual(line1Texts, ["North", "South", "", "West"]);
      assert.equal(
        element.querySelector(".label-line-1 textPath").getAttribute("font-size"),
        "14"
      );

      // chart_size clamping: 5% clamps to 20%, 300% clamps to 200% (scales outer arc radius)
      vis.updateAsync(
        makeSampleData(),
        element,
        defaultConfig({ chart_size: "5%" }),
        makeQueryResponse(),
        undefined,
        () => {}
      );
      const minOutlineD = element.querySelector("path.outlineArc").getAttribute("d");

      vis.updateAsync(
        makeSampleData(),
        element,
        defaultConfig({ chart_size: "20%" }),
        makeQueryResponse(),
        undefined,
        () => {}
      );
      const clampedMinOutlineD = element.querySelector("path.outlineArc").getAttribute("d");
      assert.equal(minOutlineD, clampedMinOutlineD);

      vis.updateAsync(
        makeSampleData(),
        element,
        defaultConfig({ chart_size: "300%" }),
        makeQueryResponse(),
        undefined,
        () => {}
      );
      const maxOutlineD = element.querySelector("path.outlineArc").getAttribute("d");

      vis.updateAsync(
        makeSampleData(),
        element,
        defaultConfig({ chart_size: "200%" }),
        makeQueryResponse(),
        undefined,
        () => {}
      );
      const clampedMaxOutlineD = element.querySelector("path.outlineArc").getAttribute("d");
      assert.equal(maxOutlineD, clampedMaxOutlineD);
      assert.notEqual(maxOutlineD, minOutlineD);

      // Non-numeric chart_size falls back to default 100% scale
      vis.updateAsync(
        makeSampleData(),
        element,
        defaultConfig({ chart_size: "100%" }),
        makeQueryResponse(),
        undefined,
        () => {}
      );
      const defaultOutlineD = element.querySelector("path.outlineArc").getAttribute("d");
      vis.updateAsync(
        makeSampleData(),
        element,
        defaultConfig({ chart_size: "invalid" }),
        makeQueryResponse(),
        undefined,
        () => {}
      );
      assert.equal(
        element.querySelector("path.outlineArc").getAttribute("d"),
        defaultOutlineD
      );

      // Missing color_range falls back to default 14-color palette
      vis.updateAsync(
        makeSampleData(),
        element,
        defaultConfig({ color_range: undefined }),
        makeQueryResponse(),
        undefined,
        () => {}
      );
      assert.equal(element.querySelector("path.solidArc").getAttribute("fill"), "#9E0041");
    } finally {
      dom.window.close();
    }
  });

  it("applies data options: center_value (min, max, off), label_value off, legend left/right/off, and radius override", () => {
    const { dom, element, vis } = createHarness();
    try {
      // min + legend left + label_value off
      vis.updateAsync(
        makeSampleData(),
        element,
        defaultConfig({ center_value: "min", label_value: "off", legend: "left" }),
        makeQueryResponse(),
        undefined,
        () => {}
      );
      assert.equal(element.querySelector(".aster-score").textContent, "40");
      assert.equal(element.querySelector(".score-sublabel").textContent, "MIN");
      assert.equal(element.querySelectorAll(".label-line-1").length, 0);
      assert.equal(element.querySelectorAll(".label-line-2").length, 0);
      const leftLegend = element.querySelector("g.legend");
      assert.ok(leftLegend, "expected left legend");
      assert.ok(leftLegend.getAttribute("transform").includes("translate(-"));
      const legendTexts = Array.from(leftLegend.querySelectorAll("text")).map(
        (t) => t.textContent
      );
      assert.deepEqual(legendTexts, ["East 60%", "North 80%", "South 40%", "West 100%"]);

      // max + legend right + explicit radius override
      vis.updateAsync(
        makeSampleData(),
        element,
        defaultConfig({ center_value: "max", legend: "right", radius: 200 }),
        makeQueryResponse(),
        undefined,
        () => {}
      );
      assert.equal(element.querySelector(".aster-score").textContent, "100");
      assert.equal(element.querySelector(".score-sublabel").textContent, "MAX");
      const rightLegend = element.querySelector("g.legend");
      assert.ok(rightLegend && !rightLegend.getAttribute("transform").includes("translate(-"));
      const dWithOverride = element.querySelector("path.solidArc").getAttribute("d");

      // Compare against default radius (max score = 100)
      vis.updateAsync(
        makeSampleData(),
        element,
        defaultConfig({ center_value: "off", legend: "off", radius: undefined }),
        makeQueryResponse(),
        undefined,
        () => {}
      );
      assert.equal(element.querySelector(".aster-score").textContent, "");
      assert.equal(element.querySelector(".score-sublabel").textContent, "");
      assert.equal(element.querySelector("g.legend"), null);
      const dDefaultRadius = element.querySelector("path.solidArc").getAttribute("d");
      assert.notEqual(dWithOverride, dDefaultRadius);
    } finally {
      dom.window.close();
    }
  });

  it("displays escaped tooltip HTML on slice mouseover and hides on mouseout", () => {
    const { dom, window, element, vis } = createHarness();
    try {
      const data = [
        {
          dim_0: { value: '<b>North & "A"</b>' },
          meas_0: { value: 0, rendered: "0" },
          meas_1: { value: 1 },
        },
        {
          dim_0: { value: "South" },
          meas_0: { value: 50 }, // no rendered field -> falls back to value
          meas_1: { value: 1 },
        },
      ];
      vis.updateAsync(data, element, defaultConfig(), makeQueryResponse(), undefined, () => {});

      const slices = element.querySelectorAll("path.solidArc");
      assert.equal(slices.length, 2);

      // Verify line-2 labels preserve "0" and fall back from missing rendered to raw value 50
      const line2Texts = Array.from(
        element.querySelectorAll(".label-line-2 textPath")
      ).map((tp) => tp.textContent);
      assert.deepEqual(line2Texts, ["0", "50"]);

      // Slice 1: escaped label + numeric "0"
      slices[0].dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
      const tip = window.document.querySelector(".d3-tip");
      assert.ok(tip, "expected .d3-tip element");
      assert.equal(tip.style.opacity, "1");
      assert.equal(tip.querySelectorAll("b").length, 0, "markup in label must be escaped");
      assert.equal(tip.textContent, '<b>North & "A"</b>: 0');

      slices[0].dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));
      assert.equal(tip.style.opacity, "0");

      // Slice 2: missing rendered field falls back cleanly to raw numeric value
      slices[1].dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
      assert.equal(tip.style.opacity, "1");
      assert.equal(tip.textContent, "South: 50");

      slices[1].dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));
      assert.equal(tip.style.opacity, "0");
    } finally {
      dom.window.close();
    }
  });

  it("catches unexpected render errors, calls addError, and still invokes done()", () => {
    const { dom, element, vis, errors } = createHarness();
    try {
      let doneCount = 0;
      vis.updateAsync(
        null, // triggers TypeError inside try block
        element,
        defaultConfig(),
        makeQueryResponse(),
        undefined,
        () => {
          doneCount += 1;
        }
      );
      assert.equal(doneCount, 1);
      assert.equal(errors.length, 1);
      assert.equal(errors[0].group, "render");
      assert.equal(errors[0].title, "Rendering Error");
    } finally {
      dom.window.close();
    }
  });
});
