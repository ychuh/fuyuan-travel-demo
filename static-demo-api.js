(function () {
  "use strict";

  var STORAGE_KEY = "fuyuan_static_demo_v2";
  var SESSION_KEY = "fuyuan_static_session_v2";
  var ADMIN_ONLY_NOTICE = "權限不足：此操作僅限管理員（admin：老闆・爸爸・哥哥）執行";

  var DEMO_PASSWORDS = {
    admin: "FuYuan@Admin8899",
    op: "FuYuan@Op2026",
    tour_guide: "FuYuan@Guide2026",
    account: "FuYuan@Acc2026",
    marketing: "FuYuan@Mkt2026"
  };

  var DEMO_USERS = {
    admin: { id: 1, username: "admin", role: "admin", display_name: "管理員（老闆・爸爸・哥哥）" },
    op: { id: 2, username: "op", role: "op", display_name: "林專員（團務行政 OP）" },
    tour_guide: { id: 3, username: "tour_guide", role: "tour_guide", display_name: "陳領隊（領隊導遊）" },
    account: { id: 4, username: "account", role: "account", display_name: "張會計（會計出納）" },
    marketing: { id: 5, username: "marketing", role: "marketing", display_name: "游企劃（社群管理）" }
  };

  var _seedPromise = null;
  var _state = null;

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function nowStr() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function randomToken(len) {
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    var out = "";
    for (var i = 0; i < (len || 24); i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }

  var _origFetch = window.fetch.bind(window);

  function loadSeed() {
    if (_state) return Promise.resolve(_state);
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        _state = JSON.parse(saved);
        return Promise.resolve(_state);
      }
    } catch (e) {}
    if (!_seedPromise) {
      _seedPromise = _origFetch("./demo-seed.json").then(function (r) {
        return r.json();
      }).then(function (data) {
        _state = data;
        saveState();
        return _state;
      });
    }
    return _seedPromise;
  }

  function saveState() {
    try {
      if (_state) localStorage.setItem(STORAGE_KEY, JSON.stringify(_state));
    } catch (e) {}
  }

  function getSessionUser() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (raw === "LOGGED_OUT") return null;
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return DEMO_USERS.admin;
  }

  function setSessionUser(u) {
    try {
      if (u) localStorage.setItem(SESSION_KEY, JSON.stringify(u));
      else localStorage.setItem(SESSION_KEY, "LOGGED_OUT");
    } catch (e) {}
  }

  function nextId(list) {
    var max = 0;
    (list || []).forEach(function (x) {
      if (Number(x.id) > max) max = Number(x.id);
    });
    return max + 1;
  }

  function addAudit(actorRole, actionType, targetRef, detail, resultStatus) {
    if (!_state.audit_logs) _state.audit_logs = { items: [] };
    var list = _state.audit_logs.items;
    var u = DEMO_USERS[actorRole] || { display_name: actorRole };
    list.unshift({
      id: nextId(list),
      created_at: nowStr(),
      actor_role: actorRole,
      actor_name: u.display_name,
      action_type: actionType,
      target_ref: targetRef,
      detail: detail,
      result_status: resultStatus || "一般異動"
    });
    if (list.length > 100) list.length = 100;
  }

  function jsonResp(obj, status) {
    return new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { "Content-Type": "application/json; charset=utf-8" }
    });
  }

  function recomputeItinerary(it) {
    var costA = Number(it.cost_flight || 0) + Number(it.cost_hotel || 0) + Number(it.cost_meals || 0) + Number(it.cost_transport || 0) + Number(it.cost_insurance || 0);
    var priceA = Number(it.price_plan_a || 0);
    var priceB = Number(it.price_plan_b || 0);
    var rebate = Number(it.est_rebate_per_pax || 0);
    it.total_cost_a = costA;
    it.total_cost_b = Math.max(0, costA + Number(it.cost_plan_b_diff || 0));
    it.surface_profit_a = priceA - costA;
    it.true_profit_a = it.surface_profit_a + rebate;
    it.margin_pct_a = priceA > 0 ? Math.round((it.true_profit_a / priceA) * 1000) / 10 : 0;
    it.surface_profit_b = priceB - it.total_cost_b;
    it.true_profit_b = it.surface_profit_b + rebate;
    it.margin_pct_b = priceB > 0 ? Math.round((it.true_profit_b / priceB) * 1000) / 10 : 0;
    return it;
  }

  function buildPublicCatalog() {
    var itins = (_state.itineraries && _state.itineraries.items) || [];
    var tours = (_state.group_tours && _state.group_tours.items) || [];
    var rates = (_state.catalog && _state.catalog.service_rates) || [];
    var settings = (_state.site_settings && _state.site_settings.settings) || (_state.catalog && _state.catalog.site_settings) || {};

    var pubItins = itins.filter(function (i) {
      return i.stage === "featured" && Number(i.is_published) === 1;
    }).map(function (i) {
      var c = deepClone(i);
      delete c.cost_flight; delete c.cost_hotel; delete c.cost_meals; delete c.cost_transport; delete c.cost_insurance;
      delete c.est_rebate_per_pax; delete c.total_cost_a; delete c.total_cost_b;
      return c;
    });

    var pubTours = tours.filter(function (t) {
      return t.tour_status !== "已完團歸檔";
    }).map(function (t) {
      var c = deepClone(t);
      delete c.est_cost_per_pax; delete c.est_rebate_per_pax;
      return c;
    });

    return {
      ok: true,
      site_settings: settings,
      itineraries: pubItins,
      group_tours: pubTours,
      service_rates: rates
    };
  }

  function handleApi(urlStr, init) {
    var u = new URL(urlStr, window.location.href);
    var path = u.pathname;
    // Strip repo prefix if accidentally included
    var apiIdx = path.indexOf("/api/");
    if (apiIdx >= 0) path = path.slice(apiIdx);

    var method = ((init && init.method) || "GET").toUpperCase();
    var body = {};
    if (init && init.body && typeof init.body === "string") {
      try { body = JSON.parse(init.body); } catch (e) {}
    }

    var user = getSessionUser();
    var role = (init && init.headers && (init.headers["X-FuYuan-Role"] || init.headers["x-fuyuan-role"])) || (user && user.role) || "admin";
    if (!user && path.indexOf("/api/public/") !== 0 && path.indexOf("/api/auth/") !== 0 && path !== "/api/webhook/line") {
      return jsonResp({ error: "請先登入富元旅行社後台系統" }, 401);
    }

    // --- AUTH ---
    if (path === "/api/auth/status") {
      return jsonResp({
        authenticated: !!user,
        user: user,
        csrf_token: "static-demo-csrf-token",
        production_mode: false,
        demo_hint_enabled: true,
        role_accounts: Object.keys(DEMO_USERS).map(function (k) {
          return {
            username: DEMO_USERS[k].username,
            role: DEMO_USERS[k].role,
            display_name: DEMO_USERS[k].display_name,
            demo_password: DEMO_PASSWORDS[k]
          };
        })
      });
    }
    if (path === "/api/auth/login" && method === "POST") {
      var uname = (body.username || "").trim();
      var pwd = (body.password || "").trim();
      var matched = DEMO_USERS[uname];
      if (!matched || DEMO_PASSWORDS[uname] !== pwd) {
        return jsonResp({ error: "帳號或密碼不正確" }, 401);
      }
      setSessionUser(matched);
      addAudit(matched.role, "登入系統", uname, "於靜態測試版登入系統", "成功");
      saveState();
      return jsonResp({ ok: true, user: matched, csrf_token: "static-demo-csrf-token" });
    }
    if (path === "/api/auth/logout" && method === "POST") {
      setSessionUser(null);
      return jsonResp({ ok: true });
    }

    // --- PUBLIC ---
    if (path === "/api/public/catalog" && method === "GET") {
      return jsonResp(buildPublicCatalog());
    }
    if (path.indexOf("/api/public/proposal/") === 0) {
      var code = decodeURIComponent(path.replace("/api/public/proposal/", ""));
      var qp = new URLSearchParams(window.location.search);
      if (!code || code.endsWith(".html")) code = qp.get("code") || "ITN-JP-NGO05";
      var prop = (_state.public_proposals && _state.public_proposals[code]);
      if (!prop) {
        var itFound = (_state.itineraries.items || []).find(function (x) { return x.code === code; });
        if (itFound) {
          prop = { ok: true, itinerary: deepClone(itFound), site_settings: _state.site_settings.settings, service_rates: _state.catalog.service_rates };
        }
      }
      return prop ? jsonResp(prop) : jsonResp({ error: "找不到該行程建議書" }, 404);
    }
    if (path.indexOf("/api/public/guide/") === 0) {
      var gtok = decodeURIComponent(path.replace("/api/public/guide/", ""));
      var qg = new URLSearchParams(window.location.search);
      if (!gtok || gtok.endsWith(".html")) gtok = qg.get("token") || Object.keys(_state.public_guides || {})[0];
      var gMeta = (_state.travel_guides.items || []).find(function (x) { return x.share_token === gtok; });
      if (gMeta && Number(gMeta.is_active) === 0) return jsonResp({ error: "此手冊連結已停用" }, 404);
      var gData = _state.public_guides && _state.public_guides[gtok];
      return gData ? jsonResp(gData) : jsonResp({ error: "找不到手冊" }, 404);
    }
    if (path.indexOf("/api/public/album/") === 0) {
      var atok = decodeURIComponent(path.replace("/api/public/album/", ""));
      var qa = new URLSearchParams(window.location.search);
      if (!atok || atok.endsWith(".html")) atok = qa.get("token") || Object.keys(_state.public_albums || {})[0];
      var aMeta = (_state.tour_albums.items || []).find(function (x) { return x.share_token === atok; });
      if (aMeta && Number(aMeta.is_active) === 0) return jsonResp({ error: "此相簿連結已停用" }, 404);
      var aData = _state.public_albums && _state.public_albums[atok];
      return aData ? jsonResp(aData) : jsonResp({ error: "找不到相簿" }, 404);
    }
    if (path.indexOf("/api/public/contract/") === 0) {
      if (path.endsWith("/sign") && method === "POST") {
        var ctokS = decodeURIComponent(path.replace("/api/public/contract/", "").replace("/sign", ""));
        var qcs = new URLSearchParams(window.location.search);
        if (!ctokS || ctokS.endsWith(".html")) ctokS = qcs.get("token") || Object.keys(_state.public_contracts || {})[0];
        var cItem = (_state.tour_contracts.items || []).find(function (x) { return x.share_token === ctokS; });
        var cPub = _state.public_contracts && _state.public_contracts[ctokS];
        if (!cPub) return jsonResp({ error: "契約連結無效" }, 404);
        if (cPub.contract.status === "已簽署鎖定") return jsonResp({ error: "此契約已完成簽署，不可重複送出" }, 409);
        cPub.contract.status = "已簽署鎖定";
        cPub.contract.signed_at = nowStr();
        cPub.contract.photo_consent = body.photo_consent ? 1 : 0;
        cPub.contract.signature_data = body.signature_data || "";
        if (cItem) {
          cItem.status = "已簽署鎖定";
          cItem.signed_at = cPub.contract.signed_at;
          cItem.photo_consent = cPub.contract.photo_consent;
        }
        saveState();
        return jsonResp({ ok: true, contract: cPub.contract, message: "電子旅遊定型化契約已簽署存證完成" });
      }
      var ctok = decodeURIComponent(path.replace("/api/public/contract/", ""));
      var qc = new URLSearchParams(window.location.search);
      if (!ctok || ctok.endsWith(".html")) ctok = qc.get("token") || Object.keys(_state.public_contracts || {})[0];
      var cData = _state.public_contracts && _state.public_contracts[ctok];
      return cData ? jsonResp(cData) : jsonResp({ error: "找不到契約" }, 404);
    }
    if (path === "/api/public/booking" && method === "POST") {
      var list = _state.retail_orders.items || [];
      var ordNo = "WEB-" + String(Date.now()).slice(-6);
      var newOrd = {
        id: nextId(list),
        order_no: ordNo,
        order_type: body.order_type || "官網行程預約",
        customer_name: body.customer_name || "官網貴賓",
        phone: body.phone || "",
        source_platform: "富元官方網站",
        item_title: body.item_title || "網站線上預約",
        quantity: Number(body.quantity || 1),
        total_price: Number(body.total_price || 0),
        supplier_cost: 0,
        net_profit: 0,
        status: "待聯繫確認",
        notes: (body.notes || "") + "（靜態展示版送出）",
        created_at: nowStr()
      };
      list.unshift(newOrd);
      if (body.ref_post && _state.social_posts && _state.social_posts.items) {
        _state.social_posts.items.forEach(function (sp) {
          if (String(sp.id) === String(body.ref_post)) sp.converted_orders = Number(sp.converted_orders || 0) + 1;
        });
      }
      saveState();
      return jsonResp({
        ok: true,
        order_no: ordNo,
        line_id: "@rcl4844i",
        line_url: "https://page.line.me/rcl4844i",
        message: "已收到您的免預付預約登記（單號：" + ordNo + "）。專員將於營業時間透過電話或官方 LINE @rcl4844i 與您確認機位與細節。"
      }, 201);
    }
    if (path === "/api/public/custom-group-inquiry" && method === "POST") {
      var iqList = _state.custom_inquiries.items || [];
      var inqNo = "GRP-" + String(Date.now()).slice(-6);
      iqList.unshift({
        id: nextId(iqList),
        inquiry_no: inqNo,
        org_name: body.org_name || "包團貴賓",
        contact_name: body.contact_name || "",
        phone: body.phone || "",
        est_pax: Number(body.est_pax || 16),
        target_month: body.target_month || "",
        destination: body.destination || "",
        budget_per_pax: Number(body.budget_per_pax || 0),
        need_briefing: body.need_briefing ? 1 : 0,
        notes: body.notes || "",
        status: "待老闆／專員聯繫",
        created_at: nowStr()
      });
      saveState();
      return jsonResp({
        ok: true,
        inquiry_no: inqNo,
        message: "已收到您的獨立包團詢價單（編號：" + inqNo + "）。本門市將指派資深日本線企劃與您聯繫，亦歡迎點擊下方按鈕加入富元官方 LINE 即時對接。"
      }, 201);
    }

    // --- ADMIN RBAC GATES ---
    if (path === "/api/analytics/operations" || path.indexOf("/api/payroll-settings") === 0 || path === "/api/site-settings" || path === "/api/customers/export-csv" || path === "/api/audit-logs" || path.indexOf("/api/users") === 0 || path === "/api/outreach/export-sms-csv") {
      if (role !== "admin") {
        addAudit(role, "權限攔截", path, "非管理員嘗試存取管理員專屬功能", "權限攔截");
        saveState();
        return jsonResp({ error: ADMIN_ONLY_NOTICE }, 403);
      }
    }

    // --- OVERVIEW ---
    if (path === "/api/overview") {
      var ov = deepClone(_state.overview);
      if (role !== "admin") {
        ov.net_profit_ytd = null;
        ov.net_profit_masked = true;
      }
      return jsonResp(ov);
    }

    // --- ITINERARIES ---
    if (path === "/api/itineraries" && method === "GET") {
      return jsonResp(_state.itineraries);
    }
    if (path === "/api/itineraries" && method === "POST") {
      var itList = _state.itineraries.items;
      var newIt = Object.assign({
        id: nextId(itList),
        code: body.code || ("ITN-NEW-" + nextId(itList)),
        stage: body.stage || "draft",
        is_published: 0,
        daily_plan: body.daily_plan || [],
        updated_at: nowStr()
      }, body);
      recomputeItinerary(newIt);
      itList.unshift(newIt);
      saveState();
      return jsonResp({ ok: true, item: newIt }, 201);
    }
    if (path === "/api/itineraries/parse-text" && method === "POST") {
      var rawText = body.raw_text || "";
      var lines = rawText.split(/\r?\n/).filter(function (l) { return l.trim(); });
      var days = [];
      for (var d = 1; d <= 5; d++) {
        days.push({
          day: d,
          title: lines[d - 1] ? lines[d - 1].slice(0, 26) : ("第 " + d + " 天精選景點與慢旅散策"),
          morning: "飯店早餐後專車出發前往精選景點",
          afternoon: "當地文化古街與特色風景慢遊",
          evening: "入住精選旅宿或溫泉飯店",
          meals: { breakfast: "飯店內用", lunch: "當地風味料理", dinner: "飯店會席或特色餐" },
          hotel: "精選雙床溫泉飯店或同級",
          cost_hotel: 3800,
          cost_meals: 1400,
          cost_transport: 1100,
          cost_tickets: 600
        });
      }
      return jsonResp({ ok: true, daily_plan: days, parser_mode: "靜態示範離線歸類引擎" });
    }
    if (path.indexOf("/api/itineraries/") === 0) {
      var parts = path.split("/");
      var itId = Number(parts[3]);
      var itIdx = (_state.itineraries.items || []).findIndex(function (x) { return Number(x.id) === itId; });
      if (itIdx < 0) return jsonResp({ error: "找不到行程" }, 404);
      var itItem = _state.itineraries.items[itIdx];

      if (parts[4] === "stage" && method === "PUT") {
        var targetStage = body.stage || "featured";
        if (targetStage !== "draft" && Number(itItem.margin_pct_a || 0) < 12 && role !== "admin") {
          return jsonResp({ error: "毛利率低於 12% 安全底線，須送交管理員簽核放行" }, 403);
        }
        itItem.stage = targetStage;
        if (typeof body.is_published !== "undefined") itItem.is_published = body.is_published ? 1 : 0;
        itItem.updated_at = nowStr();
        saveState();
        return jsonResp({ ok: true, item: itItem });
      }
      if (parts[4] === "duplicate" && method === "POST") {
        var dup = deepClone(itItem);
        dup.id = nextId(_state.itineraries.items);
        dup.code = itItem.code + "-COPY" + dup.id;
        dup.title = itItem.title + "（複製）";
        dup.stage = "draft";
        dup.is_published = 0;
        _state.itineraries.items.unshift(dup);
        saveState();
        return jsonResp({ ok: true, item: dup }, 201);
      }
      if (parts[4] === "create-departure" && method === "POST") {
        var tList = _state.group_tours.items;
        var newT = {
          id: nextId(tList),
          tour_code: body.tour_code || ("FY-" + String(Date.now()).slice(-5)),
          itinerary_id: itItem.id,
          tour_name: body.tour_name || itItem.title,
          region: itItem.region,
          departure_date: body.departure_date || "2027-02-15",
          return_date: body.return_date || "2027-02-19",
          min_pax: Number(body.min_pax || itItem.min_pax || 16),
          max_pax: Number(body.max_pax || 24),
          booked_pax: 0,
          unit_price: Number(body.unit_price || itItem.price_plan_a),
          early_bird_price: Number(itItem.early_bird_price || itItem.price_plan_a),
          est_cost_per_pax: Number(itItem.total_cost_a || 32000),
          est_rebate_per_pax: Number(itItem.est_rebate_per_pax || 2000),
          guide_name: body.guide_name || "陳導遊（哥哥・日本線領隊）",
          luodong_pickup: 1,
          tour_status: "收客中",
          operation_mode: itItem.operation_mode || "自組團體",
          updated_at: nowStr()
        };
        tList.unshift(newT);
        _state.tour_orders_by_id[String(newT.id)] = { ok: true, items: [] };
        _state.tour_passengers_by_id[String(newT.id)] = { ok: true, items: [] };
        saveState();
        return jsonResp({ ok: true, tour: newT }, 201);
      }
      if (method === "PUT") {
        Object.assign(itItem, body);
        itItem.updated_at = nowStr();
        recomputeItinerary(itItem);
        saveState();
        return jsonResp({ ok: true, item: itItem });
      }
      if (method === "DELETE") {
        _state.itineraries.items.splice(itIdx, 1);
        saveState();
        return jsonResp({ ok: true });
      }
    }

    // --- B2B COMPARISONS ---
    if (path === "/api/b2b-comparisons" && method === "GET") return jsonResp(_state.b2b_comparisons);
    if (path === "/api/b2b-comparisons" && method === "POST") {
      var bList = _state.b2b_comparisons.items;
      var bNew = Object.assign({ id: nextId(bList), created_at: nowStr() }, body);
      bList.unshift(bNew);
      saveState();
      return jsonResp({ ok: true, item: bNew }, 201);
    }
    if (path.indexOf("/api/b2b-comparisons/") === 0 && path.endsWith("/adopt") && method === "POST") {
      var bid = Number(path.split("/")[3]);
      var bItem = (_state.b2b_comparisons.items || []).find(function (x) { return Number(x.id) === bid; });
      if (!bItem) return jsonResp({ error: "找不到對比方案" }, 404);
      var newDraft = {
        id: nextId(_state.itineraries.items),
        code: "ITN-B2B-" + bid + "-" + String(Date.now()).slice(-3),
        title: bItem.tour_name + "（" + bItem.wholesaler + " 轉草稿）",
        region: bItem.destination || "日本精選",
        category: "同業併團精選",
        days: 5,
        min_pax: 2,
        stage: "draft",
        is_published: 0,
        operation_mode: "同業併團退佣",
        wholesaler_source: bItem.wholesaler,
        price_plan_a: Number(bItem.retail_price || 39900),
        price_plan_b: Number(bItem.retail_price || 39900),
        cost_hotel: Number(bItem.retail_price || 39900) - 3200,
        est_rebate_per_pax: 0,
        selling_points: bItem.highlights || "",
        daily_plan: [],
        updated_at: nowStr()
      };
      recomputeItinerary(newDraft);
      _state.itineraries.items.unshift(newDraft);
      saveState();
      return jsonResp({ ok: true, item: newDraft }, 201);
    }

    // --- GROUP TOURS, ORDERS, PASSENGERS, SETTLEMENT ---
    if (path === "/api/group-tours" && method === "GET") return jsonResp(_state.group_tours);
    if (path.indexOf("/api/group-tours/") === 0) {
      var gp = path.split("/");
      var gid = Number(gp[3]);
      var gTour = (_state.group_tours.items || []).find(function (x) { return Number(x.id) === gid; });
      if (!gTour) return jsonResp({ error: "找不到團體梯次" }, 404);
      if (gp[4] === "orders" && method === "GET") return jsonResp(_state.tour_orders_by_id[String(gid)] || { ok: true, items: [] });
      if (gp[4] === "orders" && method === "POST") {
        var oObj = _state.tour_orders_by_id[String(gid)] || { ok: true, items: [] };
        var no = Object.assign({
          id: nextId(oObj.items),
          tour_id: gid,
          order_no: "ORD-" + String(Date.now()).slice(-6),
          created_at: nowStr()
        }, body);
        oObj.items.unshift(no);
        _state.tour_orders_by_id[String(gid)] = oObj;
        gTour.booked_pax = Number(gTour.booked_pax || 0) + Number(no.pax_count || 1);
        saveState();
        return jsonResp({ ok: true, item: no }, 201);
      }
      if (gp[4] === "passengers" && method === "GET") return jsonResp(_state.tour_passengers_by_id[String(gid)] || { ok: true, items: [] });
      if (gp[4] === "passengers" && method === "POST") {
        var pObj = _state.tour_passengers_by_id[String(gid)] || { ok: true, items: [] };
        var np = Object.assign({
          id: nextId(pObj.items),
          tour_id: gid,
          last_name: String(body.last_name || "").toUpperCase(),
          first_name: String(body.first_name || "").toUpperCase()
        }, body);
        pObj.items.push(np);
        _state.tour_passengers_by_id[String(gid)] = pObj;
        saveState();
        return jsonResp({ ok: true, item: np }, 201);
      }
      if (gp[4] === "deadlines" && method === "PUT") {
        Object.assign(gTour, body);
        saveState();
        return jsonResp({ ok: true, item: gTour });
      }
      if (gp[4] === "archive" && method === "POST") {
        gTour.tour_status = "已完團歸檔";
        saveState();
        return jsonResp({ ok: true, item: gTour });
      }
    }
    if (path.indexOf("/api/tour-settlement/") === 0) {
      var scode = decodeURIComponent(path.replace("/api/tour-settlement/", ""));
      var sData = _state.tour_settlements_by_code && _state.tour_settlements_by_code[scode];
      if (method === "GET") return sData ? jsonResp(sData) : jsonResp({ ok: true, tour_code: scode, settlement: {} });
      if (method === "PUT" || method === "POST") {
        if (body.is_locked === 0 && role !== "admin") return jsonResp({ error: ADMIN_ONLY_NOTICE }, 403);
        _state.tour_settlements_by_code[scode] = Object.assign(sData || { ok: true, tour_code: scode }, body);
        saveState();
        return jsonResp({ ok: true });
      }
    }

    // --- HISTORICAL & ANALYTICS ---
    if (path === "/api/historical-tours") {
      var ht = deepClone(_state.historical_tours);
      if (role !== "admin" && ht.items) {
        ht.items.forEach(function (x) { x.net_profit = null; });
      }
      return jsonResp(ht);
    }
    if (path === "/api/analytics/operations") return jsonResp(_state.analytics_operations);

    // --- CUSTOMERS, TRIP NOTES, MESSAGES, RETAIL, INQUIRIES ---
    if (path === "/api/customers" && method === "GET") return jsonResp(_state.customers);
    if (path === "/api/customer-trip-notes" && method === "GET") return jsonResp(_state.customer_trip_notes || { ok: true, items: [] });
    if (path === "/api/customer-trip-notes" && method === "POST") {
      if (!_state.customer_trip_notes) _state.customer_trip_notes = { ok: true, items: [] };
      var tnl = _state.customer_trip_notes.items;
      var ntn = Object.assign({
        id: nextId(tnl),
        guide_name: (user && user.display_name) || "陳導遊（哥哥・日本線領隊）",
        recorded_at: nowStr()
      }, body);
      tnl.unshift(ntn);
      if (body.customer_id && body.sync_to_customer !== false) {
        var cMatch = (_state.customers.items || []).find(function (x) { return Number(x.id) === Number(body.customer_id); });
        if (cMatch) {
          if (body.dietary_note) cMatch.dietary_notes = body.dietary_note;
          if (body.mobility_note) cMatch.mobility_notes = body.mobility_note;
          if (body.preference_tags) cMatch.tags = ((cMatch.tags || "") + "," + body.preference_tags).replace(/^,|,$/g, "");
          cMatch.updated_at = nowStr();
        }
      }
      saveState();
      return jsonResp({ ok: true, item: ntn }, 201);
    }
    if (path === "/api/customers" && method === "POST") {
      var cl = _state.customers.items;
      var nc = Object.assign({ id: nextId(cl), updated_at: nowStr() }, body);
      cl.unshift(nc);
      saveState();
      return jsonResp({ ok: true, item: nc }, 201);
    }
    if (path === "/api/messages" && method === "GET") return jsonResp(_state.messages);
    if (path.indexOf("/api/messages/") === 0) {
      var mid = Number(path.split("/")[3]);
      var mItem = (_state.messages.items || []).find(function (x) { return Number(x.id) === mid; });
      if (!mItem) return jsonResp({ error: "找不到訊息" }, 404);
      if (path.endsWith("/reply") && method === "POST") {
        mItem.messages = mItem.messages || [];
        mItem.messages.push({ sender: "agent", text: body.reply_text || "", time: nowStr() });
        mItem.unread = 0;
        mItem.status = "已回覆";
        saveState();
        return jsonResp({ ok: true, item: mItem });
      }
      if (path.endsWith("/convert-order") && method === "POST") {
        var rList = _state.retail_orders.items;
        var ro = {
          id: nextId(rList),
          order_no: "ORD-" + String(Date.now()).slice(-6),
          order_type: body.order_type || "護照代辦",
          customer_name: mItem.sender_name,
          phone: mItem.phone || "",
          source_platform: mItem.platform,
          item_title: body.item_title || "社群對話轉單",
          quantity: Number(body.quantity || 1),
          total_price: Number(body.total_price || 1700),
          supplier_cost: Number(body.supplier_cost || 1300),
          net_profit: Number(body.total_price || 1700) - Number(body.supplier_cost || 1300),
          status: "待聯繫確認",
          created_at: nowStr()
        };
        rList.unshift(ro);
        mItem.converted_order_info = ro.order_no;
        saveState();
        return jsonResp({ ok: true, order: ro }, 201);
      }
    }
    if (path === "/api/retail-orders" && method === "GET") return jsonResp(_state.retail_orders);
    if (path === "/api/retail-orders" && method === "POST") {
      var rl = _state.retail_orders.items;
      var nr = Object.assign({ id: nextId(rl), order_no: "ORD-" + String(Date.now()).slice(-6), created_at: nowStr() }, body);
      rl.unshift(nr);
      saveState();
      return jsonResp({ ok: true, item: nr }, 201);
    }
    if (path === "/api/custom-inquiries" && method === "GET") return jsonResp(_state.custom_inquiries);

    // --- SOCIAL POSTS & SOCIAL KIT V2 ---
    if (path === "/api/social-posts" && method === "GET") return jsonResp(_state.social_posts);
    if (path === "/api/social-posts" && method === "POST") {
      var spl = _state.social_posts.items;
      var nsp = Object.assign({ id: nextId(spl), updated_at: nowStr(), status: "草稿待審", converted_orders: 0 }, body);
      spl.unshift(nsp);
      saveState();
      return jsonResp({ ok: true, item: nsp }, 201);
    }
    if (path.indexOf("/api/social-posts/") === 0 && path.endsWith("/approve") && method === "POST") {
      if (role !== "admin") return jsonResp({ error: ADMIN_ONLY_NOTICE }, 403);
      var spid = Number(path.split("/")[3]);
      var spObj = (_state.social_posts.items || []).find(function (x) { return Number(x.id) === spid; });
      if (spObj) { spObj.status = "家人已核准待發"; saveState(); }
      return jsonResp({ ok: true });
    }
    if (path === "/api/social-kit/state") {
      if (method === "POST") {
        _state.social_kit_state.last_layout = body.layout || "L01";
        _state.social_kit_state.last_filter = body.filter || "F01";
        saveState();
      }
      return jsonResp(_state.social_kit_state);
    }
    if (path === "/api/social-kit/recommend") return jsonResp(_state.social_kit_recommend);

    // --- OUTREACH, GUIDES, ALBUMS, CONTRACTS ---
    if (path === "/api/outreach/lists") return jsonResp(_state.outreach_lists);
    if (path === "/api/travel-guides" && method === "GET") return jsonResp(_state.travel_guides);
    if (path === "/api/travel-guides" && method === "POST") {
      var gl = _state.travel_guides.items;
      var tok = randomToken(24);
      var ng = Object.assign({
        id: nextId(gl),
        guide_code: "GDE-" + String(Date.now()).slice(-5),
        share_token: tok,
        is_active: 1,
        view_count: 0,
        created_at: nowStr()
      }, body);
      gl.unshift(ng);
      // Clone first lite or vip payload so preview immediately works!
      var firstKey = Object.keys(_state.public_guides || {})[0];
      if (firstKey) {
        var cloned = deepClone(_state.public_guides[firstKey]);
        cloned.guide.title = ng.title || cloned.guide.title;
        cloned.guide.customer_name = ng.customer_name || cloned.guide.customer_name;
        cloned.guide.share_token = tok;
        _state.public_guides[tok] = cloned;
      }
      saveState();
      return jsonResp({ ok: true, item: ng }, 201);
    }
    if (path.indexOf("/api/travel-guides/") === 0 && path.endsWith("/toggle-active") && method === "PUT") {
      var tgid = Number(path.split("/")[3]);
      var tgObj = (_state.travel_guides.items || []).find(function (x) { return Number(x.id) === tgid; });
      if (tgObj) { tgObj.is_active = tgObj.is_active ? 0 : 1; saveState(); }
      return jsonResp({ ok: true, item: tgObj });
    }
    if (path === "/api/tour-albums" && method === "GET") return jsonResp(_state.tour_albums);
    if (path.indexOf("/api/tour-albums/") === 0 && path.endsWith("/photos")) {
      var aid = path.split("/")[3];
      return jsonResp(_state.album_photos_by_id[aid] || { ok: true, items: [] });
    }
    if (path.indexOf("/api/album-photos/") === 0 && path.endsWith("/push-to-social") && method === "POST") {
      var pid = Number(path.split("/")[3]);
      var foundP = null;
      Object.keys(_state.album_photos_by_id || {}).forEach(function (k) {
        (_state.album_photos_by_id[k].items || []).forEach(function (ph) {
          if (Number(ph.id) === pid) foundP = ph;
        });
      });
      if (foundP && Number(foundP.social_safe) === 0) {
        addAudit(role, "肖像合規攔截", "photo#" + pid, "嘗試將未獲授權之團員合照推播社群，系統強制阻擋", "權限攔截");
        saveState();
        return jsonResp({ error: "此相片包含未於電子契約勾選同意公開之團員，依肖像授權守則禁止轉發公開社群" }, 403);
      }
      return jsonResp({ ok: true, message: "已將安全授權風景素材加入社群排程素材庫" });
    }
    if (path === "/api/tour-contracts" && method === "GET") return jsonResp(_state.tour_contracts);

    // --- ACCOUNTING & PAYROLL ---
    if (path === "/api/accounting" && method === "GET") {
      if (role === "op") return jsonResp({ error: "團務行政無法檢視公司會計總帳" }, 403);
      var acc = deepClone(_state.accounting);
      if (role !== "admin") {
        acc.summary.net_profit = null;
        acc.summary.payroll_total = null;
      }
      return jsonResp(acc);
    }
    if (path === "/api/accounting" && method === "POST") {
      var al = _state.accounting.items;
      var na = Object.assign({ id: nextId(al), created_at: nowStr() }, body);
      al.unshift(na);
      saveState();
      return jsonResp({ ok: true, item: na }, 201);
    }
    if (path.indexOf("/api/accounting/") === 0) {
      var accId = Number(path.split("/")[3]);
      if (path.endsWith("/reverse") && method === "POST") {
        var origAcc = (_state.accounting.items || []).find(function (x) { return Number(x.id) === accId; });
        if (!origAcc) return jsonResp({ error: "找不到原傳票" }, 404);
        var rev = deepClone(origAcc);
        rev.id = nextId(_state.accounting.items);
        rev.amount_twd = -Math.abs(Number(origAcc.amount_twd || 0));
        rev.description = "【紅字沖正】" + origAcc.description;
        _state.accounting.items.unshift(rev);
        addAudit(role, "開立紅字沖正單", "傳票 #" + accId, rev.description, "沖正留底");
        saveState();
        return jsonResp({ ok: true, item: rev }, 201);
      }
      if (method === "DELETE") {
        if (role !== "admin") {
          addAudit(role, "刪除會計傳票攔截", "/api/accounting/" + accId, "非管理員嘗試刪除傳票，強制改用紅字沖正", "權限攔截");
          saveState();
          return jsonResp({ error: "外聘人員禁止直接刪除已入帳傳票，請改用紅字沖正留底" }, 403);
        }
        _state.accounting.items = (_state.accounting.items || []).filter(function (x) { return Number(x.id) !== accId; });
        saveState();
        return jsonResp({ ok: true });
      }
    }
    if (path === "/api/payroll-settings") {
      if (method === "PUT") {
        if (body.items) _state.payroll_settings.items = body.items;
        saveState();
      }
      return jsonResp(_state.payroll_settings);
    }
    if (path === "/api/site-settings") {
      if (method === "PUT") {
        Object.assign(_state.site_settings.settings, body);
        if (_state.catalog && _state.catalog.site_settings) Object.assign(_state.catalog.site_settings, body);
        saveState();
      }
      return jsonResp(_state.site_settings);
    }
    if (path.indexOf("/api/service-rates") === 0) {
      if (method === "GET") return jsonResp({ ok: true, items: _state.catalog.service_rates });
    }
    if (path === "/api/approvals" && method === "GET") return jsonResp(_state.approvals);
    if (path.indexOf("/api/approvals/") === 0 && method === "PUT") {
      if (role !== "admin") return jsonResp({ error: ADMIN_ONLY_NOTICE }, 403);
      var apId = Number(path.split("/")[3]);
      var apObj = (_state.approvals.items || []).find(function (x) { return Number(x.id) === apId; });
      if (apObj) { apObj.status = body.status || "已核准放行"; apObj.reviewed_at = nowStr(); saveState(); }
      return jsonResp({ ok: true });
    }
    if (path === "/api/audit-logs") return jsonResp(_state.audit_logs);
    if (path === "/api/users") return jsonResp(_state.users);

    // --- LINE POC ---
    if (path === "/api/line-poc/state") return jsonResp(_state.line_poc_state);
    if (path === "/api/line-poc/simulate-inbound" && method === "POST") {
      var lmsgs = _state.line_poc_state.messages || [];
      var txt = (body.text || "").trim();
      lmsgs.push({ sender: "user", sender_name: "宜蘭鄉親測試", text: txt, time: nowStr() });
      if (/09\d{8}/.test(txt)) {
        lmsgs.push({ sender: "bot", sender_name: "富元官方 LINE 自動助理", text: "貴賓您好，系統已將您的手機號碼 " + txt.match(/09\d{8}/)[0] + " 自動綁定富元客戶檔案，日後證件與出團通知將即時推播給您。", time: nowStr() });
      } else {
        lmsgs.push({ sender: "bot", sender_name: "富元官方 LINE 自動助理", text: "已收到您的詢問「" + txt + "」，已同步建立後台待辦紀錄，門市專員將立即回覆您。", time: nowStr() });
      }
      _state.line_poc_state.messages = lmsgs;
      saveState();
      return jsonResp({ ok: true, state: _state.line_poc_state });
    }
    if (path === "/api/line-poc/push" && method === "POST") {
      var pmsgs = _state.line_poc_state.messages || [];
      pmsgs.push({ sender: "bot", sender_name: "富元旅行社專員", text: body.custom_text || ("【富元服務通知】" + (body.template_type || "專員通知") + "（連結或明細已備妥，歡迎點擊查看）"), time: nowStr() });
      _state.line_poc_state.messages = pmsgs;
      saveState();
      return jsonResp({ ok: true, state: _state.line_poc_state });
    }

    return jsonResp({ ok: true });
  }

  // Override fetch for /api/* and /brand-logo.svg in static mode
  window.fetch = function (input, init) {
    var urlStr = typeof input === "string" ? input : (input && input.url) || "";
    if (urlStr.indexOf("/api/") === 0 || urlStr.indexOf("/api/") > 0) {
      return loadSeed().then(function () {
        return handleApi(urlStr, init);
      });
    }
    if (urlStr === "/brand-logo.svg") {
      return _origFetch("./brand/logo-1998-gold-revival.svg", init);
    }
    return _origFetch(input, init);
  };

  // Expose reset helper for the top demo bar
  window.FuYuanStaticDemo = {
    reset: function () {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SESSION_KEY);
      window.location.reload();
    },
    getDemoUrl: function (type) {
      return loadSeed().then(function (s) {
        if (type === "guide_lite") return "./guide.html?token=" + encodeURIComponent(s.travel_guides.items[2] ? s.travel_guides.items[2].share_token : Object.keys(s.public_guides)[0]);
        if (type === "guide_vip") return "./guide.html?token=" + encodeURIComponent(s.travel_guides.items[1] ? s.travel_guides.items[1].share_token : Object.keys(s.public_guides)[0]);
        if (type === "contract") return "./contract.html?token=" + encodeURIComponent(Object.keys(s.public_contracts)[0]);
        if (type === "album") return "./album.html?token=" + encodeURIComponent(Object.keys(s.public_albums)[0]);
        return "./index.html";
      });
    }
  };

  function mapStaticUrl(url) {
    if (!url || typeof url !== "string") return url;
    if (url.indexOf("/proposal/") === 0) return "./proposal.html?code=" + encodeURIComponent(url.slice(10));
    if (url.indexOf("/guide/") === 0) return "./guide.html?token=" + encodeURIComponent(url.slice(7));
    if (url.indexOf("/contract/") === 0) return "./contract.html?token=" + encodeURIComponent(url.slice(10));
    if (url.indexOf("/album/") === 0) return "./album.html?token=" + encodeURIComponent(url.slice(7));
    if (url === "/admin") return "./admin.html";
    if (url === "/") return "./index.html";
    return url;
  }

  function downloadCsv(filename, text) {
    var blob = new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8;" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  var _origOpen = window.open.bind(window);
  window.open = function (url, target, features) {
    if (typeof url === "string") {
      if (url.indexOf("export") >= 0 && url.indexOf("csv") >= 0) {
        downloadCsv("fuyuan_export.csv", "編號,項目,備註\nDEMO-1,富元靜態測試匯出,實際於本機8899會由後端產生完整CSV");
        return null;
      }
      url = mapStaticUrl(url);
    }
    return _origOpen(url, target, features);
  };

  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (href.indexOf("/proposal/") === 0 || href.indexOf("/guide/") === 0 || href.indexOf("/contract/") === 0 || href.indexOf("/album/") === 0 || href === "/admin" || href === "/") {
      e.preventDefault();
      window.location.href = mapStaticUrl(href);
    }
  }, true);

})();
