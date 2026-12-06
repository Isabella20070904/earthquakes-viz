require([
  "esri/Map",
  "esri/views/SceneView",
  "esri/layers/CSVLayer",
  "esri/layers/FeatureLayer",
  "esri/Basemap"
], function (Map, SceneView, CSVLayer, FeatureLayer, Basemap) {
  // ==================== 可调参数 ====================
  const CSV_PATH = "./earthquake_data.csv";
  const EXAGGERATION = 8;        // 震源深度夸张倍数（切到"真实深度"时为 1）
  const MONTH_LABELS = (() => {
    const out = [];
    for (let y = 2025; y <= 2026; y++) {
      for (let m = 1; m <= 12; m++) out.push(y + "-" + String(m).padStart(2, "0"));
    }
    return out;
  })();

  // ==================== CSV 解析 ====================
  function splitLine(line) {
    const out = [];
    let cur = "", inQuote = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuote) {
        if (ch === '"') {
          if (line[i + 1] === '"') { cur += '"'; i++; } else inQuote = false;
        } else cur += ch;
      } else if (ch === '"') inQuote = true;
      else if (ch === ",") { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  function parseCSV(text) {
    const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    const header = splitLine(lines[0]);
    return lines.slice(1).map((line) => {
      const cells = splitLine(line);
      const row = {};
      header.forEach((h, i) => (row[h] = cells[i]));
      row.mag = parseFloat(row.mag);
      row.depth = parseFloat(row.depth);
      row.lat = parseFloat(row.latitude);
      row.lon = parseFloat(row.longitude);
      row.year = parseInt(row.year, 10);
      return row;
    }).filter((r) => !isNaN(r.mag) && !isNaN(r.depth) && !isNaN(r.lat));
  }

  // ==================== 状态 ====================
  const state = { year: 0, mag: 0, color: "mag", exaggerated: true, rank: "mag" };
  let zooming = false;

  const view$ = (id) => document.getElementById(id);

  // ==================== 主流程 ====================
  const main = async () => {
    view$("loading-text").textContent = "正在读取 " + CSV_PATH + " …";
    const resp = await fetch(CSV_PATH, { cache: "no-cache" });
    if (!resp.ok) throw new Error("读取数据失败（请用本地服务器打开，而不是直接双击 html）");
    const csvText = await resp.text();
    const rows = parseCSV(csvText);

    view$("total").textContent = rows.length.toLocaleString();
    view$("loading-text").textContent = "正在渲染 " + rows.length.toLocaleString() + " 个震源点…";

    // ---------- 地图 ----------
    const countryBorders = new FeatureLayer({
      url: "https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/World_Countries_(Generalized)/FeatureServer/0",
      renderer: {
        type: "simple",
        symbol: {
          type: "polygon-3d",
          symbolLayers: [{ type: "fill", outline: { color: [255, 255, 255, 0.75], size: 1 } }]
        }
      }
    });

    const plateTectonicBorders = new FeatureLayer({
      url: "https://services2.arcgis.com/cFEFS0EWrhfDeVw9/arcgis/rest/services/plate_tectonics_boundaries/FeatureServer",
      elevationInfo: { mode: "on-the-ground" },
      renderer: {
        type: "simple",
        symbol: {
          type: "line-3d",
          symbolLayers: [{ type: "line", material: { color: [255, 120, 90, 0.85] }, size: 2.5 }]
        }
      }
    });

    const map = new Map({
      ground: { opacity: 0, navigationConstraint: "none" },
      basemap: new Basemap({ baseLayers: [countryBorders, plateTectonicBorders] })
    });

    const view = new SceneView({
      container: "view-container",
      qualityProfile: "high",
      map: map,
      alphaCompositingEnabled: true,
      environment: {
        background: { type: "color", color: [0, 0, 0, 0] },
        starsEnabled: false,
        atmosphereEnabled: false
      },
      ui: { components: [] },
      highlightOptions: { color: "cyan" },
      padding: { top: 56, bottom: 300 },
      popup: { collapseEnabled: false, dockEnabled: false, dockOptions: { breakpoint: false } },
      camera: { position: [100, 15, 31000000], heading: 0, tilt: 0 },
      constraints: { clipDistance: { mode: "manual", near: 1e3 } }
    });
    window.view = view;

    // ---------- 两种配色方案 ----------
    const sphereSymbol = {
      type: "point-3d",
      symbolLayers: [
        {
          type: "object",
          resource: { primitive: "sphere" },
          material: { color: [255, 255, 255, 0.85] },
          depth: 8000, height: 8000, width: 8000
        }
      ]
    };

    const sizeByMag = {
      type: "size",
      field: "mag",
      axis: "all",
      stops: [
        { value: 4.5, size: 70000, label: "4.5" },
        { value: 6.5, size: 220000, label: "6.5" },
        { value: 8, size: 520000, label: "8" }
      ]
    };

    const renderers = {
      mag: {
        type: "simple",
        symbol: sphereSymbol,
        visualVariables: [
          sizeByMag,
          {
            type: "color",
            field: "mag",
            legendOptions: { title: "震级" },
            stops: [
              { value: 4.5, color: [255, 250, 226], label: "4.5" },
              { value: 6, color: [250, 200, 90], label: "6" },
              { value: 7.2, color: [230, 90, 60], label: "7.2" },
              { value: 8.5, color: [160, 20, 20], label: "8.5" }
            ]
          }
        ]
      },
      depth: {
        type: "simple",
        symbol: sphereSymbol,
        visualVariables: [
          sizeByMag,
          {
            type: "color",
            field: "depth",
            legendOptions: { title: "震源深度 (km)" },
            stops: [
              { value: 0, color: [255, 209, 102], label: "0" },
              { value: 70, color: [247, 138, 47], label: "70" },
              { value: 300, color: [168, 108, 240], label: "300" },
              { value: 700, color: [92, 130, 255], label: "700" }
            ]
          }
        ]
      }
    };

    // ---------- 高程：按深度向下投射 ----------
    const makeElevation = (factor) => ({
      mode: "absolute-height",
      featureExpressionInfo: { expression: "-$feature.depth * " + factor },
      unit: "kilometers"
    });

    const blobUrl = URL.createObjectURL(new Blob([csvText], { type: "text/csv" }));
    const earthquakeLayer = new CSVLayer({
      url: blobUrl,
      elevationInfo: makeElevation(EXAGGERATION),
      screenSizePerspectiveEnabled: false,
      renderer: renderers.mag,
      popupTemplate: {
        title: "M {mag} 地震",
        content:
          "<b>{place}</b><br/>时间：{time}<br/>震源深度：{depth} km<br/>坐标：{latitude}, {longitude}",
        fieldInfos: [
          { fieldName: "mag", format: { places: 1 } },
          { fieldName: "depth", format: { places: 1 } }
        ]
      }
    });
    map.add(earthquakeLayer);
    view.whenLayerView(earthquakeLayer).then(() => {
      setTimeout(() => view$("loading").classList.add("hidden"), 1500);
    });

    // ==================== 统计与图表 ====================
    function filtered() {
      return rows.filter((r) => {
        if (state.year && r.year !== state.year) return false;
        if (state.mag && r.mag < state.mag) return false;
        return true;
      });
    }

    function renderStats(list) {
      view$("s-count").textContent = list.length.toLocaleString();
      const maxMag = list.reduce((a, r) => (r.mag > a.mag ? r : a), list[0]);
      const maxDepth = list.reduce((a, r) => (r.depth > a.depth ? r : a), list[0]);
      view$("s-maxmag").textContent = "M " + maxMag.mag.toFixed(1);
      view$("s-maxmag").title = maxMag.place;
      view$("s-maxdepth").textContent = Math.round(maxDepth.depth) + " km";
      view$("s-maxdepth").title = maxDepth.place;
      const deep = list.filter((r) => r.depth > 300).length;
      view$("s-deep").textContent = deep.toLocaleString() + " 次";
      view$("s-deep").title = "震源深度大于 300 km 的地震";
    }

    function renderDepthBar(list) {
      const total = list.length || 1;
      const shallow = list.filter((r) => r.depth < 70).length;
      const mid = list.filter((r) => r.depth >= 70 && r.depth <= 300).length;
      const deep = list.filter((r) => r.depth > 300).length;
      const pct = (n) => (n / total) * 100;
      view$("seg-shallow").style.width = pct(shallow) + "%";
      view$("seg-mid").style.width = pct(mid) + "%";
      view$("seg-deep").style.width = pct(deep) + "%";
      view$("n-shallow").textContent = shallow.toLocaleString();
      view$("n-mid").textContent = mid.toLocaleString();
      view$("n-deep").textContent = deep.toLocaleString();
    }

    function renderMonthly(list) {
      const counts = Object.fromEntries(MONTH_LABELS.map((m) => [m, 0]));
      list.forEach((r) => {
        const k = String(r.time).slice(0, 7).replace("/", "-");
        if (k in counts) counts[k]++;
      });
      const vals = MONTH_LABELS.map((m) => counts[m]);
      const max = Math.max.apply(null, vals) || 1;
      const W = 300, H = 64, n = vals.length;
      const gap = 1.2, bw = (W - gap * (n - 1)) / n;
      let svg = "";
      vals.forEach((v, i) => {
        const h = Math.max(1, (v / max) * (H - 6));
        const x = i * (bw + gap);
        const y = H - h;
        const op = v === 0 ? 0.15 : 0.35 + 0.55 * (v / max);
        svg += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="#ffd166" opacity="${op.toFixed(2)}"><title>${MONTH_LABELS[i]}: ${v} 次</title></rect>`;
        if (i === 0 || MONTH_LABELS[i].slice(5) === "01") {
          svg += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 1}" fill="#8899aa" font-size="6" text-anchor="middle">${MONTH_LABELS[i].slice(2, 4)}</text>`;
        }
      });
      svg += `<text x="0" y="6" fill="#8899aa" font-size="6">峰值 ${max} 次/月</text>`;
      view$("monthly").innerHTML = svg;
    }

    function renderList(list) {
      const byDepth = state.rank === "depth";
      const top = list
        .slice()
        .sort((a, b) => (byDepth ? b.depth - a.depth : b.mag - a.mag))
        .slice(0, 5);
      view$("rank-title").textContent = byDepth
        ? "当前最深源头的 " + top.length + " 次地震"
        : "当前最大的 " + top.length + " 次地震";
      const box = view$("list");
      box.innerHTML = "";
      top.forEach((q) => {
        const item = document.createElement("div");
        item.className = "rank-item";
        item.innerHTML =
          '<div class="rank-mag">' + (byDepth ? Math.round(q.depth) : q.mag.toFixed(1)) + "</div>" +
          '<div class="rank-body">' +
          '<div class="rank-place">' + (q.place || "未知位置") + "</div>" +
          '<div class="rank-meta">' + q.time.replace(" ", " · ") +
          " ｜ M " + q.mag.toFixed(1) + " ｜ 深 " + Math.round(q.depth) + " km</div>" +
          "</div>";
        item.addEventListener("click", () => focusOn(q.lon, q.lat, 4));
        box.appendChild(item);
      });
    }

    // 平滑定位到指定坐标，并暂停自转 8 秒
    function focusOn(lon, lat, zoom) {
      zooming = true;
      view
        .goTo({ target: { type: "point", longitude: lon, latitude: lat }, zoom: zoom }, { speedFactor: 0.4 })
        .then(() => setTimeout(() => (zooming = false), 8000))
        .catch(() => (zooming = false));
    }

    function applyFilters() {
      const list = filtered();
      const parts = [];
      if (state.year) parts.push("year = " + state.year);
      if (state.mag) parts.push("mag >= " + state.mag);
      earthquakeLayer.definitionExpression = parts.join(" AND ");
      renderStats(list);
      renderDepthBar(list);
      renderMonthly(list);
      renderList(list);
    }

    // ==================== 交互 ====================
    document.querySelectorAll("[data-year]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-year]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.year = parseInt(btn.dataset.year, 10) || 0;
        applyFilters();
      });
    });

    document.querySelectorAll("[data-mag]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-mag]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.mag = parseFloat(btn.dataset.mag) || 0;
        applyFilters();
      });
    });

    document.querySelectorAll("[data-color]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-color]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.color = btn.dataset.color;
        earthquakeLayer.renderer = renderers[state.color];
        view$("legend-mag").hidden = state.color !== "mag";
        view$("legend-depth").hidden = state.color !== "depth";
      });
    });

    view$("toggle-exaggeration").addEventListener("click", (e) => {
      state.exaggerated = !state.exaggerated;
      earthquakeLayer.elevationInfo = makeElevation(state.exaggerated ? EXAGGERATION : 1);
      e.target.classList.toggle("active", !state.exaggerated);
      e.target.textContent = state.exaggerated ? "显示真实深度" : "恢复 " + EXAGGERATION + " 倍夸张";
    });

    document.querySelectorAll("[data-rank]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-rank]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.rank = btn.dataset.rank;
        renderList(filtered());
      });
    });

    // ---------- 视角预设 ----------
    const views = {
      globe: { position: { longitude: 100, latitude: 15, z: 31000000 }, heading: 0, tilt: 0 },
      pacific: { position: { longitude: -155, latitude: 10, z: 31000000 }, heading: 0, tilt: 0 },
      westpac: { position: { longitude: 138, latitude: 8, z: 15500000 }, heading: 0, tilt: 0 }
    };
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-view]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const name = btn.dataset.view;
        zooming = true;
        view
          .goTo(views[name], { speedFactor: 0.5 })
          .then(() => setTimeout(() => (zooming = false), 8000))
          .catch(() => (zooming = false));
      });
    });

    // ==================== 自动旋转（节流，避免打断首帧渲染） ====================
    function rotate() {
      if (!view.interacting && !zooming && !view.updating) {
        const camera = view.camera.clone();
        camera.position.longitude -= 0.05;
        view.camera = camera;
      }
      setTimeout(rotate, 60);
    }
    view.when(() => {
      view.constraints.clipDistance.far = 40000000;
      setTimeout(rotate, 2500);
    });

    applyFilters();
  };

  main().catch((e) => {
    console.error(e);
    const box = document.getElementById("view-container");
    box.innerHTML = '<div style="padding:2em;color:#fff;font-size:14px">加载失败：' + e.message + "</div>";
    document.getElementById("loading").classList.add("hidden");
  });
});
